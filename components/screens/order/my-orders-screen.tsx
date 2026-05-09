import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import {
  getOrderStatusLabel,
  OrderActionButton,
  OrderSheetButton,
  OrderSheetContainer,
  OrderSheetDualActions,
  OrderPaymentRow,
  OrderProductHeader,
  OrderSectionCard,
  OrderSelectionRow,
  OrderStatusTabs,
  OrderSuccessIcon,
  useCountdownLabel,
} from '@/components/order';
import type { OrderRecord, OrderTabKey } from '@/features/order';
import { useOrders } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

function pickFirstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatPayableAmount(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value.toFixed(2);
  }

  if (typeof value !== 'string') {
    return '0.00';
  }

  const normalized = value
    .trim()
    .replace(/[,\s]/g, '')
    .replace(/[￥¥]/g, '')
    .replace(/元$/u, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed.toFixed(2) : '0.00';
}

function isWechatPayCanceled(error: unknown) {
  return error instanceof Error && error.message.includes('用户已取消操作');
}

function resolveOrderPaymentDeadlineTimestamp(order: OrderRecord) {
  if (order.paymentDeadlineAt) {
    const deadlineTimestamp = Date.parse(order.paymentDeadlineAt);

    if (!Number.isNaN(deadlineTimestamp)) {
      return deadlineTimestamp;
    }
  }

  const createdAtTimestamp = Date.parse(order.createdAt);

  if (Number.isNaN(createdAtTimestamp)) {
    return null;
  }

  return createdAtTimestamp + 15 * 60 * 1000;
}

function isOrderPaymentExpired(order: OrderRecord) {
  if (order.status !== 'pending-payment') {
    return false;
  }

  const deadlineTimestamp = resolveOrderPaymentDeadlineTimestamp(order);
  return deadlineTimestamp !== null && deadlineTimestamp <= Date.now();
}

function getDisplayOrderStatus(order: OrderRecord) {
  return isOrderPaymentExpired(order) ? 'closed' : order.status;
}

function getTabOrders(orders: OrderRecord[], tab: OrderTabKey) {
  const sortedOrders = [...orders].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));

  if (tab === 'all') {
    return sortedOrders;
  }

  return sortedOrders.filter((order) => {
    const displayStatus = getDisplayOrderStatus(order);

    if (tab === 'completed') {
      return displayStatus === 'completed';
    }

    return displayStatus === tab;
  });
}

