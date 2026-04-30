import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { MineChevronDownIcon, MineChevronIcon, MinePageShell, MinePrimaryButton } from '@/components/mine';
import {
  OrderAddressSummary,
  OrderCouponOption,
  OrderInfoHint,
  OrderPaymentRow,
  OrderProductPreview,
  OrderSheetContainer,
  OrderSectionCard,
} from '@/components/order';
import { AppToast } from '@/components/ui/app-toast';
import type { AccountCoupon, AccountProfile } from '@/features/account';
import { useAccountProfile } from '@/features/account';
import { loadDiyDraft } from '@/features/diy-editor/repository';
import type { OrderCouponSnapshot, OrderProductSnapshot } from '@/features/order';
import { useOrders } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

type CouponSheetTab = 'available' | 'unavailable';

function debugOrderConfirm(label: string, payload?: unknown) {
  if (payload === undefined) {
    console.log(`[order-confirm] ${label}`);
    return;
  }

  try {
    console.log(`[order-confirm] ${label}`, JSON.stringify(payload, null, 2));
  } catch {
    console.log(`[order-confirm] ${label}`, payload);
  }
}

function pickFirstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function mapAccountCoupon(coupon: AccountCoupon): OrderCouponSnapshot {
  return {
    id: coupon.id,
    title: coupon.title,
    amountLabel: coupon.amountLabel,
    subtitle: coupon.subtitle,
    expiryText: coupon.expiryText,
    discountAmount: coupon.amount,
  };
}

function getDefaultAddress(profile: AccountProfile | null) {
  return profile?.addresses.find((address) => address.isDefault) ?? profile?.addresses[0];
}

function getProductSourceFromDraft(draft: Awaited<ReturnType<typeof loadDiyDraft>>): OrderProductSnapshot | null {
  if (!draft) {
    return null;
  }

  return {
    draftId: draft.draftId,
    previewUri:
      draft.summary.renderedPreviewRemoteUri ??
      draft.renderedPreviewRemoteUri ??
      draft.summary.renderedPreviewUri ??
      draft.summary.coverPreviewUri,
    modelName: draft.product.modelName,
    effectLabel: draft.product.effectLabel,
    materialLabel: draft.product.materialLabel,
    unitSalePrice: 169,
    unitOriginalPrice: 199.99,
  };
}

function formatPrice(amount: number) {
  return amount.toFixed(2);
}

