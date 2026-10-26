import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect } from "@react-navigation/native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { MinePageShell } from "@/components/mine";
import { ConfirmDialogModal } from "@/components/ui/confirm-dialog-modal";
import {
  DeleteOrderSheet,
  OrderActionButton,
  OrderAddressSummary,
  OrderCountdownActionButton,
  OrderPaymentCountdownButton,
  OrderDetailTimeline,
  OrderInfoRow,
  OrderMoreInfoToggle,
  OrderProductHeader,
  OrderSectionCard,
  OrderSheetButton,
  OrderSheetContainer,
  OrderSheetDualActions,
  OrderSelectionRow,
  useCountdownLabel,
} from "@/components/order";
import type { OrderRecord } from "@/features/order";
import {
  canOpenOrderAddressEditor,
  canUpdateOrderAddress,
  getDisplayOrderStatus,
  getOrderTabForStatus,
  getPaymentConfirmedMessage,
  isPaymentConfirmedOrderStatus,
  isPendingPaymentOrderError,
  useOrders,
} from "@/features/order";
import { useDesignScale } from "@/hooks/use-design-scale";
import { useSafeRouterBack } from "@/hooks/use-safe-router-back";
import { useTransientToast } from "@/hooks/use-transient-toast";

const PENDING_SHIPMENT_REFUND_WINDOW_MS = 2 * 60 * 60 * 1000;
const PENDING_SHIPMENT_TIMELINE_TITLE = "您的专属手机壳正在用心制作中，完成后将尽快发出";

function pickFirstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatPrice(amount: number, fix = 2) {
  return amount.toFixed(2);
}

function isWechatPayCanceled(error: unknown) {
  return error instanceof Error && /用户已取消操作|支付已取消/u.test(error.message);
}

function renderPendingReceiveLogisticsTitle(order: OrderRecord) {
  return (
    order.logisticsSummary ||
    (order.courier ? `${order.courier}运输中` : "运输中")
  );
}

