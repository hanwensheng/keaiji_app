import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, usePreventRemove } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Directory, File } from 'expo-file-system';
import { ScrollView, Share, Text, View } from 'react-native';

import { getAccessToken } from '@/api';
import { MinePageShell, MinePrimaryButton, MineSecondaryButton } from '@/components/mine';
import {
  OrderAddressSummary,
  OrderPaymentRow,
  OrderProductPreview,
  OrderSectionCard,
} from '@/components/order';
import type { AccountProfile } from '@/features/account';
import { useAccountProfile, useSelectedOrderAddressId } from '@/features/account';
import { loadDiyDraft } from '@/features/diy-editor/repository';
import type { OrderProductSnapshot } from '@/features/order';
import { isPendingPaymentOrderError, useOrders } from '@/features/order';
import {
  createOrderShowModelSignature,
  enqueueOrderShowModelExport,
  useOrderShowModelExportJob,
} from '@/features/order/show-model-export';
import { useFactoryTiffForDraft } from '@/features/factory-tiff';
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
    previewUri:
      draft.renderedPreviewRemoteUri ??
      draft.renderedPreviewUri ??
      draft.summary.renderedPreviewRemoteUri ??
      draft.summary.renderedPreviewUri ??
      draft.summary.coverPreviewUri,
    caseBackImageUri: draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri,
    caseMaterialImageUri: draft.product.caseMaterialImageUri,
    caseMaskImageUri: draft.product.caseMaskImageUri,
    caseModelGlbUri: draft.product.caseModelGlbUri,
    showModelUri:
      draft.showModelSignature ===
      createOrderShowModelSignature({
        modelUrl: draft.product.caseModelGlbUri ?? '',
        baseTextureUri: draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri,
        caseMaterialTextureUri: draft.product.caseMaterialImageUri,
        backgroundTextureUri:
          draft.product.craftMode === 'dual'
            ? draft.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri ?? draft.printImg1Uri ?? draft.summary.printImg1Uri
            : undefined,
        backgroundLayerOpacity: 1,
        foregroundTextureUri:
          draft.product.craftMode === 'dual'
            ? draft.printImg2RemoteUri ?? draft.summary.printImg2RemoteUri ?? draft.printImg2Uri ?? draft.summary.printImg2Uri
            : draft.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri ?? draft.printImg1Uri ?? draft.summary.printImg1Uri,
      })
        ? draft.showModelUri
        : undefined,
    backgroundTextureUri:
      draft.product.craftMode === 'dual'
        ? draft.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri ?? draft.printImg1Uri ?? draft.summary.printImg1Uri
        : undefined,
    backgroundLayerOpacity: 1,
    foregroundTextureUri:
      draft.product.craftMode === 'dual'
        ? draft.printImg2RemoteUri ?? draft.summary.printImg2RemoteUri ?? draft.printImg2Uri ?? draft.summary.printImg2Uri
        : draft.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri ?? draft.printImg1Uri ?? draft.summary.printImg1Uri,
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

function formatPrice(amount: number) {
  return amount.toFixed(2);
}

function isOrderPaidStatus(status?: string) {
  return status === 'pending-shipment' || status === 'pending-receive' || status === 'completed';
}

function createFactoryTiffDownloadName(draftId: string) {
  const safeDraftId = draftId.replace(/[^a-zA-Z0-9_-]/g, '-');
  return `factory-${safeDraftId}-${Date.now()}.tif`;
}

function isPickerCancelled(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /cancel/i.test(message);
}

