import { useEffect, useMemo, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import {
  OrderActionButton,
  OrderAddressSummary,
  OrderDetailTimeline,
  OrderInfoRow,
  OrderMoreInfoToggle,
  OrderProductHeader,
  OrderSectionCard,
  OrderSheetButton,
  OrderSheetContainer,
  OrderSheetDualActions,
  OrderSelectionRow,
  OrderSuccessIcon,
  useCountdownLabel,
} from '@/components/order';
import type { OrderRecord } from '@/features/order';
import { getDisplayOrderStatus, useOrders } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useSafeRouterBack } from '@/hooks/use-safe-router-back';
import { useTransientToast } from '@/hooks/use-transient-toast';

const PENDING_SHIPMENT_REFUND_WINDOW_MS = 2 * 60 * 60 * 1000;

function pickFirstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatPrice(amount: number) {
  return amount.toFixed(2);
}

function isWechatPayCanceled(error: unknown) {
  return error instanceof Error && error.message.includes('用户已取消操作');
}

function buildLogisticsTitle(order: OrderRecord) {
  const summary = order.logisticsSummary || (order.courier ? `${order.courier}运输中` : '运输中');

  return order.estimatedDeliveryText ? `${summary}   ${order.estimatedDeliveryText}` : summary;
}

function buildLogisticsDetail(order: OrderRecord) {
  const detailItems = [
    order.logisticsDetail,
    order.courier ? `快递公司：${order.courier}` : undefined,
    order.trackingNumber ? `快递单号：${order.trackingNumber}` : undefined,
    order.shippedAt ? `发货时间：${formatDisplayTime(order.shippedAt)}` : undefined,
  ].filter(Boolean);

  return detailItems.length ? detailItems.join('\n') : undefined;
}

function getDetailTitle(order?: OrderRecord | null) {
  if (!order) {
    return '订单详情';
  }

  switch (order.status) {
    case 'pending-payment':
      return '待支付';
    case 'pending-shipment':
      return '待发货';
    case 'pending-receive':
      return '待收货';
    case 'completed':
      return '交易完成';
    default:
      return '订单详情';
  }
}

function isFutureTime(value?: string) {
  if (!value) {
    return false;
  }

  const timestamp = Date.parse(value);
  return !Number.isNaN(timestamp) && timestamp > Date.now();
}

function resolveRefundDeadline(order?: OrderRecord | null) {
  if (!order) {
    return undefined;
  }

  if (order.refundDeadlineAt) {
    return order.refundDeadlineAt;
  }

  if (!order.paidAt) {
    return undefined;
  }

  const paidAtTimestamp = Date.parse(order.paidAt);

  if (Number.isNaN(paidAtTimestamp)) {
    return undefined;
  }

  return new Date(paidAtTimestamp + PENDING_SHIPMENT_REFUND_WINDOW_MS).toISOString();
}