function getDetailTitle(order?: OrderRecord | null) {
  if (!order) {
    return "订单详情";
  }

  switch (order.status) {
    case "pending-payment":
      return "待支付";
    case "pending-shipment":
      return "待发货";
    case "pending-receive":
      return "待收货";
    case "completed":
      return "交易完成";
    case "cancelled":
      return "已取消";
    default:
      return "订单详情";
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

  return new Date(
    paidAtTimestamp + PENDING_SHIPMENT_REFUND_WINDOW_MS,
  ).toISOString();
}

function OrderNoCopyText({
  orderNo,
  onPress,
}: {
  orderNo: string;
  onPress: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={onPress}
      style={{
        marginLeft: scaleSize(8),
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      <Text
        style={{
          color: "#4A4A4A",
          fontSize: scaleSize(13),
        }}
      >
        {orderNo}{" "}
      </Text>
      <Text
        style={{
          color: "#4A4A4A",
          fontSize: scaleSize(13),
          textDecorationLine: "underline",
        }}
      >
        复制
      </Text>
    </Pressable>
  );
}

export function OrderDetailScreen() {
  const router = useRouter();
  const safeBack = useSafeRouterBack("/mine-orders");
  const params = useLocalSearchParams<{ orderId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { showToast } = useTransientToast();
  const orderId = pickFirstParam(params.orderId);
  // 详情页只需要这一条订单，不再请求整个订单列表。
  const {
    orders,
    errorMessage,
    payOrder,
    cancelOrder,
    requestRefund,
    confirmReceived,
    deleteOrder,
    refreshDetail,
  } = useOrders({ orderDetailId: orderId });
  const order = useMemo(
    () => orders.find((item) => item.orderId === orderId) ?? null,
    [orderId, orders],
  );
  const paymentCountdown = useCountdownLabel(order?.paymentDeadlineAt);
  const refundDeadlineAt = resolveRefundDeadline(order);
  const refundCountdown = useCountdownLabel(refundDeadlineAt);
  const displayStatus = order ? getDisplayOrderStatus(order) : null;
  const canRefundPendingShipment =
    displayStatus === "pending-shipment" && isFutureTime(refundDeadlineAt);
  const hasFooterActions =
    displayStatus === "pending-payment" ||
    displayStatus === "pending-shipment" ||
    displayStatus === "pending-receive" ||
    displayStatus === "completed";
  const [expanded, setExpanded] = useState(false);
  const [cancelVisible, setCancelVisible] = useState(false);
  const [cancelReason, setCancelReason] = useState("暂时不需要这个商品");
  const [refundVisible, setRefundVisible] = useState(false);
  const [refundReason, setRefundReason] = useState("无法使用/少用/错用优惠券");
  const [refundSuccessVisible, setRefundSuccessVisible] = useState(false);
  const [confirmReceiveVisible, setConfirmReceiveVisible] = useState(false);
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [sheetSubmitting, setSheetSubmitting] = useState(false);
  const [addressLimitVisible, setAddressLimitVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(Boolean(orderId));
  const pendingSheetActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (errorMessage) {
      showToast(errorMessage);
    }
  }, [errorMessage, showToast]);

  useFocusEffect(
    useCallback(() => {
      if (!orderId) {
        setDetailLoading(false);
        return undefined;
      }

      let active = true;
      setDetailLoading(true);

      void refreshDetail(orderId)
        .catch((error) => {
          showToast(error instanceof Error ? error.message : "获取订单详情失败");
        })
        .finally(() => {
          if (active) {
            setDetailLoading(false);
          }
        });

      return () => {
        active = false;
      };
    }, [orderId, refreshDetail, showToast])
  );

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
        pathname: "/mine-orders",
        params: { tab: "all" },
      });
    };
    setRefundSuccessVisible(false);
  };

  const closeConfirmReceiveSheet = () => {
    if (!sheetSubmitting) {
      setConfirmReceiveVisible(false);
    }
  };

  const closeDeleteSheet = () => {
    if (!sheetSubmitting) {
      setDeleteVisible(false);
    }
  };

  const handleDeleteOrder = async () => {
    if (!order) {
      return;
    }

    const nextOrderId = order.orderId;

    try {
      setSheetSubmitting(true);
      await deleteOrder(nextOrderId);
      pendingSheetActionRef.current = () => {
        router.replace({
          pathname: "/mine-orders",
          params: { tab: "all" },
        });
      };
      setDeleteVisible(false);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "删除订单失败，请稍后重试",
      );
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handlePay = async () => {
    if (!order || paySubmitting) {
      return;
    }

    try {
      setPaySubmitting(true);
      const nextOrder = await payOrder(order.orderId);
      const nextStatus = Array.isArray(nextOrder)
        ? undefined
        : nextOrder?.status;

      if (isPaymentConfirmedOrderStatus(nextStatus)) {
        showToast(getPaymentConfirmedMessage(nextStatus));
        router.replace({
          pathname: "/mine-orders",
          params: { tab: getOrderTabForStatus(nextStatus) },
        });
        return;
      }

      showToast("支付已发起，等待微信回调确认，当前仍为待支付");
      router.replace({
        pathname: "/mine-orders",
        params: { tab: "pending-payment" },
      });
    } catch (error) {
      if (isPendingPaymentOrderError(error)) {
        if (!error.paymentCanceled) {
          showToast(error.message);
        }
        return;
      }

      if (isWechatPayCanceled(error)) {
        return;
      }

      showToast(
        error instanceof Error ? error.message : "支付失败，请稍后重试",
      );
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
      const cancelledOrder = await cancelOrder(nextOrderId);

      if (!cancelledOrder || Array.isArray(cancelledOrder) || cancelledOrder.status !== "cancelled") {
        throw new Error("取消订单失败，请稍后重试");
      }

      pendingSheetActionRef.current = () => {
        router.replace({
          pathname: "/mine-orders",
          params: { tab: "all" },
        });
      };
      setCancelVisible(false);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "取消订单失败，请稍后重试",
      );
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
      showToast(
        error instanceof Error ? error.message : "退款申请失败，请稍后重试",
      );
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
      // pendingSheetActionRef.current = () => {
      //   router.replace({
      //     pathname: "/order-review",
      //     params: {
      //       orderId: nextOrderId,
      //     },
      //   });
      // };
      setConfirmReceiveVisible(false);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "确认收货失败，请稍后重试",
      );
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleOpenAddressEdit = () => {
    if (!order) {
      return;
    }

    if (canUpdateOrderAddress(order)) {
      router.push({
        pathname: "/mine-addresses",
        params: {
          mode: "order-edit",
          orderId: order.orderId,
          selectedAddressId: order.address?.id,
        },
      });
      return;
    }

    if (canOpenOrderAddressEditor(order)) {
      setAddressLimitVisible(true);
    }
  };

  const handleCopyOrderNo = async () => {
    if (!order?.orderNo) {
      showToast("暂无可复制的订单编号");
      return;
    }

    try {
      await Clipboard.setStringAsync(order.orderNo);
      showToast("复制成功!");
    } catch {
      showToast("复制失败，请稍后重试");
    }
  };

  const handleViewLogistics = () => {
    if (!order) {
      return;
    }

    router.push({
      pathname: "/order-logistics-detail",
      params: { orderId: order.orderId },
    });
  };

  const handleRebuy = () => {
    if (!order) {
      return;
    }

    router.push({
      pathname: "/order-confirm",
      params: { orderId: order.orderId },
    });
  };

  if (!order) {
    return (
      <MinePageShell
        title="订单详情"
        onBack={safeBack}
        bodyPaddingHorizontal={14}
      >
        <OrderSectionCard
          style={{
            paddingTop: scaleSize(28),
            paddingBottom: scaleSize(28),
            alignItems: "center",
          }}
        >
          {detailLoading ? (
            <ActivityIndicator color="#222222" />
          ) : (
            <Text
              style={{
                color: "#999999",
                fontSize: scaleSize(14),
              }}
            >
              当前订单不存在
            </Text>
          )}
        </OrderSectionCard>
      </MinePageShell>
    );
  }

  const isPendingPayment = displayStatus === "pending-payment";

  return (
    <>
      <MinePageShell
        title={displayStatus === "closed" ? "交易关闭" : getDetailTitle(order)}
        onBack={safeBack}
        backgroundColor={
          displayStatus === "completed"
            ? "#F2F2F2"
            : isPendingPayment
              ? "#F7F7F7"
              : undefined
        }
        bodyPaddingHorizontal={isPendingPayment ? 20 : 14}
        bodyPaddingTop={isPendingPayment ? 14 : undefined}
        leftSlotWidth={isPendingPayment ? 28 : undefined}
        rightSlotWidth={isPendingPayment ? 176 : 36}
        footerPaddingTop={
          displayStatus === "pending-receive" ? 6 : isPendingPayment ? 10 : 12
        }
        footerBottomMinimum={displayStatus === "pending-receive" ? 8 : 16}
        footerBackgroundColor={hasFooterActions ? "#FFFFFF" : undefined}
        right={
          displayStatus === "pending-payment" ? (
            <View
              style={{
                width: scaleSize(176),
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "flex-end",
              }}
            >
              <Text
                style={{
                  width: scaleSize(14),
                  color: "#222222",
                  fontSize: scaleSize(14),
                  includeFontPadding: false,
                }}
              >
                剩
              </Text>
              <View
                style={{
                  width: scaleSize(70),
                  marginLeft: scaleSize(2),
                  alignItems: "center",
                }}
              >
                <Text
                  style={{
                    width: "100%",
                    color: "#FF6E78",
                    fontSize: scaleSize(14),
                    fontWeight: "400",
                    textAlign: "center",
                    fontVariant: ["tabular-nums"],
                    includeFontPadding: false,
                  }}
                >
                  {paymentCountdown ?? "--:--:--"}
                </Text>
              </View>
              <Text
                style={{
                  marginLeft: scaleSize(4),
                  color: "#222222",
                  fontSize: scaleSize(14),
                  includeFontPadding: false,
                }}
              >
                支付关闭
              </Text>
            </View>
          ) : null
        }
        footer={
          displayStatus === "pending-payment" ? (
            <DoubleFooter
              leftLabel="取消订单"
              rightCountdown={paymentCountdown}
              onLeft={() => setCancelVisible(true)}
              onRight={() => void handlePay()}
              disabled={paySubmitting}
            />
          ) : displayStatus === "pending-shipment" ? (
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: scaleSize(12) }}>
              <OrderActionButton label="再买一单" onPress={handleRebuy} width={88} />
              {canRefundPendingShipment ? (
                <RefundFooter
                  countdown={refundCountdown}
                  onPress={() => setRefundVisible(true)}
                />
              ) : null}
            </View>
          ) : displayStatus === "pending-receive" ? (
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: scaleSize(12) }}>
              <OrderActionButton label="再买一单" onPress={handleRebuy} width={88} />
              <PendingReceiveFooter onPress={() => setConfirmReceiveVisible(true)} />
            </View>
          ) : displayStatus === "completed" ? (
            <TripleFooter
              labels={[
                { text: "删除订单", onPress: () => setDeleteVisible(true) },
                {
                  text: "再买一单",
                  onPress: () =>
                    router.push({
                      pathname: "/order-confirm",
                      params: { orderId: order.orderId },
                    }),
                },
                { text: "查看物流", onPress: handleViewLogistics },
              ]}
            />
          ) : null
        }
      >
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            gap: scaleSize(isPendingPayment ? 12 : 14),
            paddingBottom: scaleSize(16),
          }}
        >
          {isPendingPayment ? (
            <OrderSectionCard
              elevated={false}
              style={{
                paddingTop: 0,
                paddingBottom: 0,
              }}
            >
              <OrderAddressSummary
                address={order.address}
                onAction={
                  canOpenOrderAddressEditor(order)
                    ? handleOpenAddressEdit
                    : undefined
                }
                showChevron
              />
            </OrderSectionCard>
          ) : displayStatus === "pending-shipment" ? (
            <OrderSectionCard
              style={{
                paddingTop: scaleSize(18),
                paddingBottom: scaleSize(18),
              }}
            >
              <OrderDetailTimeline
                title={PENDING_SHIPMENT_TIMELINE_TITLE}
                address={order.address}
                onAction={
                  canOpenOrderAddressEditor(order)
                    ? handleOpenAddressEdit
                    : undefined
                }
              />
            </OrderSectionCard>
          ) : displayStatus === "pending-receive" ? (
            <OrderSectionCard
              style={{
                paddingTop: scaleSize(18),
                paddingBottom: scaleSize(18),
              }}
            >
              <OrderDetailTimeline
                title={renderPendingReceiveLogisticsTitle(order)}
                delivered
                showMore
                onPressMore={handleViewLogistics}
                address={order.address}
                onAction={
                  canOpenOrderAddressEditor(order)
                    ? handleOpenAddressEdit
                    : undefined
                }
              />
            </OrderSectionCard>
          ) : null}

          <OrderSectionCard
            elevated={isPendingPayment ? false : undefined}
            style={{
              paddingTop: scaleSize(isPendingPayment ? 32 : 16),
              paddingBottom: scaleSize(16),
            }}
          >
            <OrderProductHeader
              order={order}
              compact
              // bottomActions={
              //   displayStatus === "pending-receive" ||
              //   displayStatus === "completed" ||
              //   displayStatus === "pending-shipment" ? (
              //     <OrderActionButton
              //       label="再买一单"
              //       size="large"
              //       onPress={() =>
              //         router.push({
              //           pathname: "/order-confirm",
              //           params: { orderId: order.orderId },
              //         })
              //       }
              //     />
              //   ) : null
              // }
            />

            <View
              style={{
                marginTop: scaleSize(isPendingPayment ? 30 : 16),
                borderTopWidth: 1,
                borderTopColor: "#F0F0F0",
                paddingTop: scaleSize(10),
              }}
            >
              {displayStatus === "pending-payment" ? (
                <>
                  <OrderInfoRow
                    label="商品总价"
                    value={`¥ ${formatPrice(order.goodsAmount)}`}
                  />
                  <OrderInfoRow label="订单运费" value="免配送费" />
                  <OrderInfoRow
                    label="优惠金额"
                    value={`¥${formatPrice(order.couponDiscount, 0)}`}
                  />
                  <OrderInfoRow
                    label="需付款"
                    value={`¥${formatPrice(order.payableAmount)}`}
                    valueColor="#222222"
                  />
                  <View
                    style={{
                      marginTop: scaleSize(10),
                      marginBottom: scaleSize(10),
                      borderTopWidth: 1,
                      borderTopColor: "#F0F0F0",
                    }}
                  />
                  <OrderInfoRow
                    label="发货时间"
                    value="按制作工艺进度预计3天内发货"
                  />
                  <OrderInfoRow
                    label="订单编号"
                    rightSlot={
                      <OrderNoCopyText
                        orderNo={order.orderNo}
                        onPress={() => void handleCopyOrderNo()}
                      />
                    }
                  />
                  <OrderInfoRow
                    label="下单时间"
                    value={formatDisplayTime(order.createdAt)}
                  />
                </>
              ) : (
                <>
                  <OrderInfoRow
                    label="实付款"
                    value={`¥${formatPrice(order.payableAmount)}`}
                    valueColor="#222222"
                  />
                  {expanded ? (
                    <OrderInfoRow label="订单运费" value="¥0" />
                  ) : null}
                  {expanded ? (
                    <OrderInfoRow
                      label="优惠金额"
                      value={`¥${formatPrice(order.couponDiscount, 0)}`}
                    />
                  ) : null}
                  {expanded ? (
                    <OrderInfoRow
                      label="商品总价"
                      value={`¥${formatPrice(order.goodsAmount)}`}
                    />
                  ) : null}
                  {expanded ? (
                    <View
                      style={{
                        marginTop: scaleSize(6),
                        marginBottom: scaleSize(6),
                        borderTopWidth: 1,
                        borderTopColor: "#F0F0F0",
                      }}
                    />
                  ) : null}
                  <OrderInfoRow
                    label="订单编号"
                    rightSlot={
                      <OrderNoCopyText
                        orderNo={order.orderNo}
                        onPress={() => void handleCopyOrderNo()}
                      />
                    }
                  />
                  {expanded ? (
                    <OrderInfoRow
                      label="下单时间"
                      value={formatDisplayTime(order.createdAt)}
                    />
                  ) : null}
                  {expanded && order.paidAt ? (
                    <OrderInfoRow
                      label="付款时间"
                      value={formatDisplayTime(order.paidAt)}
                    />
                  ) : null}
                  {expanded && order.courier ? (
                    <OrderInfoRow label="快递公司" value={order.courier} />
                  ) : null}
                  {expanded && order.trackingNumber ? (
                    <OrderInfoRow
                      label="快递单号"
                      value={order.trackingNumber}
                    />
                  ) : null}
                  {expanded && order.shippedAt ? (
                    <OrderInfoRow
                      label="发货时间"
                      value={formatDisplayTime(order.shippedAt)}
                    />
                  ) : null}
                  {expanded && order.completedAt ? (
                    <OrderInfoRow
                      label="成交时间"
                      value={formatDisplayTime(order.completedAt)}
                    />
                  ) : null}
                  {expanded ? (
                    <OrderInfoRow label="支付方式" value="微信支付" />
                  ) : null}
                  <View
                    style={{
                      minHeight: scaleSize(32),
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                  >
                    {expanded ? null : (
                      <Text
                        style={{
                          color: "#B6B6B6",
                          fontSize: scaleSize(13),
                        }}
                      >
                        更多信息
                      </Text>
                    )}
                    <View style={{ flex: 1 }} />
                    <OrderMoreInfoToggle
                      expanded={expanded}
                      onPress={() => setExpanded((current) => !current)}
                    />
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
        reasons={[
          "暂时不需要这个商品",
          "收货地址选择/填写有误",
          "商品规格/款式/数量错选",
        ]}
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
        reasons={[
          "无法使用/少用/错用优惠券",
          "没有运费险/七天无理由退货等保障",
          "其他",
        ]}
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
        message="资金将于 1–3 个工作日原路退回原支付渠道"
        actionLabel="我知道了"
        actionVariant="outline"
        onClose={closeRefundSuccessSheet}
        onAfterClose={runPendingSheetAction}
        onAction={closeRefundSuccessSheet}
      />

      <ConfirmDialogModal
        visible={addressLimitVisible}
        title="无法修改地址"
        message="该订单收货地址仅可修改一次，当前已达到修改上限。"
        cancelLabel={undefined}
        confirmLabel="我知道了"
        onCancel={() => setAddressLimitVisible(false)}
        onConfirm={() => setAddressLimitVisible(false)}
      />

      <SingleActionSheet
        visible={confirmReceiveVisible}
        title="包裹尚未签收，请谨慎收货"
        message="物流轨迹显示快递尚未签收，确定要收货吗"
        actionLabel="确认收货"
        submitting={sheetSubmitting}
        onClose={closeConfirmReceiveSheet}
        onAfterClose={runPendingSheetAction}
        onAction={() => void handleConfirmReceive()}
      />

      <DeleteOrderSheet
        visible={deleteVisible}
        title="确认删除订单？"
        message="删除后将无法恢复，确定要删除该订单吗？"
        submitting={sheetSubmitting}
        onClose={closeDeleteSheet}
        onAfterClose={runPendingSheetAction}
        onConfirm={() => void handleDeleteOrder()}
      />
    </>
  );
}

function formatDisplayTime(value?: string) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  const pad = (item: number) => String(item).padStart(2, "0");

  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  ].join(" ");
}