export function OrderConfirmScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ draftId?: string | string[]; orderId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { profile } = useAccountProfile();
  const { orders, createOrder, loading } = useOrders();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const [product, setProduct] = useState<OrderProductSnapshot | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [couponSheetVisible, setCouponSheetVisible] = useState(false);
  const [couponSheetTab, setCouponSheetTab] = useState<CouponSheetTab>('available');
  const [selectedCouponId, setSelectedCouponId] = useState<string | undefined>(undefined);
  const draftId = pickFirstParam(params.draftId);
  const orderId = pickFirstParam(params.orderId);
  const activeAddress = getDefaultAddress(profile ?? null);

  useEffect(() => {
    debugOrderConfirm('route params', {
      rawParams: params,
      draftId,
      orderId,
    });
  }, [draftId, orderId, params]);

  useEffect(() => {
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
  }, [draftId, orderId, orders]);

  const goodsAmount = useMemo(() => Number(((product?.unitOriginalPrice ?? 199.99) * quantity).toFixed(2)), [product, quantity]);
  const availableCoupons = useMemo(
    () =>
      (profile?.coupons ?? [])
        .filter((coupon) => {
          const lowerSubtitle = coupon.subtitle.toLowerCase();

          if (lowerSubtitle.includes('299')) {
            return goodsAmount >= 299.99;
          }

          return true;
        })
        .map(mapAccountCoupon),
    [goodsAmount, profile?.coupons]
  );
  const unavailableCoupons = useMemo(
    () =>
      (profile?.coupons ?? [])
        .filter((coupon) => {
          const lowerSubtitle = coupon.subtitle.toLowerCase();
          return lowerSubtitle.includes('299') && goodsAmount < 299.99;
        })
        .map(mapAccountCoupon),
    [goodsAmount, profile?.coupons]
  );
  const selectedCoupon = availableCoupons.find((coupon) => coupon.id === selectedCouponId) ?? availableCoupons[0];
  const couponDiscount = selectedCoupon?.discountAmount ?? 0;
  const payableAmount = Number((goodsAmount - couponDiscount).toFixed(2));

  useEffect(() => {
    if (!availableCoupons.length) {
      setSelectedCouponId(undefined);
      return;
    }

    if (!selectedCouponId || !availableCoupons.some((coupon) => coupon.id === selectedCouponId)) {
      setSelectedCouponId(availableCoupons[0].id);
    }
  }, [availableCoupons, selectedCouponId]);

  const handlePayNow = async () => {
    if (!product) {
      showToast('当前商品信息加载中');
      return;
    }

    if (!activeAddress) {
      showToast('请先添加收货地址');
      router.push('/mine-address-create');
      return;
    }

    try {
      debugOrderConfirm('submit pay request', {
        draftId: product.draftId,
        quantity,
        product,
        activeAddress,
        selectedCoupon,
      });
      const nextOrder = await createOrder({
        sourceDraftId: product.draftId,
        quantity,
        product,
        address: activeAddress,
        coupon: selectedCoupon,
      });

      if (!nextOrder || Array.isArray(nextOrder)) {
        showToast('下单失败，请稍后重试');
        return;
      }

      debugOrderConfirm('submit pay success order', nextOrder);
      router.replace({
        pathname: '/order-success',
        params: {
          orderId: nextOrder.orderId,
        },
      });
    } catch (error) {
      debugOrderConfirm('submit pay error', error instanceof Error ? error.message : error);
      showToast(error instanceof Error ? error.message : '支付失败，请稍后重试');
    }
  };

  return (
    <>
      <MinePageShell
        title="订单确认"
        onBack={() => router.back()}
        footer={
          <MinePrimaryButton
            label={`立即支付 ¥${payableAmount.toFixed(0)}`}
            onPress={() => void handlePayNow()}
            disabled={loading}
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
              emptyLabel="添加地址"
              onPress={() =>
                router.push({
                  pathname: '/mine-addresses',
                  params: {
                    mode: 'select',
                  },
                })
              }
            />
          </OrderSectionCard>

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(18),
              paddingBottom: scaleSize(18),
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <OrderProductPreview previewUri={product?.previewUri} />

              <View style={{ flex: 1, marginLeft: scaleSize(14) }}>
                <Text
                  style={{
                    color: '#4B4B4B',
                    fontSize: scaleSize(17),
                    lineHeight: scaleSize(23),
                    fontWeight: '500',
                  }}>
                  {product?.modelName ?? 'Iphone 17 promax'}
                </Text>

                <Text
                  style={{
                    marginTop: scaleSize(8),
                    color: '#5A5A5A',
                    fontSize: scaleSize(14),
                    lineHeight: scaleSize(20),
                  }}>
                  注塑工艺：
                  {product?.effectLabel ?? '双层云悬浮'}
                </Text>
                <Text
                  style={{
                    marginTop: scaleSize(4),
                    color: '#5A5A5A',
                    fontSize: scaleSize(14),
                    lineHeight: scaleSize(20),
                  }}>
                  手机壳材质：
                  {product?.materialLabel ?? '琉光素肌壳'}
                </Text>

                <View style={{ marginTop: scaleSize(12), flexDirection: 'row', alignItems: 'center' }}>
                  <Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(20),
                      lineHeight: scaleSize(24),
                      fontWeight: '700',
                    }}>
                    ¥{product?.unitSalePrice ?? 169}
                  </Text>
                  <Text
                    style={{
                      marginLeft: scaleSize(8),
                      color: '#C4C4C4',
                      fontSize: scaleSize(14),
                      lineHeight: scaleSize(18),
                      textDecorationLine: 'line-through',
                    }}>
                    ¥{formatPrice(product?.unitOriginalPrice ?? 199.99)}
                  </Text>
                </View>
              </View>

              <View
                style={{
                  width: scaleSize(76),
                  height: scaleSize(30),
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: '#D9D9D9',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: scaleSize(10),
                }}>
                <Pressable
                  onPress={() => setQuantity((current) => Math.max(1, current - 1))}
                  style={{ padding: scaleSize(2) }}>
                  <Text style={{ color: '#888888', fontSize: scaleSize(18), lineHeight: scaleSize(18) }}>-</Text>
                </Pressable>
                <Text
                  style={{
                    color: '#555555',
                    fontSize: scaleSize(16),
                    lineHeight: scaleSize(20),
                  }}>
                  {quantity}
                </Text>
                <Pressable
                  onPress={() => setQuantity((current) => Math.min(9, current + 1))}
                  style={{ padding: scaleSize(2) }}>
                  <Text style={{ color: '#555555', fontSize: scaleSize(18), lineHeight: scaleSize(18) }}>+</Text>
                </Pressable>
              </View>
            </View>
          </OrderSectionCard>

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(12),
              paddingBottom: scaleSize(12),
            }}>
            <SummaryRow label="商品金额" value={`¥ ${formatPrice(goodsAmount)}`} />
            <SummaryRow label="运费" value="免配送费" />
            <Pressable
              onPress={() => setCouponSheetVisible(true)}
              style={{
                minHeight: scaleSize(40),
                flexDirection: 'row',
                alignItems: 'center',
              }}>
              <Text
                style={{
                  color: '#C1C1C1',
                  fontSize: scaleSize(15),
                  lineHeight: scaleSize(20),
                }}>
                优惠券
              </Text>
              <View style={{ flex: 1 }} />
              <Text
                style={{
                  color: '#8A8A8A',
                  fontSize: scaleSize(15),
                  lineHeight: scaleSize(20),
                }}>
                -¥ {formatPrice(couponDiscount)}
              </Text>
              <MineChevronIcon size={scaleSize(18)} color="#B1B1B1" />
            </Pressable>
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
                  fontSize: scaleSize(15),
                  lineHeight: scaleSize(20),
                }}>
                合计：
              </Text>
              <View style={{ flex: 1 }} />
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(20),
                  lineHeight: scaleSize(24),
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
            }}>
            <OrderPaymentRow selected />

            <Pressable
              onPress={() => showToast('暂无更多支付方式')}
              style={{
                height: scaleSize(34),
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
              }}>
              <Text
                style={{
                  color: '#B3B3B3',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(18),
                }}>
                更多支付方式
              </Text>
              <MineChevronDownIcon size={scaleSize(14)} color="#B3B3B3" />
            </Pressable>
          </OrderSectionCard>
        </ScrollView>
      </MinePageShell>

      <CouponSheet
        visible={couponSheetVisible}
        availableCoupons={availableCoupons}
        unavailableCoupons={unavailableCoupons}
        activeTab={couponSheetTab}
        selectedCouponId={selectedCouponId}
        selectedDiscount={couponDiscount}
        onClose={() => setCouponSheetVisible(false)}
        onChangeTab={setCouponSheetTab}
        onSelectCoupon={(couponId) => {
          setSelectedCouponId(couponId);
          setCouponSheetVisible(false);
        }}
      />

      <AppToast visible={toastVisible} message={toastMessage} />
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
          fontSize: scaleSize(15),
          lineHeight: scaleSize(20),
        }}>
        {label}
      </Text>
      <View style={{ flex: 1 }} />
      <Text
        style={{
          color: '#8A8A8A',
          fontSize: scaleSize(15),
          lineHeight: scaleSize(20),
        }}>
        {value}
      </Text>
    </View>
  );
}