export function OrderDetailScreen() {
  const router = useRouter();
  const safeBack = useSafeRouterBack('/mine-orders');
  const params = useLocalSearchParams<{ orderId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { orders, errorMessage, payOrder, cancelOrder, requestRefund, confirmReceived, refreshDetail } = useOrders();
  const { showToast } = useTransientToast();
  const orderId = pickFirstParam(params.orderId);
  const order = useMemo(() => orders.find((item) => item.orderId === orderId) ?? null, [orderId, orders]);
  const paymentCountdown = useCountdownLabel(order?.paymentDeadlineAt);
  const refundDeadlineAt = resolveRefundDeadline(order);
  const refundCountdown = useCountdownLabel(refundDeadlineAt);
  const displayStatus = order ? getDisplayOrderStatus(order) : null;
  const canRefundPendingShipment = displayStatus === 'pending-shipment' && isFutureTime(refundDeadlineAt);
  const paymentActionLabel =
    displayStatus === 'pending-payment' && paymentCountdown ? `去支付 ${paymentCountdown}` : '去支付';
  const [expanded, setExpanded] = useState(false);
  const [cancelVisible, setCancelVisible] = useState(false);
  const [cancelReason, setCancelReason] = useState('暂时不需要这个商品');
  const [refundVisible, setRefundVisible] = useState(false);
  const [refundReason, setRefundReason] = useState('无法使用/少用/错用优惠券');
  const [refundSuccessVisible, setRefundSuccessVisible] = useState(false);
  const [confirmReceiveVisible, setConfirmReceiveVisible] = useState(false);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [sheetSubmitting, setSheetSubmitting] = useState(false);
  const pendingSheetActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (errorMessage) {
      showToast(errorMessage);
    }
  }, [errorMessage, showToast]);

  useEffect(() => {
    if (orderId) {
      void refreshDetail(orderId).catch((error) => {
        showToast(error instanceof Error ? error.message : '获取订单详情失败');
      });
    }
  }, [orderId, refreshDetail, showToast]);

  const runPendingSheetAction = () => {
    const action = pendingSheetActionRef.current;
    pendingSheetActionRef.current = null;
    action?.();
  };

  const closeCancelSheet = () => {
    if (!sheetSubmitting) {
      setCancelVisible(false);
    }
  };

  const closeRefundSheet = () => {
    if (!sheetSubmitting) {
      setRefundVisible(false);
    }
  };

  const closeRefundSuccessSheet = () => {
    pendingSheetActionRef.current = () => {
      router.replace({
        pathname: '/mine-orders',
        params: { tab: 'all' },
      });
    };
    setRefundSuccessVisible(false);
  };

  const closeConfirmReceiveSheet = () => {
    if (!sheetSubmitting) {
      setConfirmReceiveVisible(false);
    }
  };

  const handlePay = async () => {
    if (!order || paySubmitting) {
      return;
    }

    try {
      setPaySubmitting(true);
      const nextOrder = await payOrder(order.orderId);
      const nextStatus = Array.isArray(nextOrder) ? undefined : nextOrder?.status;

      if (nextStatus === 'pending-shipment') {
        showToast('支付成功，订单已进入待发货');
        router.replace({
          pathname: '/mine-orders',
          params: { tab: 'pending-shipment' },
        });
        return;
      }

      showToast('支付已发起，等待微信回调确认，当前仍为待支付');
      router.replace({
        pathname: '/mine-orders',
        params: { tab: 'pending-payment' },
      });
    } catch (error) {
      if (isWechatPayCanceled(error)) {
        showToast('已取消支付，订单仍为待支付');
        return;
      }

      showToast(error instanceof Error ? error.message : '支付失败，请稍后重试');
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!order) {
      return;
    }

    const nextOrderId = order.orderId;

    try {
      setSheetSubmitting(true);
      await cancelOrder(nextOrderId);
      pendingSheetActionRef.current = () => {
        router.replace({
          pathname: '/mine-orders',
          params: { tab: 'all' },
        });
      };
      setCancelVisible(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '取消订单失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleRefund = async () => {
    if (!order) {
      return;
    }

    const nextOrderId = order.orderId;

    try {
      setSheetSubmitting(true);
      await requestRefund(nextOrderId, refundReason);
      pendingSheetActionRef.current = () => {
        setRefundSuccessVisible(true);
      };
      setRefundVisible(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '退款申请失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleConfirmReceive = async () => {
    if (!order) {
      return;
    }

    const nextOrderId = order.orderId;

    try {
      setSheetSubmitting(true);
      await confirmReceived(nextOrderId);
      pendingSheetActionRef.current = () => {
        router.replace({
          pathname: '/order-review',
          params: {
            orderId: nextOrderId,
          },
        });
      };
      setConfirmReceiveVisible(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '确认收货失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleCopyOrderNo = async () => {
    if (!order?.orderNo) {
      showToast('暂无可复制的订单号');
      return;
    }

    try {
      await Clipboard.setStringAsync(order.orderNo);
      showToast('订单号已复制');
    } catch {
      showToast('复制失败，请稍后重试');
    }
  };

  const handleViewLogistics = async () => {
    if (orderId) {
      await refreshDetail(orderId).catch(() => undefined);
    }

    if (!order?.courier && !order?.trackingNumber && !order?.logisticsDetail && !order?.shippedAt) {
      showToast('暂无物流信息');
      return;
    }

    setExpanded(true);
    showToast('物流信息已更新');
  };

  if (!order) {
    return (
      <MinePageShell title="订单详情" onBack={safeBack} bodyPaddingHorizontal={14}>
        <OrderSectionCard
          style={{
            paddingTop: scaleSize(28),
            paddingBottom: scaleSize(28),
            alignItems: 'center',
          }}>
          <Text
            style={{
              color: '#999999',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}>
            当前订单不存在
          </Text>
        </OrderSectionCard>
      </MinePageShell>
    );
  }

  return (
    <>
      <MinePageShell
        title={displayStatus === 'closed' ? '交易关闭' : getDetailTitle(order)}
        onBack={safeBack}
        backgroundColor={displayStatus === 'completed' ? '#F2F2F2' : undefined}
        bodyPaddingHorizontal={14}
        rightSlotWidth={displayStatus === 'pending-payment' ? 138 : 36}
        right={
          displayStatus === 'pending-payment' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(18),
                }}>
                剩
              </Text>
              <Text
                style={{
                  marginLeft: scaleSize(2),
                  color: '#FF6E78',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(18),
                  fontWeight: '600',
                }}>
                {paymentCountdown ?? '--:--:--'}
              </Text>
              <Text
                style={{
                  marginLeft: scaleSize(4),
                  color: '#222222',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(18),
                }}>
                支付关闭
              </Text>
            </View>
          ) : null
        }
        footer={
          displayStatus === 'pending-payment' ? (
            <DoubleFooter
              leftLabel="取消订单"
              rightLabel={paySubmitting ? '支付中...' : paymentActionLabel}
              onLeft={() => setCancelVisible(true)}
              onRight={() => void handlePay()}
              disabled={paySubmitting}
            />
          ) : displayStatus === 'pending-shipment' && canRefundPendingShipment ? (
            <SingleFooter label={refundCountdown ? `申请退款 ${refundCountdown}` : '申请退款'} onPress={() => setRefundVisible(true)} />
          ) : displayStatus === 'pending-receive' ? (
            <DoubleFooter
              leftLabel="查看物流"
              rightLabel="确认收货"
              onLeft={() => void handleViewLogistics()}
              onRight={() => setConfirmReceiveVisible(true)}
            />
          ) : displayStatus === 'completed' ? (
            <TripleFooter
              labels={[
                { text: '查看物流', onPress: () => void handleViewLogistics() },
                {
                  text: '再买一单',
                  onPress: () =>
                    router.push({
                      pathname: '/order-confirm',
                      params: { orderId: order.orderId },
                    }),
                  variant: 'ghost-red',
                },
                order.review
                  ? null
                  : {
                      text: '去评价',
                      onPress: () =>
                        router.push({
                          pathname: '/order-review',
                          params: { orderId: order.orderId },
                        }),
                    },
              ]}
            />
          ) : null
        }>
          <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            gap: scaleSize(14),
            paddingBottom: scaleSize(16),
          }}>
          {displayStatus !== 'completed' ? (
            <OrderStatusHero
              order={order}
              displayStatus={displayStatus ?? order.status}
              paymentCountdown={paymentCountdown}
              refundCountdown={refundCountdown}
            />
          ) : null}

          {displayStatus === 'pending-payment' ? (
            <OrderSectionCard
              style={{
                paddingTop: scaleSize(6),
                paddingBottom: scaleSize(6),
              }}>
              <OrderAddressSummary
                address={order.address}
                onPress={() =>
                  router.push({
                    pathname: '/mine-addresses',
                    params: {
                      mode: 'select',
                      orderId: order.orderId,
                    },
                  })
                }
              />
            </OrderSectionCard>
          ) : displayStatus === 'pending-shipment' || displayStatus === 'pending-receive' ? (
            <OrderSectionCard
              style={{
                paddingTop: scaleSize(18),
                paddingBottom: scaleSize(18),
              }}>
              <OrderDetailTimeline
                title={
                  displayStatus === 'pending-shipment'
                    ? (order.logisticsSummary ?? '商品正在定制中，请耐心等待发货')
                    : buildLogisticsTitle(order)
                }
                detail={displayStatus === 'pending-receive' ? buildLogisticsDetail(order) : undefined}
                delivered={displayStatus === 'pending-receive'}
                showMore={displayStatus === 'pending-receive'}
                onPressMore={() => void handleViewLogistics()}
                address={order.address}
              />
            </OrderSectionCard>
          ) : null}

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(16),
              paddingBottom: scaleSize(16),
            }}>
            <OrderProductHeader
              order={order}
              compact
              bottomActions={
                displayStatus === 'pending-shipment' || displayStatus === 'pending-receive' || displayStatus === 'completed' ? (
                  <OrderActionButton
                    label="再买一单"
                    size="large"
                    onPress={() =>
                      router.push({
                        pathname: '/order-confirm',
                        params: { orderId: order.orderId },
                      })
                    }
                  />
                ) : null
              }
            />

            <View
              style={{
                marginTop: scaleSize(16),
                borderTopWidth: 1,
                borderTopColor: '#F0F0F0',
                paddingTop: scaleSize(10),
              }}>
              {displayStatus === 'pending-payment' ? (
                <>
                  <OrderInfoRow label="商品总价" value={`¥ ${formatPrice(order.goodsAmount)}`} />
                  <OrderInfoRow label="订单运费" value="免配送费" />
                  <OrderInfoRow label="优惠金额" value={`-¥ ${formatPrice(order.couponDiscount)}`} />
                  <OrderInfoRow label="需付款" value={`¥${formatPrice(order.payableAmount)}`} valueColor="#222222" />
                  <OrderInfoRow label="发货时间" value="按制作工艺进度预计3天内发货" />
                  <OrderInfoRow
                    label="订单编号"
                    rightSlot={
                      <Pressable onPress={() => void handleCopyOrderNo()}>
                        <Text
                          style={{
                            marginLeft: scaleSize(8),
                            color: '#4A4A4A',
                            fontSize: scaleSize(13),
                            lineHeight: scaleSize(18),
                          }}>
                          {order.orderNo} 复制
                        </Text>
                      </Pressable>
                    }
                  />
                  <OrderInfoRow label="下单时间" value={formatDisplayTime(order.createdAt)} />
                </>
              ) : (
                <>
                  <OrderInfoRow label="实付款" value={`¥${formatPrice(order.payableAmount)}`} valueColor="#222222" />
                  {expanded ? <OrderInfoRow label="订单运费" value="¥0" /> : null}
                  {expanded ? <OrderInfoRow label="优惠金额" value={`-¥${formatPrice(order.couponDiscount)}`} /> : null}
                  <OrderInfoRow label="商品金额" value={`¥${formatPrice(order.goodsAmount)}`} />
                  <View
                    style={{
                      marginTop: scaleSize(6),
                      marginBottom: scaleSize(6),
                      borderTopWidth: 1,
                      borderTopColor: '#F0F0F0',
                    }}
                  />
                  <OrderInfoRow
                    label="订单编号"
                    rightSlot={
                      <Pressable onPress={() => void handleCopyOrderNo()}>
                        <Text
                          style={{
                            marginLeft: scaleSize(8),
                            color: '#4A4A4A',
                            fontSize: scaleSize(13),
                            lineHeight: scaleSize(18),
                          }}>
                          {order.orderNo} 复制
                        </Text>
                      </Pressable>
                    }
                  />
                  <OrderInfoRow label="下单时间" value={formatDisplayTime(order.createdAt)} />
                  {expanded && order.paidAt ? <OrderInfoRow label="付款时间" value={formatDisplayTime(order.paidAt)} /> : null}
                  {expanded && order.courier ? <OrderInfoRow label="快递公司" value={order.courier} /> : null}
                  {expanded && order.trackingNumber ? <OrderInfoRow label="快递单号" value={order.trackingNumber} /> : null}
                  {expanded && order.shippedAt ? <OrderInfoRow label="发货时间" value={formatDisplayTime(order.shippedAt)} /> : null}
                  {expanded && order.completedAt ? <OrderInfoRow label="成交时间" value={formatDisplayTime(order.completedAt)} /> : null}
                  {expanded ? <OrderInfoRow label="支付方式" value="微信支付" /> : null}
                  <View
                    style={{
                      minHeight: scaleSize(32),
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}>
                    <Text
                      style={{
                        color: '#B6B6B6',
                        fontSize: scaleSize(13),
                        lineHeight: scaleSize(18),
                      }}>
                      更多信息
                    </Text>
                    <View style={{ flex: 1 }} />
                    <OrderMoreInfoToggle expanded={expanded} onPress={() => setExpanded((current) => !current)} />
                  </View>
                </>
              )}
            </View>
          </OrderSectionCard>
        </ScrollView>
      </MinePageShell>

      <ReasonSelectionSheet
        visible={cancelVisible}
        title="选择取消原因"
        reasons={['暂时不需要这个商品', '收货地址选择/填写有误', '商品规格/款式/数量错选']}
        selectedReason={cancelReason}
        confirmLabel="确认取消"
        submitting={sheetSubmitting}
        onSelectReason={setCancelReason}
        onClose={closeCancelSheet}
        onAfterClose={runPendingSheetAction}
        onConfirm={() => void handleCancel()}
      />

      <ReasonSelectionSheet
        visible={refundVisible}
        title="选择退款原因"
        reasons={['无法使用/少用/错用优惠券', '没有运费险/七天无理由退货等保障', '其他']}
        selectedReason={refundReason}
        confirmLabel="确认退款"
        submitting={sheetSubmitting}
        onSelectReason={setRefundReason}
        onClose={closeRefundSheet}
        onAfterClose={runPendingSheetAction}
        onConfirm={() => void handleRefund()}
      />

      <SingleActionSheet
        visible={refundSuccessVisible}
        title="退款成功"
        message="支付金额会在1-3个工作日内原路打回"
        actionLabel="我知道了"
        actionVariant="outline"
        onClose={closeRefundSuccessSheet}
        onAfterClose={runPendingSheetAction}
        onAction={closeRefundSuccessSheet}
      />

      <SingleActionSheet
        visible={confirmReceiveVisible}
        title="包裹尚未签收，请谨慎收货"
        message="物流轨迹显示快递尚未签收，确定要收货吗"
        actionLabel="确认收货并评价"
        submitting={sheetSubmitting}
        onClose={closeConfirmReceiveSheet}
        onAfterClose={runPendingSheetAction}
        onAction={() => void handleConfirmReceive()}
      />
    </>
  );
}

