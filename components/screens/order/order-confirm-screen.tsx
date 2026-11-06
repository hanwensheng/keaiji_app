import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, usePreventRemove } from "@react-navigation/native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";

import { getAccessToken } from "@/api";
import { MinePageShell, MinePrimaryButton } from "@/components/mine";
import { ConfirmDialogModal } from "@/components/ui/confirm-dialog-modal";
import {
  OrderAddressSummary,
  OrderPaymentRow,
  OrderProductPreview,
  OrderSectionCard,
} from "@/components/order";
import type { AccountProfile } from "@/features/account";
import {
  useAccountProfile,
  useSelectedOrderAddressId,
} from "@/features/account";
import {
  hasOrderPriceChanged,
  resolveLatestOrderProductPrices,
} from "@/features/order/pricing";
import { loadDiyDraft } from "@/features/diy/draft";
import { getDiyOrderPreviewUri } from "@/features/order/draft-preview";
import { isDiyExportFileAvailable } from "@/features/diy/export/files";
import type { OrderProductSnapshot } from "@/features/order";
import {
  getPaymentConfirmedMessage,
  isPaymentConfirmedOrderStatus,
  isPendingPaymentOrderError,
  useOrders,
} from "@/features/order";
import { useDesignScale } from "@/hooks/use-design-scale";
import { useTransientToast } from "@/hooks/use-transient-toast";
import { toSafeRemoteNumber } from "@/utils/remote-data";
import { pickFirstParam } from "@/utils/route-params";

function getDefaultAddress(profile: AccountProfile | null) {
  return (
    profile?.addresses.find((address) => address.isDefault) ??
    profile?.addresses[0]
  );
}

function getProductSourceFromDraft(
  draft: Awaited<ReturnType<typeof loadDiyDraft>>,
): OrderProductSnapshot | null {
  if (!draft) {
    return null;
  }

  const effectPrice = toSafeRemoteNumber(draft.product.effectPrice);
  const materialBasePrice = toSafeRemoteNumber(draft.product.materialCasePrice);
  const materialRingPrice = toSafeRemoteNumber(draft.product.materialRingPrice);
  const materialPrice =
    draft.product.materialPrice !== undefined
      ? toSafeRemoteNumber(draft.product.materialPrice)
      : draft.product.materialVariantKey === "mag-safe"
        ? Number((materialBasePrice + materialRingPrice).toFixed(2))
        : materialBasePrice;
  const totalPrice = Number((effectPrice + materialPrice).toFixed(2));

  return {
    draftId: draft.draftId,
    brandId: draft.product.brandId,
    brandName: draft.product.brandName,
    modelId: draft.product.modelId,
    previewUri: getDiyOrderPreviewUri(draft, isDiyExportFileAvailable),
    caseBackImageUri:
      draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri,
    caseMaterialImageUri: draft.product.caseMaterialImageUri,
    caseMaskImageUri: draft.product.caseMaskImageUri,
    caseModelGlbUri: draft.product.caseModelGlbUri,
    // showModel stores the catalog's bare GLB. The design detail reapplies
    // printImg1/printImg2 dynamically, matching the DIY preview renderer.
    showModelUri: draft.product.caseModelGlbUri,
    backgroundTextureUri:
      draft.product.craftMode === "dual"
        ? (draft.exports.printImg1RemoteUri ??
          draft.summary.printImg1RemoteUri ??
          draft.exports.printImg1Uri ??
          draft.summary.printImg1Uri)
        : undefined,
    backgroundLayerOpacity: 1,
    foregroundTextureUri:
      draft.product.craftMode === "dual"
        ? (draft.exports.printImg2RemoteUri ??
          draft.summary.printImg2RemoteUri ??
          draft.exports.printImg2Uri ??
          draft.summary.printImg2Uri)
        : (draft.exports.printImg1RemoteUri ??
          draft.summary.printImg1RemoteUri ??
          draft.exports.printImg1Uri ??
          draft.summary.printImg1Uri),
    // 定位图随商品快照保留，供管理端按机型和磁环规格完成工厂图合成。
    caseKnifeImageUri: draft.product.caseKnifeImageUri,
    caseKnifeRingImageUri: draft.product.caseKnifeRingImageUri,
    modelName: draft.product.modelName,
    effectId: draft.product.effectId,
    effectLabel: draft.product.effectLabel,
    effectPrice,
    materialLabel: draft.product.materialLabel,
    materialId: draft.product.materialId,
    isRing:
      draft.product.materialVariantKey === undefined
        ? undefined
        : draft.product.materialVariantKey === "mag-safe"
          ? 1
          : 0,
    materialBasePrice,
    materialRingPrice,
    materialPrice,
    unitSalePrice: totalPrice,
    unitOriginalPrice: totalPrice,
  };
}

