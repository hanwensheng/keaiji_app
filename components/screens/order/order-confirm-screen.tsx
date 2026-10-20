import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, usePreventRemove } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { getAccessToken } from '@/api';
import { MinePageShell, MinePrimaryButton } from '@/components/mine';
import {
  OrderAddressSummary,
  OrderPaymentRow,
  OrderProductPreview,
  OrderSectionCard,
} from '@/components/order';
import type { AccountProfile } from '@/features/account';
import { useAccountProfile, useSelectedOrderAddressId } from '@/features/account';
import { getCatalogEffectById, getCatalogMaterialById } from '@/features/catalog';
import { loadDiyDraft } from '@/features/diy/draft';
import { getDiyOrderPreviewUri } from '@/features/order/draft-preview';
import { isDiyExportFileAvailable } from '@/features/diy/export/files';
import type { OrderProductSnapshot } from '@/features/order';
import {
  getPaymentConfirmedMessage,
  isPaymentConfirmedOrderStatus,
  isPendingPaymentOrderError,
  useOrders,
} from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';
import { toSafeRemoteNumber } from '@/utils/remote-data';
import { pickFirstParam } from '@/utils/route-params';

function getDefaultAddress(profile: AccountProfile | null) {
  return profile?.addresses.find((address) => address.isDefault) ?? profile?.addresses[0];
}

function getProductSourceFromDraft(draft: Awaited<ReturnType<typeof loadDiyDraft>>): OrderProductSnapshot | null {
  if (!draft) {
    return null;
  }

  const effectPrice = toSafeRemoteNumber(draft.product.effectPrice);
  const materialBasePrice = toSafeRemoteNumber(draft.product.materialCasePrice);
  const materialRingPrice = toSafeRemoteNumber(draft.product.materialRingPrice);
  const materialPrice =
    draft.product.materialPrice !== undefined
      ? toSafeRemoteNumber(draft.product.materialPrice)
      : draft.product.materialVariantKey === 'mag-safe'
        ? Number((materialBasePrice + materialRingPrice).toFixed(2))
        : materialBasePrice;
  const totalPrice = Number((effectPrice + materialPrice).toFixed(2));

  return {
    draftId: draft.draftId,
    brandId: draft.product.brandId,
    brandName: draft.product.brandName,
    modelId: draft.product.modelId,
    previewUri: getDiyOrderPreviewUri(draft, isDiyExportFileAvailable),
    caseBackImageUri: draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri,
    caseMaterialImageUri: draft.product.caseMaterialImageUri,
    caseMaskImageUri: draft.product.caseMaskImageUri,
    caseModelGlbUri: draft.product.caseModelGlbUri,
    // showModel stores the catalog's bare GLB. The design detail reapplies
    // printImg1/printImg2 dynamically, matching the DIY preview renderer.
    showModelUri: draft.product.caseModelGlbUri,
    backgroundTextureUri:
      draft.product.craftMode === 'dual'
        ? draft.exports.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri ?? draft.exports.printImg1Uri ?? draft.summary.printImg1Uri
        : undefined,
    backgroundLayerOpacity: 1,
    foregroundTextureUri:
      draft.product.craftMode === 'dual'
        ? draft.exports.printImg2RemoteUri ?? draft.summary.printImg2RemoteUri ?? draft.exports.printImg2Uri ?? draft.summary.printImg2Uri
        : draft.exports.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri ?? draft.exports.printImg1Uri ?? draft.summary.printImg1Uri,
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
        : draft.product.materialVariantKey === 'mag-safe'
          ? 1
          : 0,
    materialBasePrice,
    materialRingPrice,
    materialPrice,
    unitSalePrice: totalPrice,
    unitOriginalPrice: totalPrice,
  };
}

/**
 * 「再买一单」(orderId 入口)的价格刷新：订单快照里存的是下单那一刻的旧价。
 * 复购需按快照携带的 effectId/materialId/isRing 反查目录最新配置价,
 * 重算 effectPrice + 材质价并重建 product,保证确认页展示与下单载荷都是最新价。
 * 目录 findById 全部失败(如效果/材质已下架)时保留订单快照原价,不阻断复购。
 */