function RefundFooter({
  countdown,
  onPress,
}: {
  countdown?: string | null;
  onPress: () => void;
}) {
  return (
    <View style={{ alignItems: "flex-end" }}>
      <OrderCountdownActionButton
        label="申请退款"
        countdown={countdown}
        onPress={onPress}
      />
    </View>
  );
}

function PendingReceiveFooter({ onPress }: { onPress: () => void }) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={onPress}
      style={{
        alignSelf: "flex-end",
        minWidth: scaleSize(109),
        height: scaleSize(36),
        borderRadius: scaleSize(18),
        backgroundColor: "#222222",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: scaleSize(18),
      }}
    >
      <Text
        style={{
          color: "#FFFFFF",
          fontSize: scaleSize(14),
          fontWeight: "400",
        }}
      >
        确认收货
      </Text>
    </Pressable>
  );
}

function DoubleFooter({
  leftLabel,
  rightCountdown,
  onLeft,
  onRight,
  disabled = false,
}: {
  leftLabel: string;
  rightCountdown?: string | null;
  onLeft: () => void;
  onRight: () => void;
  disabled?: boolean;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "flex-end",
        gap: scaleSize(12),
      }}
    >
      <View style={{ width: scaleSize(88) }}>
        <Pressable
          disabled={disabled}
          onPress={onLeft}
          style={{
            height: scaleSize(36),
            borderRadius: scaleSize(18),
            borderWidth: 1,
            borderColor: "#D8D8D8",
            backgroundColor: "#FFFFFF",
            alignItems: "center",
            justifyContent: "center",
            opacity: disabled ? 0.55 : 1,
          }}
        >
          <Text
            style={{
              color: "#4A4A4A",
              fontSize: scaleSize(14),
            }}
          >
            {leftLabel}
          </Text>
        </Pressable>
      </View>
      <OrderPaymentCountdownButton
        countdown={rightCountdown}
        onPress={onRight}
        disabled={disabled}
      />
    </View>
  );
}