function CouponSheet({
  visible,
  activeTab,
  availableCoupons,
  unavailableCoupons,
  selectedCouponId,
  selectedDiscount,
  onClose,
  onChangeTab,
  onSelectCoupon,
}: {
  visible: boolean;
  activeTab: CouponSheetTab;
  availableCoupons: OrderCouponSnapshot[];
  unavailableCoupons: OrderCouponSnapshot[];
  selectedCouponId?: string;
  selectedDiscount: number;
  onClose: () => void;
  onChangeTab: (tab: CouponSheetTab) => void;
  onSelectCoupon: (couponId: string) => void;
}) {
  const { scaleSize } = useDesignScale();
  const isAvailableTab = activeTab === 'available';
  const currentCoupons = isAvailableTab ? availableCoupons : unavailableCoupons;

  return (
    <OrderSheetContainer visible={visible} onClose={onClose} title="优惠券" scrollable>
      <View
        style={{
          alignSelf: 'center',
          width: scaleSize(260),
          height: scaleSize(34),
          borderRadius: scaleSize(4),
          backgroundColor: '#F1F1F1',
          flexDirection: 'row',
          padding: scaleSize(2),
        }}>
        <CouponTabButton
          active={isAvailableTab}
          label={`可用券 ${availableCoupons.length}`}
          onPress={() => onChangeTab('available')}
        />
        <CouponTabButton active={!isAvailableTab} label="不可用券" onPress={() => onChangeTab('unavailable')} />
      </View>

      {isAvailableTab ? (
        <View
          style={{
            marginTop: scaleSize(18),
            flexDirection: 'row',
            alignItems: 'center',
          }}>
          <Text
            style={{
              color: '#888888',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}>
            已推荐优惠共减
          </Text>
          <View style={{ flex: 1 }} />
          <Text
            style={{
              color: '#555555',
              fontSize: scaleSize(15),
              lineHeight: scaleSize(20),
              fontWeight: '600',
            }}>
            -¥ {formatPrice(selectedDiscount)}
          </Text>
        </View>
      ) : null}

      <View
        style={{
          marginTop: scaleSize(12),
          paddingTop: scaleSize(12),
          borderTopWidth: 1,
          borderTopColor: '#F0F0F0',
          flexDirection: 'row',
          alignItems: 'center',
        }}>
        <Text
          style={{
            color: '#555555',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(20),
          }}>
          全部 {currentCoupons.length}
        </Text>
        <View style={{ flex: 1 }} />
        <Text
          style={{
            color: '#9A9A9A',
            fontSize: scaleSize(13),
            lineHeight: scaleSize(18),
          }}>
          使用说明
        </Text>
        <View style={{ marginLeft: scaleSize(4) }}>
          <OrderInfoHint />
        </View>
      </View>

      <View
        style={{
          marginTop: scaleSize(12),
          gap: scaleSize(12),
        }}>
        {currentCoupons.map((coupon) => (
          <OrderCouponOption
            key={`${activeTab}_${coupon.id}`}
            coupon={coupon}
            disabled={!isAvailableTab}
            selected={coupon.id === selectedCouponId}
            description={!isAvailableTab ? '所结算商品中没有符合条件的商品' : undefined}
            onPress={() => onSelectCoupon(coupon.id)}
          />
        ))}
      </View>
    </OrderSheetContainer>
  );
}

function CouponTabButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={onPress}
      style={{
        flex: 1,
        borderRadius: scaleSize(4),
        backgroundColor: active ? '#FFFFFF' : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text
        style={{
          color: active ? '#333333' : '#A8A8A8',
          fontSize: scaleSize(14),
          lineHeight: scaleSize(18),
          fontWeight: '600',
        }}>
        {label}
      </Text>
    </Pressable>
  );
}
