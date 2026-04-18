import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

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
  const { profile } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();

  return (
    <>
      <MinePageShell title="优惠券" onBack={() => router.back()}>
        {profile?.coupons.map((coupon) => (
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
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(15),
                    lineHeight: scaleSize(18),
                    fontWeight: '700',
                  }}>
                  {coupon.amountPrefix}
                  <Text
                    style={{
                      fontSize: scaleSize(34),
                      lineHeight: scaleSize(38),
                    }}>
                    {coupon.amount}
                  </Text>
                </Text>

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
                onPress={() => showToast('结算链路原型暂未接入优惠券抵扣')}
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