function OrderStatusHero({
  order,
  displayStatus,
  paymentCountdown,
  refundCountdown,
}: {
  order: OrderRecord;
  displayStatus: OrderRecord['status'];
  paymentCountdown: string | null;
  refundCountdown: string | null;
}) {
  const { scaleSize } = useDesignScale();
  const statusCopy = (() => {
    switch (displayStatus) {
      case 'pending-payment':
        return {
          title: '待支付',
          detail: paymentCountdown ? `请在 ${paymentCountdown} 内完成支付，超时订单将自动关闭` : '请尽快完成支付，超时订单将自动关闭',
          accent: '#FF6E78',
        };
      case 'pending-shipment':
        return {
          title: '待发货',
          detail: refundCountdown ? `商品正在定制中，${refundCountdown} 内可申请退款` : '商品正在定制中，请耐心等待发货',
          accent: '#4F8BF8',
        };
      case 'pending-receive':
        return {
          title: '待收货',
          detail: order.logisticsSummary ?? '包裹正在运输中，请留意物流动态',
          accent: '#4F8BF8',
        };
      case 'completed':
        return {
          title: '交易完成',
          detail: order.review ? '感谢你的评价，欢迎再次购买' : '商品已完成收货，可以去评价一下',
          accent: '#222222',
        };
      case 'closed':
        return {
          title: '交易关闭',
          detail: '订单支付已超时关闭，可重新下单',
          accent: '#222222',
        };
      default:
        return {
          title: displayStatus === 'cancelled' ? '已取消' : getDetailTitle(order),
          detail: '订单状态已更新',
          accent: '#222222',
        };
    }
  })();

  return (
    <OrderSectionCard
      style={{
        paddingTop: scaleSize(14),
        paddingBottom: scaleSize(14),
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: scaleSize(34),
            height: scaleSize(34),
            borderRadius: 999,
            backgroundColor: '#F6F6F6',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: scaleSize(10),
          }}>
          <View
            style={{
              width: scaleSize(10),
              height: scaleSize(10),
              borderRadius: 999,
              backgroundColor: statusCopy.accent,
            }}
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(22),
              fontWeight: '600',
            }}>
            {statusCopy.title}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(4),
              color: '#7C7C7C',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(17),
            }}>
            {statusCopy.detail}
          </Text>
        </View>
      </View>
    </OrderSectionCard>
  );
}