function TripleFooter({
  labels,
}: {
  labels: ({
    text: string;
    onPress: () => void;
    variant?: "outline" | "ghost-red";
  } | null)[];
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        flexDirection: "row",
        gap: scaleSize(12),
        justifyContent: "flex-end",
      }}
    >
      {labels
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map((item) => (
          <View key={item.text}>
            <Pressable
              onPress={item.onPress}
              style={{
                width: scaleSize(88),
                height: scaleSize(36),
                borderRadius: scaleSize(18),
                borderWidth: 1,
                borderColor:
                  item.variant === "ghost-red" ? "#FF6E78" : "#D8D8D8",
                backgroundColor: "#FFFFFF",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  color: item.variant === "ghost-red" ? "#FF6E78" : "#4A4A4A",
                  fontSize: scaleSize(14),
                  fontWeight: "400",
                }}
              >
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
      closeDisabled={submitting}
      bodyTopSpacing={scaleSize(38)}
      overlayColor="#8E8E8E"
      overlayOpacity={0.42}
      contentStyle={{
        backgroundColor: "#F7F7F7",
        paddingTop: scaleSize(22),
        paddingHorizontal: scaleSize(20),
      }}
      sheetStyle={{ backgroundColor: "#F7F7F7" }}
    >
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
        cancelLabel="我在想想"
        confirmLabel={confirmLabel}
        disabled={submitting}
        confirmLoading={submitting}
        confirmLoadingLabel="处理中..."
        marginTop={scaleSize(60)}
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
  actionVariant = "filled",
  submitting = false,
  onClose,
  onAfterClose,
  onAction,
}: {
  visible: boolean;
  title: string;
  message: string;
  actionLabel: string;
  actionVariant?: "filled" | "outline";
  submitting?: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  onAction: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const success = title.includes("成功");
  const messageInset = success ? scaleSize(20) : 0;
  const bodyTopSpacing = success ? scaleSize(28) : scaleSize(16);
  const actionTopSpacing = success ? scaleSize(44) : scaleSize(60);

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      title={title}
      closeDisabled={submitting}
      bodyTopSpacing={bodyTopSpacing}
      closeIconPlacement="topRight"
      titleAlign="center"
      titleHorizontalInset={20}
      contentStyle={{
        paddingTop: scaleSize(40),
        paddingHorizontal: scaleSize(20),
      }}
    >
      <Text
        style={{
          marginHorizontal: messageInset,
          textAlign: "center",
          color: "#222222",
          fontSize: scaleSize(16),
          fontWeight: "400",
          includeFontPadding: false,
        }}
      >
        {message}
      </Text>

      <OrderSheetButton
        label={actionLabel}
        disabled={submitting}
        loading={submitting}
        loadingLabel="处理中..."
        onPress={onAction}
        variant={actionVariant}
        style={{ marginTop: actionTopSpacing }}
        textStyle={{ fontSize: scaleSize(16), fontWeight: "500" }}
      />
    </OrderSheetContainer>
  );
}