export function OrderConfirmScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ draftId?: string | string[]; orderId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { profile } = useAccountProfile();
  const { orders, createOrder } = useOrders();
  const showModelExportJob = useOrderShowModelExportJob();
  const { showToast } = useTransientToast();
  const [product, setProduct] = useState<OrderProductSnapshot | null>(null);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const paySubmittingRef = useRef(false);
  const draftId = pickFirstParam(params.draftId);
  const orderId = pickFirstParam(params.orderId);
  const addressSelectionKey = `order-confirm:${orderId ?? draftId ?? 'new'}`;
  const selectedAddressId = useSelectedOrderAddressId(addressSelectionKey);
  const factoryTiff = useFactoryTiffForDraft(draftId);
  const activeAddress =
    profile?.addresses.find((address) => address.id === selectedAddressId) ?? getDefaultAddress(profile ?? null);
  const hasAddress = Boolean(activeAddress);
  const isFactoryTiffReady = !draftId || (factoryTiff.status === 'ready' && Boolean(factoryTiff.uri));
  const isPayDisabled = paySubmitting || !hasAddress || !isFactoryTiffReady;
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
        void loadDiyDraft(draftId).then((draft) => {
          if (!disposed) {
            setProduct(getProductSourceFromDraft(draft));
          }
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
      setProduct(targetOrder?.product ?? null);
    }, [draftId, orderId, orders])
  );

  useEffect(() => {
    if (!draftId || !product?.caseModelGlbUri || product.showModelUri) {
      return;
    }

    enqueueOrderShowModelExport({
      draftId,
      modelUrl: product.caseModelGlbUri,
      baseTextureUri: product.caseBackImageUri,
      caseMaterialTextureUri: product.caseMaterialImageUri,
      backgroundTextureUri: product.backgroundTextureUri,
      backgroundLayerOpacity: product.backgroundLayerOpacity,
      foregroundTextureUri: product.foregroundTextureUri,
    });
  }, [draftId, product]);

  useEffect(() => {
    if (!draftId || (showModelExportJob && showModelExportJob.draftId !== draftId)) {
      return;
    }

    void loadDiyDraft(draftId).then((draft) => {
      if (draft) {
        setProduct(getProductSourceFromDraft(draft));
      }
    });
  }, [draftId, showModelExportJob]);

  const goodsAmount = Number(((product?.unitSalePrice ?? 0) * quantity).toFixed(2));
  const couponDiscount = 0;
  const payableAmount = Number((goodsAmount - couponDiscount).toFixed(2));

  usePreventRemove(paySubmitting, () => undefined);

  const handlePayNow = async () => {
    if (paySubmittingRef.current) {
      return;
    }

    if (!product) {
      showToast('当前商品信息加载中');
      return;
    }

    if (!activeAddress) {
      return;
    }

    if (draftId && (factoryTiff.status !== 'ready' || !factoryTiff.uri)) {
      if (factoryTiff.status !== 'generating') {
        factoryTiff.retry();
      }
      showToast(
        factoryTiff.status === 'failed'
          ? '工厂文件生成失败，请稍后重试'
          : '工厂文件合成中，请稍后再试'
      );
      return;
    }

    try {
      paySubmittingRef.current = true;
      setPaySubmitting(true);
      const nextOrder = await createOrder({
        sourceDraftId: product.draftId,
        quantity,
        product,
        address: activeAddress,
        coupon: undefined,
        compiledShowModelUri: product.showModelUri,
      });

      if (!nextOrder || Array.isArray(nextOrder)) {
        showToast('下单失败，请稍后重试');
        return;
      }

      if (isOrderPaidStatus(nextOrder.status)) {
        showToast('下单成功');
        router.replace({
          pathname: '/order-success',
          params: {
            orderId: nextOrder.orderId,
          },
        });
        return;
      }

      showToast('订单未支付，请在待支付订单中继续完成支付');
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

  const handleDownloadFactoryTiff = async () => {
    if (!draftId) {
      showToast('当前订单没有可下载的工厂文件');
      return;
    }

    if (factoryTiff.status !== 'ready' || !factoryTiff.uri) {
      if (factoryTiff.status !== 'generating') {
        factoryTiff.retry();
      }
      showToast('工厂文件合成中，请稍后再试');
      return;
    }

    const fileName = createFactoryTiffDownloadName(draftId);

    try {
      const sourceFile = new File(factoryTiff.uri);
      const targetDirectory = await Directory.pickDirectoryAsync();
      const targetFile = targetDirectory.createFile(fileName, 'image/tiff');
      sourceFile.copy(targetFile);
      await Clipboard.setStringAsync(targetFile.uri);
      showToast('工厂文件已保存，路径已复制');
      return;
    } catch (error) {
      if (isPickerCancelled(error)) {
        return;
      }

      try {
        await Share.share({
          title: '工厂文件',
          message: factoryTiff.uri,
          url: factoryTiff.uri,
        });
        showToast('工厂文件已生成');
      } catch {
        try {
          await Clipboard.setStringAsync(factoryTiff.uri);
          showToast('工厂文件路径已复制');
        } catch {
          showToast('工厂文件已生成，但路径复制失败');
        }
      }
    }
  };

  return (
    <>
      <MinePageShell
        title="订单确认"
        onBack={handleBack}
        bodyPaddingHorizontal={14}
        footer={
          <MinePrimaryButton
            label={paySubmitting ? '支付中...' : `立即支付 ¥${formatPrice(payableAmount)}`}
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
              <View pointerEvents="none">
                <OrderProductPreview previewUri={product?.previewUri} resizeMode="contain" />
              </View>

              <View style={{ flex: 1, marginLeft: scaleSize(14) }}>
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
                  注塑工艺：
                  {product?.effectLabel ?? '未选择工艺'}
                </Text>
                <Text
                  style={{
                    marginTop: scaleSize(4),
                    color: '#5A5A5A',
                    fontSize: scaleSize(12),
                  }}>
                  手机壳材质：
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

          {draftId ? (
            <OrderSectionCard
              style={{
                paddingTop: scaleSize(14),
                paddingBottom: scaleSize(14),
                opacity: hasAddress ? 1 : 0.42,
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1, paddingRight: scaleSize(12) }}>
                  <Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(14),
                      fontWeight: '600',
                    }}>
                    工厂文件
                  </Text>
                  <Text
                    style={{
                      marginTop: scaleSize(6),
                      color: '#8A8A8A',
                      fontSize: scaleSize(12),
                    }}>
                    {factoryTiff.status === 'ready' && factoryTiff.uri
                      ? '已生成，可保存到本机查看'
                      : factoryTiff.status === 'failed'
                        ? '生成失败，点击重新合成'
                        : '正在后台合成'}
                  </Text>
                </View>
                <MineSecondaryButton
                  label="下载"
                  onPress={() => void handleDownloadFactoryTiff()}
                  style={{
                    width: scaleSize(92),
                    height: scaleSize(36),
                  }}
                />
              </View>
            </OrderSectionCard>
          ) : null}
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