function formatDisplayTime(value?: string) {
  if (!value) {
    return '-';
  }

  return new Date(value).toISOString().slice(0, 19).replace('T', ' ');
}

function SingleFooter({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={onPress}
      style={{
        alignSelf: 'flex-end',
        minWidth: scaleSize(140),
        height: scaleSize(40),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: '#D8D8D8',
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scaleSize(18),
      }}>
      <Text
        style={{
          color: '#4A4A4A',
          fontSize: scaleSize(14),
          lineHeight: scaleSize(18),
        }}>
        {label}
      </Text>
    </Pressable>
  );
}

function DoubleFooter({
  leftLabel,
  rightLabel,
  onLeft,
  onRight,
  disabled = false,
}: {
  leftLabel: string;
  rightLabel: string;
  onLeft: () => void;
  onRight: () => void;
  disabled?: boolean;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View style={{ flexDirection: 'row', gap: scaleSize(12) }}>
      <View style={{ flex: 1 }}>
        <Pressable
          disabled={disabled}
          onPress={onLeft}
          style={{
            height: scaleSize(42),
            borderRadius: 999,
            borderWidth: 1,
            borderColor: '#D8D8D8',
            backgroundColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: disabled ? 0.55 : 1,
          }}>
          <Text
            style={{
              color: '#4A4A4A',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(18),
            }}>
            {leftLabel}
          </Text>
        </Pressable>
      </View>
      <View style={{ flex: 1 }}>
        <Pressable
          disabled={disabled}
          onPress={onRight}
          style={{
            height: scaleSize(42),
            borderRadius: 999,
            backgroundColor: '#222222',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: disabled ? 0.55 : 1,
          }}>
          <Text
            style={{
              color: '#FFFFFF',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(18),
              fontWeight: '600',
            }}>
            {rightLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function TripleFooter({
  labels,
}: {
  labels: (
    | {
        text: string;
        onPress: () => void;
        variant?: 'outline' | 'ghost-red';
      }
    | null
  )[];
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        flexDirection: 'row',
        gap: scaleSize(12),
        paddingHorizontal: scaleSize(10),
        paddingVertical: scaleSize(10),
        borderRadius: scaleSize(26),
        backgroundColor: '#F2F2F2',
      }}>
      {labels
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map((item) => (
          <View key={item.text} style={{ flex: 1 }}>
            <Pressable
              onPress={item.onPress}
              style={{
                height: scaleSize(40),
                borderRadius: 999,
                borderWidth: 1,
                borderColor: item.variant === 'ghost-red' ? '#FF6E78' : '#D8D8D8',
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#000000',
                shadowOffset: { width: 0, height: scaleSize(2) },
                shadowOpacity: 0.05,
                shadowRadius: scaleSize(6),
                elevation: 1,
              }}>
              <Text
                style={{
                  color: item.variant === 'ghost-red' ? '#FF6E78' : '#4A4A4A',
                  fontSize: scaleSize(item.variant === 'ghost-red' ? 13 : 12),
                  lineHeight: scaleSize(item.variant === 'ghost-red' ? 18 : 17),
                  fontWeight: item.variant === 'ghost-red' ? '500' : '400',
                }}>
                {item.text}
              </Text>
            </Pressable>
          </View>
        ))}
    </View>
  );
}

function ReasonSelectionSheet({
  visible,
  title,
  reasons,
  selectedReason,
  confirmLabel,
  submitting = false,
  onSelectReason,
  onClose,
  onAfterClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  reasons: string[];
  selectedReason: string;
  confirmLabel: string;
  submitting?: boolean;
  onSelectReason: (reason: string) => void;
  onClose: () => void;
  onAfterClose?: () => void;
  onConfirm: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      title={title}
      closeDisabled={submitting}>
      <View style={{ gap: scaleSize(12) }}>
        {reasons.map((reason) => (
          <OrderSelectionRow
            key={reason}
            label={reason}
            selected={selectedReason === reason}
            onPress={() => {
              if (!submitting) {
                onSelectReason(reason);
              }
            }}
          />
        ))}
      </View>

      <OrderSheetDualActions
        cancelLabel="我再想想"
        confirmLabel={confirmLabel}
        disabled={submitting}
        confirmLoading={submitting}
        confirmLoadingLabel="处理中..."
        onCancel={onClose}
        onConfirm={onConfirm}
      />
    </OrderSheetContainer>
  );
}

function SingleActionSheet({
  visible,
  title,
  message,
  actionLabel,
  actionVariant = 'filled',
  submitting = false,
  onClose,
  onAfterClose,
  onAction,
}: {
  visible: boolean;
  title: string;
  message: string;
  actionLabel: string;
  actionVariant?: 'filled' | 'outline';
  submitting?: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  onAction: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const success = title.includes('成功');

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      title={title}
      closeDisabled={submitting}>
      {success ? (
        <View style={{ alignItems: 'center', marginBottom: scaleSize(14) }}>
          <OrderSuccessIcon size={scaleSize(64)} />
        </View>
      ) : null}

      <Text
        style={{
          textAlign: 'center',
          color: '#555555',
          fontSize: scaleSize(15),
          lineHeight: scaleSize(22),
        }}>
        {message}
      </Text>

      <OrderSheetButton
        label={actionLabel}
        disabled={submitting}
        loading={submitting}
        loadingLabel="处理中..."
        onPress={onAction}
        variant={actionVariant}
        style={{ marginTop: scaleSize(28) }}
      />
    </OrderSheetContainer>
  );
}