function formatPrice(amount: number) {
  return amount.toFixed(2);
}

export function OrderConfirmScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    orderId?: string | string[];
  }>();
  const { scaleSize } = useDesignScale();
  const { profile } = useAccountProfile({ addressesOnly: true });
  const draftId = pickFirstParam(params.draftId);
  const orderId = pickFirstParam(params.orderId);
  // 下单页只需要这一条订单；草稿入口不需要订单，传 null 避免加载订单列表。
  const { orders, createOrder } = useOrders({ orderDetailId: orderId ?? null });
  const { showToast } = useTransientToast();
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [failedPreviewUri, setFailedPreviewUri] = useState<string>();
  const [product, setProduct] = useState<OrderProductSnapshot | null>(null);
  const [isSyncingLatestPrice, setIsSyncingLatestPrice] = useState(false);
  const [priceChangeProduct, setPriceChangeProduct] =
    useState<OrderProductSnapshot | null>(null);
  const priceChangeResolverRef = useRef<((accepted: boolean) => void) | null>(
    null,
  );
  const acceptedProductRef = useRef<OrderProductSnapshot | null>(null);
  const loadedSourceRef = useRef("");
  const orderProduct = draftId
    ? undefined
    : orders.find((item) => item.orderId === orderId)?.product;
  const [paySubmitting, setPaySubmitting] = useState(false);
  const paySubmittingRef = useRef(false);
  const addressSelectionKey = `order-confirm:${orderId ?? draftId ?? "new"}`;
  const selectedAddressId = useSelectedOrderAddressId(addressSelectionKey);
  const activeAddress =
    profile?.addresses.find((address) => address.id === selectedAddressId) ??
    getDefaultAddress(profile ?? null);
  const hasAddress = Boolean(activeAddress);

  const confirmPriceChange = useCallback(
    (
      previous: OrderProductSnapshot | undefined,
      latest?: OrderProductSnapshot,
    ) => {
      const nextProduct = latest ?? previous;
      if (!nextProduct) {
        return Promise.resolve(false);
      }
      return new Promise<boolean>((resolve) => {
        priceChangeResolverRef.current = resolve;
        setPriceChangeProduct(nextProduct);
      });
    },
    [],
  );

  useEffect(() => {
    return () => {
      priceChangeResolverRef.current?.(false);
      priceChangeResolverRef.current = null;
    };
  }, []);

  const handlePriceChangeCancel = useCallback(() => {
    priceChangeResolverRef.current?.(false);
    priceChangeResolverRef.current = null;
    setPriceChangeProduct(null);
    router.back();
  }, [router]);

  const handlePriceChangeConfirm = useCallback(() => {
    priceChangeResolverRef.current?.(true);
    priceChangeResolverRef.current = null;
    setPriceChangeProduct(null);
  }, []);

  // 支付确认页不负责工厂图合成；立即支付只提交编辑器导出的设计图，
  // 定位图合成由管理端完成。
  // 同步最新价格期间禁付,避免用户按订单旧价快照发起支付。
  const needsPreviewRecovery = Boolean(
    draftId &&
    draftHydrated &&
    (!product?.previewUri || failedPreviewUri === product.previewUri),
  );
  const isPayDisabled =
    paySubmitting ||
    !product ||
    !hasAddress ||
    isSyncingLatestPrice ||
    Boolean(draftId && (!draftHydrated || needsPreviewRecovery));
  const quantity = 1;

  useFocusEffect(
    useCallback(() => {
      if (getAccessToken()) {
        return;
      }

      const fallbackReturnTo = draftId
        ? `/order-confirm?draftId=${encodeURIComponent(draftId)}`
        : orderId
          ? "/order-confirm?orderId=" + encodeURIComponent(orderId)
          : "/home";
      router.replace({
        pathname: "/mine-login",
        params: {
          returnTo: fallbackReturnTo,
        },
      });
    }, [draftId, orderId, router]),
  );

  useFocusEffect(
    useCallback(() => {
      // 微信返回或仓储广播不重置正在支付的商品和预览。
      if (!getAccessToken() || paySubmittingRef.current) return;
      let disposed = false;
      const sourceKey = draftId
        ? "draft:" + draftId
        : "order:" + (orderId ?? "");
      if (loadedSourceRef.current !== sourceKey) {
        loadedSourceRef.current = sourceKey;
        acceptedProductRef.current = null;
        setProduct(null);
        setDraftHydrated(false);
        setFailedPreviewUri(undefined);
      }
      setIsSyncingLatestPrice(true);
      void (async () => {
        try {
          const base = draftId
            ? getProductSourceFromDraft(await loadDiyDraft(draftId))
            : orderProduct;
          if (disposed) return;
          if (draftId) setDraftHydrated(true);
          if (!base) {
            setProduct(null);
            return;
          }
          setProduct(base);
          let latest = await resolveLatestOrderProductPrices(base);
          if (disposed) return;
          setProduct(latest);
          let previous = acceptedProductRef.current ?? base;
          while (hasOrderPriceChanged(previous, latest)) {
            if (!(await confirmPriceChange(undefined, latest)) || disposed) {
              if (!disposed) acceptedProductRef.current = previous;
              return;
            }
            previous = latest;
            acceptedProductRef.current = latest;
            latest = await resolveLatestOrderProductPrices(latest);
            if (disposed) return;
            setProduct(latest);
          }
          acceptedProductRef.current = latest;
        } catch (error) {
          if (!disposed)
            showToast(
              error instanceof Error
                ? error.message
                : "价格核对失败，请点击支付重试",
            );
        } finally {
          if (!disposed) {
            if (draftId) setDraftHydrated(true);
            setIsSyncingLatestPrice(false);
          }
        }
      })();
      return () => {
        disposed = true;
      };
    }, [confirmPriceChange, draftId, orderId, orderProduct, showToast]),
  );

  const goodsAmount = Number(
    ((product?.unitSalePrice ?? 0) * quantity).toFixed(2),
  );
  const couponDiscount = 0;
  const payableAmount = Number((goodsAmount - couponDiscount).toFixed(2));

  usePreventRemove(paySubmitting, () => undefined);

  const handlePayNow = async () => {
    if (paySubmittingRef.current || isSyncingLatestPrice) {
      return;
    }

    if (needsPreviewRecovery) {
      showToast("设计图未就绪，请重新生成后再支付");
      return;
    }

    if (!product || (draftId && !draftHydrated)) {
      showToast("当前商品信息加载中");
      return;
    }

    if (!activeAddress) {
      return;
    }

    try {
      paySubmittingRef.current = true;
      setPaySubmitting(true);
      let latestProduct = await resolveLatestOrderProductPrices(product);
      setProduct(latestProduct);
      let previous = acceptedProductRef.current ?? product;
      while (hasOrderPriceChanged(previous, latestProduct)) {
        if (!(await confirmPriceChange(previous, latestProduct))) return;
        // 用户读弹窗期间仍可能调价；确认后重查，不能支付弹窗打开时的旧报价。
        previous = latestProduct;
        acceptedProductRef.current = latestProduct;
        latestProduct = await resolveLatestOrderProductPrices(latestProduct);
        setProduct(latestProduct);
      }
      acceptedProductRef.current = latestProduct;
      const nextOrder = await createOrder({
        // draftId 入口 = 下单当前草稿:绑定活草稿；订单收口上传编辑器导出的设计图，
        // 定位图合成由管理端完成。
        // orderId 入口(再买一单) = 复购历史订单同款:不绑定活草稿,按既定约定
        // 从订单商品快照复用商品 ID 与远端印刷图,不受活草稿后续编辑影响。
        sourceDraftId: draftId ? product.draftId : undefined,
        quantity,
        product: latestProduct,
        address: activeAddress,
        coupon: undefined,
      });

      if (!nextOrder || Array.isArray(nextOrder)) {
        showToast("下单失败，请稍后重试");
        return;
      }

      if (isPaymentConfirmedOrderStatus(nextOrder.status)) {
        if (
          nextOrder.status === "refunding" ||
          nextOrder.status === "refunded"
        ) {
          showToast(getPaymentConfirmedMessage(nextOrder.status));
          router.replace({
            pathname: "/order-detail",
            params: { orderId: nextOrder.orderId },
          });
          return;
        }

        showToast("下单成功");
        router.replace({
          pathname: "/order-success",
          params: {
            orderId: nextOrder.orderId,
          },
        });
        return;
      }

      showToast("支付结果确认中，请稍后在订单中查看支付状态");
      router.replace({
        pathname: "/order-detail",
        params: {
          orderId: nextOrder.orderId,
        },
      });
    } catch (error) {
      if (isPendingPaymentOrderError(error)) {
        showToast(error.message);
        router.replace({
          pathname: "/order-detail",
          params: {
            orderId: error.orderId,
          },
        });
        return;
      }

      showToast(
        error instanceof Error ? error.message : "支付失败，请稍后重试",
      );
    } finally {
      paySubmittingRef.current = false;
      setPaySubmitting(false);
    }
  };

  const handleBack = () => {
    if (paySubmittingRef.current) {
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }

    if (draftId) {
      router.replace("/home");
      return;
    }

    router.replace("/mine-orders");
  };

  return (
    <>
      <MinePageShell
        title="订单确认"
        onBack={handleBack}
        bodyPaddingHorizontal={0}
        footer={
          <View style={{marginHorizontal: scaleSize(16)}}>
            <MinePrimaryButton
              label={
                paySubmitting
                  ? "支付中..."
                  : isSyncingLatestPrice
                    ? "正在同步最新价格..."
                    : `立即支付 ¥${formatPrice(payableAmount)}`
              }
              onPress={() => void handlePayNow()}
              disabled={isPayDisabled}
            />
          </View>
        }
      >
        <View
          style={{
            justifyContent: "center",
            alignItems: "center",
            backgroundColor: "#FFEDE9",
            height: scaleSize(26),
            width: "100%",
          }}
        >
          <Text
            style={{
              color: "#FF2A00",
              fontSize: scaleSize(12),
              lineHeight: scaleSize(18),
            }}
          >
            定制商品无质量问题不支持退换，付款后30分钟内可退款。
          </Text>
        </View>
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingBottom: scaleSize(16),
            gap: scaleSize(14),
            paddingHorizontal: scaleSize(14),
            marginTop: scaleSize(14),
          }}
        >
          <OrderSectionCard
            style={{
              paddingTop: scaleSize(6),
              paddingBottom: scaleSize(6),
            }}
          >
            <OrderAddressSummary
              address={
                activeAddress
                  ? {
                      ...activeAddress,
                      phone: activeAddress.phone,
                    }
                  : undefined
              }
              emptyLabel="添加收货地址"
              onAction={() =>
                router.push({
                  pathname: "/mine-addresses",
                  params: {
                    mode: "select",
                    selectionKey: addressSelectionKey,
                    selectedAddressId: activeAddress?.id,
                  },
                })
              }
              onPress={() =>
                router.push({
                  pathname: "/mine-addresses",
                  params: {
                    mode: "select",
                    selectionKey: addressSelectionKey,
                    selectedAddressId: activeAddress?.id,
                  },
                })
              }
            />
          </OrderSectionCard>

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(18),
              paddingBottom: scaleSize(18),
              opacity: hasAddress ? 1 : 0.42,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
              <View pointerEvents={needsPreviewRecovery ? "auto" : "none"}>
                {draftId && (!draftHydrated || needsPreviewRecovery) ? (
                  <Pressable
                    disabled={!draftHydrated || paySubmitting}
                    accessibilityRole="button"
                    accessibilityLabel={
                      draftHydrated ? "重新生成设计图" : "正在加载设计图"
                    }
                    onPress={() =>
                      router.replace({
                        pathname: "/diy-editor",
                        params: { draftId, submitOnReady: "1" },
                      })
                    }
                    style={{
                      width: scaleSize(60),
                      minHeight: scaleSize(60),
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: "#777777",
                        fontSize: scaleSize(11),
                        textAlign: "center",
                      }}
                    >
                      {draftHydrated
                        ? "设计图未就绪\n点击重新生成"
                        : "正在加载设计图"}
                    </Text>
                  </Pressable>
                ) : (
                  <OrderProductPreview
                    previewUri={product?.previewUri}
                    compact
                    onError={
                      draftId
                        ? () => setFailedPreviewUri(product?.previewUri)
                        : undefined
                    }
                  />
                )}
              </View>

              <View
                style={{
                  flex: 1,
                  marginLeft: scaleSize(10),
                  paddingTop: scaleSize(6),
                }}
              >
                <Text
                  style={{
                    color: "#4B4B4B",
                    fontSize: scaleSize(13),
                    fontWeight: "500",
                  }}
                >
                  {product?.modelName ?? "Iphone 17 promax"}
                </Text>

                <Text
                  style={{
                    marginTop: scaleSize(8),
                    color: "#5A5A5A",
                    fontSize: scaleSize(12),
                  }}
                >
                  呈现效果：
                  {product?.effectLabel ?? "未选择工艺"}
                </Text>
                <Text
                  style={{
                    marginTop: scaleSize(4),
                    color: "#5A5A5A",
                    fontSize: scaleSize(12),
                  }}
                >
                  规格：
                  {product?.materialLabel ?? "未选择材质"}
                </Text>

                <View
                  style={{
                    marginTop: scaleSize(12),
                    flexDirection: "row",
                    alignItems: "center",
                  }}
                >
                  <Text
                    style={{
                      color: "#222222",
                      fontSize: scaleSize(16),
                      fontWeight: "700",
                    }}
                  >
                    ¥{formatPrice(product?.unitSalePrice ?? 0)}
                  </Text>
                  <Text
                    style={{
                      marginLeft: scaleSize(8),
                      color: "#C4C4C4",
                      fontSize: scaleSize(12),
                      textDecorationLine: "line-through",
                    }}
                  >
                    ¥
                    {formatPrice(
                      product?.unitOriginalPrice ?? product?.unitSalePrice ?? 0,
                    )}
                  </Text>
                </View>
              </View>
            </View>
          </OrderSectionCard>

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(12),
              paddingBottom: scaleSize(12),
              opacity: hasAddress ? 1 : 0.42,
            }}
          >
            <SummaryRow
              label="商品金额"
              value={`¥ ${formatPrice(goodsAmount)}`}
            />
            <SummaryRow label="运费" value="免配送费" />
            <View
              style={{
                minHeight: scaleSize(40),
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  color: "#C1C1C1",
                  fontSize: scaleSize(13),
                }}
              >
                优惠券
              </Text>
              <View style={{ flex: 1 }} />
              <Text
                style={{
                  color: "#8A8A8A",
                  fontSize: scaleSize(13),
                }}
              >
                暂无优惠券
              </Text>
            </View>
            <View
              style={{
                marginTop: scaleSize(8),
                borderTopWidth: 1,
                borderTopColor: "#F0F0F0",
                paddingTop: scaleSize(12),
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  color: "#999999",
                  fontSize: scaleSize(13),
                }}
              >
                合计：
              </Text>
              <View style={{ flex: 1 }} />
              <Text
                style={{
                  color: "#222222",
                  fontSize: scaleSize(16),
                  fontWeight: "700",
                }}
              >
                ¥{formatPrice(payableAmount)}
              </Text>
            </View>
          </OrderSectionCard>

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(12),
              paddingBottom: scaleSize(12),
              opacity: hasAddress ? 1 : 0.42,
            }}
          >
            <OrderPaymentRow
              selected
              onPress={hasAddress ? () => undefined : undefined}
            />
          </OrderSectionCard>
        </ScrollView>
      </MinePageShell>
      <ConfirmDialogModal
        visible={priceChangeProduct !== null}
        title="价格变更"
        message={
          priceChangeProduct
            ? "商品价格更新：¥" + priceChangeProduct.unitSalePrice.toFixed(2)
            : undefined
        }
        cancelLabel="取消"
        confirmLabel="继续支付"
        loading={false}
        onCancel={handlePriceChangeCancel}
        onConfirm={handlePriceChangeConfirm}
      />
    </>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        minHeight: scaleSize(36),
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      <Text
        style={{
          color: "#C1C1C1",
          fontSize: scaleSize(13),
        }}
      >
        {label}
      </Text>
      <View style={{ flex: 1 }} />
      <Text
        style={{
          color: "#8A8A8A",
          fontSize: scaleSize(13),
        }}
      >
        {value}
      </Text>
    </View>
  );
}