export function MyOrdersScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { orders, loading, errorMessage, payOrder, cancelOrder, requestRefund, confirmReceived, deleteOrder } = useOrders();
  const { showToast } = useTransientToast();
  const initialTab = pickFirstParam(params.tab) as OrderTabKey | undefined;
  const [activeTab, setActiveTab] = useState<OrderTabKey>(initialTab ?? 'all');
  const [paymentOrder, setPaymentOrder] = useState<OrderRecord | null>(null);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<OrderRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('暂时不需要这个商品');
  const [refundOrderTarget, setRefundOrderTarget] = useState<OrderRecord | null>(null);
  const [refundReason, setRefundReason] = useState('无法使用/少用/错用优惠券');
  const [refundSuccessVisible, setRefundSuccessVisible] = useState(false);
  const [confirmReceiveTarget, setConfirmReceiveTarget] = useState<OrderRecord | null>(null);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [sheetSubmitting, setSheetSubmitting] = useState(false);
  const pendingSheetActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (errorMessage) {
      showToast(errorMessage);
    }
  }, [errorMessage, showToast]);

  const counts = useMemo(
    () => ({
      all: orders.length,
      'pending-payment': orders.filter((order) => getDisplayOrderStatus(order) === 'pending-payment').length,
      'pending-shipment': orders.filter((order) => getDisplayOrderStatus(order) === 'pending-shipment').length,
      'pending-receive': orders.filter((order) => getDisplayOrderStatus(order) === 'pending-receive').length,
      completed: orders.filter((order) => getDisplayOrderStatus(order) === 'completed').length,
    }),
    [orders]
  );
  const visibleOrders = useMemo(() => getTabOrders(orders, activeTab), [activeTab, orders]);

  const runPendingSheetAction = () => {
    const action = pendingSheetActionRef.current;
    pendingSheetActionRef.current = null;
    action?.();
  };

  const closePaymentSheet = () => {
    setPaymentOrder(null);
  };

  const closeCancelSheet = () => {
    if (!sheetSubmitting) {
      setCancelOrderTarget(null);
    }
  };

  const closeRefundSheet = () => {
    if (!sheetSubmitting) {
      setRefundOrderTarget(null);
    }
  };

  const closeConfirmReceiveSheet = () => {
    if (!sheetSubmitting) {
      setConfirmReceiveTarget(null);
    }
  };

  const handleOpenDetail = (order: OrderRecord) => {
    if (order.status === 'cancelled' || order.status === 'closed' || isOrderPaymentExpired(order)) {
      return;
    }

    router.push({
      pathname: '/order-detail',
      params: {
        orderId: order.orderId,
      },
    });
  };

  const handleConfirmReceive = async () => {
    if (!confirmReceiveTarget) {
      return;
    }

    const nextOrderId = confirmReceiveTarget.orderId;

    try {
      setSheetSubmitting(true);
      await confirmReceived(nextOrderId);
      pendingSheetActionRef.current = () => {
        router.push({
          pathname: '/order-review',
          params: {
            orderId: nextOrderId,
          },
        });
      };
      setConfirmReceiveTarget(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '确认收货失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handlePayOrder = async () => {
    if (!paymentOrder) {
      return;
    }

    const nextOrderId = paymentOrder.orderId;

    try {
      setPaymentSubmitting(true);
      const nextOrder = await payOrder(nextOrderId);
      const nextStatus = Array.isArray(nextOrder) ? undefined : nextOrder?.status;
      pendingSheetActionRef.current = () => {
        if (nextStatus === 'pending-shipment') {
          showToast('支付成功，订单已进入待发货');
          setActiveTab('pending-shipment');
          return;
        }

        showToast('支付已发起，等待微信回调确认，当前仍为待支付');
        setActiveTab('pending-payment');
      };
      setPaymentOrder(null);
    } catch (error) {
      if (isWechatPayCanceled(error)) {
        setPaymentOrder(null);
        showToast('已取消支付，订单仍为待支付');
        return;
      }

      showToast(error instanceof Error ? error.message : '支付失败，请稍后重试');
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!cancelOrderTarget) {
      return;
    }

    const nextOrderId = cancelOrderTarget.orderId;

    try {
      setSheetSubmitting(true);
      await cancelOrder(nextOrderId);
      pendingSheetActionRef.current = () => {
        showToast('订单已取消');
        setActiveTab('all');
      };
      setCancelOrderTarget(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '取消订单失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleRefundOrder = async () => {
    if (!refundOrderTarget) {
      return;
    }

    const nextOrderId = refundOrderTarget.orderId;

    try {
      setSheetSubmitting(true);
      await requestRefund(nextOrderId, refundReason);
      pendingSheetActionRef.current = () => {
        setRefundSuccessVisible(true);
        setActiveTab('all');
      };
      setRefundOrderTarget(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '退款申请失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      await deleteOrder(orderId);
      showToast('订单已删除');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除订单失败，请稍后重试');
    }
  };

  return (
    <>
      <MinePageShell
        title="我的订单"
        onBack={() => router.back()}
        bodyPaddingHorizontal={0}
        bodyPaddingTop={0}
        scrollable={false}>
        <View style={{ backgroundColor: '#FFFFFF', paddingHorizontal: scaleSize(16) }}>
          <OrderStatusTabs activeTab={activeTab} counts={counts} onChange={setActiveTab} />
        </View>

        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: scaleSize(20),
            paddingTop: scaleSize(16),
            paddingBottom: scaleSize(28),
          }}>
          {visibleOrders.map((order) => (
            <OrderListCard
              key={order.orderId}
              order={order}
              onPress={() => handleOpenDetail(order)}
              onPay={() => setPaymentOrder(order)}
              onCancel={() => setCancelOrderTarget(order)}
              onRefund={() => setRefundOrderTarget(order)}
              onConfirmReceive={() => setConfirmReceiveTarget(order)}
              onViewLogistics={() => handleOpenDetail(order)}
              onReview={() =>
                router.push({
                  pathname: '/order-review',
                  params: {
                    orderId: order.orderId,
                  },
                })
              }
              onRebuy={() =>
                router.push({
                  pathname: '/order-confirm',
                  params: {
                    orderId: order.orderId,
                  },
                })
              }
              onDelete={() => void handleDeleteOrder(order.orderId)}
            />
          ))}

          {!visibleOrders.length && !loading ? (
            <OrderSectionCard
              style={{
                paddingTop: scaleSize(28),
                paddingBottom: scaleSize(28),
                alignItems: 'center',
              }}>
              <Text
                style={{
                  color: '#A0A0A0',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(20),
                }}>
                当前状态下还没有订单
              </Text>
            </OrderSectionCard>
          ) : null}
        </ScrollView>
      </MinePageShell>

      <PaymentSheet
        visible={Boolean(paymentOrder)}
        order={paymentOrder}
        submitting={paymentSubmitting}
        onClose={closePaymentSheet}
        onAfterClose={runPendingSheetAction}
        onConfirm={() => void handlePayOrder()}
      />

      <ReasonSelectionSheet
        visible={Boolean(cancelOrderTarget)}
        title="选择取消原因"
        reasons={['暂时不需要这个商品', '收货地址选择/填写有误', '商品规格/款式/数量错选']}
        selectedReason={cancelReason}
        confirmLabel="确认取消"
        submitting={sheetSubmitting}
        onSelectReason={setCancelReason}
        onClose={closeCancelSheet}
        onAfterClose={runPendingSheetAction}
        onConfirm={() => void handleCancelOrder()}
      />

      <ReasonSelectionSheet
        visible={Boolean(refundOrderTarget)}
        title="选择退款原因"
        reasons={['无法使用/少用/错用优惠券', '没有运费险/七天无理由退货等保障', '其他']}
        selectedReason={refundReason}
        confirmLabel="确认退款"
        submitting={sheetSubmitting}
        onSelectReason={setRefundReason}
        onClose={closeRefundSheet}
        onAfterClose={runPendingSheetAction}
        onConfirm={() => void handleRefundOrder()}
      />

      <SingleActionSheet
        visible={refundSuccessVisible}
        title="退款成功"
        message="支付金额会在1-3个工作日内原路打回"
        actionLabel="我知道了"
        actionVariant="outline"
        onClose={() => setRefundSuccessVisible(false)}
        onAfterClose={runPendingSheetAction}
        onAction={() => setRefundSuccessVisible(false)}
      />

      <SingleActionSheet
        visible={Boolean(confirmReceiveTarget)}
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

function OrderListCard({
  order,
  onPress,
  onPay,
  onCancel,
  onRefund,
  onConfirmReceive,
  onViewLogistics,
  onReview,
  onRebuy,
  onDelete,
}: {
  order: OrderRecord;
  onPress: () => void;
  onPay: () => void;
  onCancel: () => void;
  onRefund: () => void;
  onConfirmReceive: () => void;
  onViewLogistics: () => void;
  onReview: () => void;
  onRebuy: () => void;
  onDelete: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const paymentCountdown = useCountdownLabel(order.paymentDeadlineAt);
  const displayStatus = getDisplayOrderStatus(order);
  const refundCountdown = useCountdownLabel(order.refundDeadlineAt);
  const paymentActionLabel = paymentCountdown && displayStatus === 'pending-payment' ? `去支付 ${paymentCountdown}` : '去支付';
  const bannerText =
    displayStatus === 'pending-payment'
      ? '商品热销中，数量有限，请尽快支付哦～'
      : displayStatus === 'pending-shipment'
        ? `${order.logisticsSummary ?? '定制中'}   ${order.estimatedDeliveryText ?? ''}`
        : displayStatus === 'pending-receive'
          ? `已发货   ${order.estimatedDeliveryText ?? ''}`
          : undefined;

  return (
    <OrderSectionCard
      style={{
        marginBottom: scaleSize(14),
        paddingTop: scaleSize(16),
        paddingBottom: scaleSize(16),
        paddingHorizontal: scaleSize(16),
      }}>
      <OrderProductHeader
        order={order}
        onPress={onPress}
        compact
        rightTopLabel={getOrderStatusLabel(displayStatus)}
        bannerText={bannerText}
        bannerIcon={displayStatus === 'pending-receive' ? 'delivered' : 'customizing'}
        showRatingHint={displayStatus === 'completed'}
        bottomActions={
          displayStatus === 'pending-payment' ? (
            <>
              <OrderActionButton label="取消订单" onPress={onCancel} />
              <OrderActionButton label={paymentActionLabel} variant="filled" onPress={onPay} />
            </>
          ) : displayStatus === 'pending-shipment' ? (
            <OrderActionButton label={refundCountdown ? `申请退款 ${refundCountdown}` : '申请退款'} onPress={onRefund} />
          ) : displayStatus === 'pending-receive' ? (
            <>
              <OrderActionButton label="查看物流" onPress={onViewLogistics} />
              <OrderActionButton label="确认收货" variant="filled" onPress={onConfirmReceive} />
            </>
          ) : displayStatus === 'completed' ? (
            <>
              <OrderActionButton label="再买一单" onPress={onRebuy} />
              {!order.review ? <OrderActionButton label="去评价" onPress={onReview} /> : null}
            </>
          ) : (
            <>
              <OrderActionButton label="删除订单" onPress={onDelete} />
              <OrderActionButton label="再次购买" variant="filled" onPress={onRebuy} />
            </>
          )
        }
      />
    </OrderSectionCard>
  );
}

function PaymentSheet({
  visible,
  order,
  submitting = false,
  onClose,
  onAfterClose,
  onConfirm,
}: {
  visible: boolean;
  order: OrderRecord | null;
  submitting?: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  onConfirm: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const payableAmountText = formatPayableAmount(order?.payableAmount);

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeDisabled={false}
      bodyTopSpacing={scaleSize(10)}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(24),
              lineHeight: scaleSize(30),
              fontWeight: '700',
            }}>
            ¥
          </Text>
          <Text
            style={{
              marginLeft: scaleSize(2),
              color: '#222222',
              fontSize: scaleSize(44),
              lineHeight: scaleSize(48),
              fontWeight: '700',
            }}>
            {payableAmountText}
          </Text>
        </View>
      </View>

      <OrderSectionCard
        style={{
          marginTop: scaleSize(22),
          paddingTop: scaleSize(2),
          paddingBottom: scaleSize(2),
        }}>
        <OrderPaymentRow selected />
      </OrderSectionCard>

      <OrderSheetButton
        label="立即支付"
        loading={submitting}
        loadingLabel="支付中..."
        onPress={onConfirm}
        style={{ marginTop: scaleSize(26) }}
      />
    </OrderSheetContainer>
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
