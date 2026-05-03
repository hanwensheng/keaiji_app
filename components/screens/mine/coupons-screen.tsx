import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { MineCard, MinePageShell } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 优惠券页。
 */
export function CouponsScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile, loading } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const coupons = profile?.coupons ?? [];

  return (
    <>
      <MinePageShell title="优惠券" onBack={() => router.back()}>
        {loading && !profile ? (
          <View
            style={{
              minHeight: scaleSize(220),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <ActivityIndicator color="#222222" />
            <Text
              style={{
                marginTop: scaleSize(12),
                color: '#8A8A8A',
                fontSize: scaleSize(13),
                lineHeight: scaleSize(18),
              }}>
              正在加载优惠券...
            </Text>
          </View>
        ) : null}

        {!loading && coupons.length === 0 ? (
          <View
            style={{
              minHeight: scaleSize(360),
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: scaleSize(32),
            }}>
            <View
              style={{
                width: scaleSize(86),
                height: scaleSize(62),
                borderRadius: scaleSize(18),
                backgroundColor: '#F5F5F5',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(22),
                  lineHeight: scaleSize(28),
                  fontWeight: '700',
                }}>
                ¥
              </Text>
            </View>
            <Text
              style={{
                marginTop: scaleSize(20),
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                fontWeight: '600',
              }}>
              暂无优惠券
            </Text>
            <Text
              style={{
                marginTop: scaleSize(8),
                color: '#8A8A8A',
                fontSize: scaleSize(13),
                lineHeight: scaleSize(20),
                textAlign: 'center',
              }}>
              有可用优惠时会展示在这里，下单时也会自动帮你匹配。
            </Text>
          </View>
        ) : null}

        {coupons.map((coupon) => (
          <MineCard
            key={coupon.id}
            style={{
              marginBottom: scaleSize(14),
              paddingTop: scaleSize(16),
              paddingBottom: scaleSize(16),
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: scaleSize(84),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-end',
                    minHeight: scaleSize(42),
                  }}>
                  <Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(15),
                      lineHeight: scaleSize(20),
                      fontWeight: '700',
                      marginRight: scaleSize(2),
                    }}>
                    {coupon.amountPrefix}
                  </Text>

                  <Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(34),
                      lineHeight: scaleSize(40),
                      fontWeight: '700',
                    }}>
                    {coupon.amount}
                  </Text>
                </View>

                <Text
                  style={{
                    marginTop: scaleSize(6),
                    color: '#5B5B5B',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(18),
                  }}>
                  {coupon.amountLabel}
                </Text>
              </View>

              <View
                style={{
                  width: 1,
                  alignSelf: 'stretch',
                  marginHorizontal: scaleSize(12),
                  backgroundColor: '#D6D6D6',
                }}
              />

              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(17),
                    lineHeight: scaleSize(23),
                    fontWeight: '600',
                  }}>
                  {coupon.title}
                </Text>

                <Text
                  style={{
                    marginTop: scaleSize(6),
                    color: '#7A7A7A',
                    fontSize: scaleSize(14),
                    lineHeight: scaleSize(20),
                  }}>
                  {coupon.subtitle}
                </Text>

                <Text
                  style={{
                    marginTop: scaleSize(10),
                    color: '#9C9C9C',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(18),
                  }}>
                  {coupon.expiryText}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => showToast('暂无可用优惠券')}
                style={{
                  marginLeft: scaleSize(8),
                  minWidth: scaleSize(58),
                  height: scaleSize(30),
                  borderRadius: 999,
                  backgroundColor: '#222222',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: scaleSize(14),
                }}>
                <Text
                  style={{
                    color: '#FFFFFF',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(17),
                    fontWeight: '500',
                  }}>
                  使用
                </Text>
              </Pressable>
            </View>
          </MineCard>
        ))}
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