async function resolveLatestOrderProductPrices(base: OrderProductSnapshot): Promise<OrderProductSnapshot> {
  const effectId = base.effectId?.trim();
  const materialId = base.materialId?.trim();

  if (!effectId && !materialId) {
    return base;
  }

  const [effectResult, materialResult] = await Promise.allSettled([
    effectId ? getCatalogEffectById(effectId) : Promise.resolve(null),
    materialId ? getCatalogMaterialById(materialId) : Promise.resolve(null),
  ]);
  const effect = effectResult.status === 'fulfilled' ? effectResult.value : null;
  const material = materialResult.status === 'fulfilled' ? materialResult.value : null;

  if (!effect && !material) {
    return base;
  }

  const updated: OrderProductSnapshot = { ...base };

  if (effect?.price !== undefined) {
    updated.effectPrice = toSafeRemoteNumber(effect.price);
  }

  if (material) {
    const casePrice = toSafeRemoteNumber(material.casePrice);
    const ringPrice = toSafeRemoteNumber(material.ringPrice);
    // 复购沿用订单既定磁环规格;历史快照无 isRing 时才按材质 ringPrice 推断。
    const isRing =
      base.isRing === 0 || base.isRing === 1 ? base.isRing === 1 : ringPrice > 0;
    updated.materialBasePrice = casePrice;
    updated.materialRingPrice = ringPrice;
    updated.isRing = isRing ? 1 : 0;
    updated.materialPrice = isRing ? Number((casePrice + ringPrice).toFixed(2)) : casePrice;
  }

  const effectPrice = toSafeRemoteNumber(updated.effectPrice);
  const materialPrice = toSafeRemoteNumber(updated.materialPrice);
  const totalPrice = Number((effectPrice + materialPrice).toFixed(2));

  return {
    ...updated,
    unitSalePrice: totalPrice,
    unitOriginalPrice: totalPrice,
  };
}

function formatPrice(amount: number) {
  return amount.toFixed(2);
}

export function OrderConfirmScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ draftId?: string | string[]; orderId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { profile } = useAccountProfile({ addressesOnly: true });
  const draftId = pickFirstParam(params.draftId);
  const orderId = pickFirstParam(params.orderId);
  // 下单页只需要这一条订单；草稿入口不需要订单，传 null 避免加载订单列表。
  const { orders, createOrder, refreshDetail } = useOrders({ orderDetailId: orderId ?? null });
  const { showToast } = useTransientToast();
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [failedPreviewUri, setFailedPreviewUri] = useState<string>();
  const [product, setProduct] = useState<OrderProductSnapshot | null>(null);
  const [isSyncingLatestPrice, setIsSyncingLatestPrice] = useState(false);
  // 记录最近一次已按「订单+价格构成」同步过最新价,避免订单列表因静默刷新
  // 更新引用后重复触发 findById 取价。
  const syncedSyncKeyRef = useRef<string | null>(null);
  // 订单不在本地最近 100 条内时按订单号补拉一次，避免“再买一单”取不到订单快照。
  const detailFetchedOrderIdRef = useRef<string | null>(null);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const paySubmittingRef = useRef(false);
  const addressSelectionKey = `order-confirm:${orderId ?? draftId ?? 'new'}`;
  const selectedAddressId = useSelectedOrderAddressId(addressSelectionKey);
  const activeAddress =
    profile?.addresses.find((address) => address.id === selectedAddressId) ?? getDefaultAddress(profile ?? null);
  const hasAddress = Boolean(activeAddress);

  // 支付确认页不负责工厂图合成；立即支付只提交编辑器导出的设计图，
  // 定位图合成由管理端完成。
  // 同步最新价格期间禁付,避免用户按订单旧价快照发起支付。
  const needsPreviewRecovery = Boolean(draftId && draftHydrated &&
    (!product?.previewUri || failedPreviewUri === product.previewUri));
  const isPayDisabled = paySubmitting || !hasAddress || isSyncingLatestPrice ||
    Boolean(draftId && (!draftHydrated || needsPreviewRecovery));
  const quantity = 1;

  useFocusEffect(
    useCallback(() => {
      if (getAccessToken()) {
        return;
      }

      const fallbackReturnTo = draftId ? `/order-confirm?draftId=${encodeURIComponent(draftId)}` : '/home';
      router.replace({
        pathname: '/mine-login',
        params: {
          returnTo: fallbackReturnTo,
        },
      });
    }, [draftId, router])
  );

  useFocusEffect(
    useCallback(() => {
      if (!getAccessToken()) {
        return;
      }

      let disposed = false;

      if (draftId) {
        setDraftHydrated(false);
        setFailedPreviewUri(undefined);
        setProduct(null);
        void loadDiyDraft(draftId).then((draft) => {
          if (!disposed) {
            setProduct(getProductSourceFromDraft(draft));
            setDraftHydrated(true);
          }
        }).catch(() => {
          if (!disposed) { setProduct(null); setDraftHydrated(true); }
        });
        return () => {
          disposed = true;
        };
      }

      if (!orderId) {
        setProduct(null);
        return;
      }

      const targetOrder = orders.find((item) => item.orderId === orderId);

      if (!targetOrder) {
        // 补拉成功后 useOrders 的 orders 会更新，本 effect 随之重跑并重新查找；
        // 用 ref 保证同一订单只补拉一次，避免失败时反复请求。
        if (detailFetchedOrderIdRef.current !== orderId) {
          detailFetchedOrderIdRef.current = orderId;
          void refreshDetail(orderId).catch(() => undefined);
        }
        setProduct(null);
        setIsSyncingLatestPrice(false);
        return;
      }

      const snapshot = targetOrder.product;
      const syncKey = [
        orderId,
        snapshot.effectId ?? '',
        snapshot.materialId ?? '',
        snapshot.isRing ?? '',
        snapshot.effectPrice ?? '',
        snapshot.materialPrice ?? '',
      ].join(':');

      if (syncedSyncKeyRef.current === syncKey) {
        return;
      }

      // 先用订单快照渲染,再异步按目录最新价重建(价格同则页面无感;有调价则跳变到最新价)。
      setProduct(snapshot);
      setIsSyncingLatestPrice(true);
      void resolveLatestOrderProductPrices(snapshot).then((refreshed) => {
        if (!disposed) {
          syncedSyncKeyRef.current = syncKey;
          setProduct(refreshed);
          setIsSyncingLatestPrice(false);
        }
      });

      return () => {
        disposed = true;
      };
    }, [draftId, orderId, orders, refreshDetail])
  );

  const goodsAmount = Number(((product?.unitSalePrice ?? 0) * quantity).toFixed(2));
  const couponDiscount = 0;
  const payableAmount = Number((goodsAmount - couponDiscount).toFixed(2));

  usePreventRemove(paySubmitting, () => undefined);

  const handlePayNow = async () => {
    if (paySubmittingRef.current) {
      return;
    }

    if (needsPreviewRecovery) {
      showToast('设计图未就绪，请重新生成后再支付');
      return;
    }

    if (!product || (draftId && !draftHydrated)) {
      showToast('当前商品信息加载中');
      return;
    }

    if (!activeAddress) {
      return;
    }

    try {
      paySubmittingRef.current = true;
      setPaySubmitting(true);
      const nextOrder = await createOrder({
        // draftId 入口 = 下单当前草稿:绑定活草稿；订单收口上传编辑器导出的设计图，
        // 定位图合成由管理端完成。
        // orderId 入口(再买一单) = 复购历史订单同款:不绑定活草稿,按既定约定
        // 从订单商品快照复用商品 ID 与远端印刷图,不受活草稿后续编辑影响。
        sourceDraftId: draftId ? product.draftId : undefined,
        quantity,
        product,
        address: activeAddress,
        coupon: undefined,
      });

      if (!nextOrder || Array.isArray(nextOrder)) {
        showToast('下单失败，请稍后重试');
        return;
      }

      if (isPaymentConfirmedOrderStatus(nextOrder.status)) {
        if (nextOrder.status === 'refunding' || nextOrder.status === 'refunded') {
          showToast(getPaymentConfirmedMessage(nextOrder.status));
          router.replace({
            pathname: '/order-detail',
            params: { orderId: nextOrder.orderId },
          });
          return;
        }

        showToast('下单成功');
        router.replace({
          pathname: '/order-success',
          params: {
            orderId: nextOrder.orderId,
            // Keep the completed design's workspace available for the
            // immediate return to Home. The Home screen removes paid drafts
            // from normal editable tabs, so this explicit return context is
            // required to avoid a page with no active tab.
            draftId: product.draftId ?? draftId ?? '',
          },
        });
        return;
      }

      showToast('支付结果确认中，请稍后在订单中查看支付状态');
      router.replace({
        pathname: '/order-detail',
        params: {
          orderId: nextOrder.orderId,
        },
      });
    } catch (error) {
      if (isPendingPaymentOrderError(error)) {
        showToast(error.message);
        router.replace({
          pathname: '/order-detail',
          params: {
            orderId: error.orderId,
          },
        });
        return;
      }

      showToast(error instanceof Error ? error.message : '支付失败，请稍后重试');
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
      router.replace('/home');
      return;
    }

    router.replace('/mine-orders');
  };

  return (
    <>
      <MinePageShell
        title="订单确认"
        onBack={handleBack}
        bodyPaddingHorizontal={14}
        footer={
          <MinePrimaryButton
            label={
              paySubmitting
                ? '支付中...'
                : isSyncingLatestPrice
                  ? '正在同步最新价格...'
                  : `立即支付 ¥${formatPrice(payableAmount)}`
            }
            onPress={() => void handlePayNow()}
            disabled={isPayDisabled}
          />
        }>
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingBottom: scaleSize(16),
            gap: scaleSize(14),
          }}>
          <OrderSectionCard
            style={{
              paddingTop: scaleSize(6),
              paddingBottom: scaleSize(6),
            }}>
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
                  pathname: '/mine-addresses',
                  params: {
                    mode: 'select',
                    selectionKey: addressSelectionKey,
                    selectedAddressId: activeAddress?.id,
                  },
                })
              }
              onPress={() =>
                router.push({
                  pathname: '/mine-addresses',
                  params: {
                    mode: 'select',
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
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View pointerEvents={needsPreviewRecovery ? "auto" : "none"}>
                {draftId && (!draftHydrated || needsPreviewRecovery) ? (
                  <Pressable disabled={!draftHydrated || paySubmitting} accessibilityRole="button"
                    accessibilityLabel={draftHydrated ? '重新生成设计图' : '正在加载设计图'}
                    onPress={() => router.replace({ pathname: '/diy-editor', params: { draftId, submitOnReady: '1' } })}
                    style={{ width: scaleSize(60), minHeight: scaleSize(60), alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#777777', fontSize: scaleSize(11), textAlign: 'center' }}>
                      {draftHydrated ? '设计图未就绪\n点击重新生成' : '正在加载设计图'}
                    </Text>
                  </Pressable>
                ) : <OrderProductPreview previewUri={product?.previewUri} compact
                  onError={draftId ? () => setFailedPreviewUri(product?.previewUri) : undefined} /> }
              </View>

              <View
                style={{
                  flex: 1,
                  marginLeft: scaleSize(10),
                  paddingTop: scaleSize(6),
                }}>
                <Text
                  style={{
                    color: '#4B4B4B',
                    fontSize: scaleSize(13),
                    fontWeight: '500',
                  }}>
                  {product?.modelName ?? 'Iphone 17 promax'}
                </Text>

                <Text
                  style={{
                    marginTop: scaleSize(8),
                    color: '#5A5A5A',
                    fontSize: scaleSize(12),
                  }}>
                  呈现效果：
                  {product?.effectLabel ?? '未选择工艺'}
                </Text>
                <Text
                  style={{
                    marginTop: scaleSize(4),
                    color: '#5A5A5A',
                    fontSize: scaleSize(12),
                  }}>
                  规格：
                  {product?.materialLabel ?? '未选择材质'}
                </Text>

                <View style={{ marginTop: scaleSize(12), flexDirection: 'row', alignItems: 'center' }}>
                  <Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(16),
                      fontWeight: '700',
                    }}>
                    ¥{formatPrice(product?.unitSalePrice ?? 0)}
                  </Text>
                  <Text
                    style={{
                      marginLeft: scaleSize(8),
                      color: '#C4C4C4',
                      fontSize: scaleSize(12),
                      textDecorationLine: 'line-through',
                    }}>
                    ¥{formatPrice(product?.unitOriginalPrice ?? product?.unitSalePrice ?? 0)}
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
            }}>
            <SummaryRow label="商品金额" value={`¥ ${formatPrice(goodsAmount)}`} />
            <SummaryRow label="运费" value="免配送费" />
            <View
              style={{
                minHeight: scaleSize(40),
                flexDirection: 'row',
                alignItems: 'center',
              }}>
              <Text
                style={{
                  color: '#C1C1C1',
                  fontSize: scaleSize(13),
                }}>
                优惠券
              </Text>
              <View style={{ flex: 1 }} />
              <Text
                style={{
                  color: '#8A8A8A',
                  fontSize: scaleSize(13),
                }}>
                暂无优惠券
              </Text>
            </View>
            <View
              style={{
                marginTop: scaleSize(8),
                borderTopWidth: 1,
                borderTopColor: '#F0F0F0',
                paddingTop: scaleSize(12),
                flexDirection: 'row',
                alignItems: 'center',
              }}>
              <Text
                style={{
                  color: '#999999',
                  fontSize: scaleSize(13),
                }}>
                合计：
              </Text>
              <View style={{ flex: 1 }} />
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(16),
                  fontWeight: '700',
                }}>
                ¥{formatPrice(payableAmount)}
              </Text>
            </View>
          </OrderSectionCard>

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(12),
              paddingBottom: scaleSize(12),
              opacity: hasAddress ? 1 : 0.42,
            }}>
            <OrderPaymentRow selected onPress={hasAddress ? () => undefined : undefined} />
          </OrderSectionCard>
        </ScrollView>
      </MinePageShell>
    </>
  );
}

function SummaryRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        minHeight: scaleSize(36),
        flexDirection: 'row',
        alignItems: 'center',
      }}>
      <Text
        style={{
          color: '#C1C1C1',
          fontSize: scaleSize(13),
        }}>
        {label}
      </Text>
      <View style={{ flex: 1 }} />
      <Text
        style={{
          color: '#8A8A8A',
          fontSize: scaleSize(13),
        }}>
        {value}
      </Text>
    </View>
  );
}
