import { useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';

import {
  MINE_AVATAR_SOURCE,
  MineCompletedOrderIcon,
  MinePendingPaymentIcon,
  MinePendingReceiveIcon,
  MinePendingShipmentIcon,
  MineSettingsIcon,
  MineCard,
  MineListRow,
  MinePageShell,
  MinePrimaryButton,
} from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

const ORDER_STATUS_ITEMS = [
  { key: 'pending-payment', label: '待付款', icon: MinePendingPaymentIcon },
  { key: 'pending-delivery', label: '待发货', icon: MinePendingShipmentIcon },
  { key: 'pending-receive', label: '待收货', icon: MinePendingReceiveIcon },
  { key: 'completed', label: '已完成', icon: MineCompletedOrderIcon },
];

/**
 * “我的”首页。
 */
export function MineScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile, loading } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const loggedOutProfile = profile && !profile.isLoggedIn ? profile : null;
  const loggedInProfile = profile?.isLoggedIn ? profile : null;
  const showInitialPlaceholder = !profile && loading;
  const showLoggedOutState = Boolean(loggedOutProfile);
  const showLoggedInState = Boolean(loggedInProfile);

  const handlePendingFeaturePress = () => {
    showToast('订单模块原型暂未接入');
  };

  return (
    <>
      <MinePageShell
        title=""
        headerVariant="none"
        bodyPaddingTop={18}
        showBack={false}
        right={
          profile?.isLoggedIn ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/mine-settings')}
              style={{
                width: scaleSize(28),
                height: scaleSize(28),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <MineSettingsIcon size={scaleSize(20)} />
            </Pressable>
          ) : null
        }>
        {showInitialPlaceholder ? (
          <MineCard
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
              正在读取账号信息...
            </Text>
          </MineCard>
        ) : null}

        {showLoggedOutState ? (
          <MineCard
            style={{
              paddingTop: scaleSize(32),
              paddingBottom: scaleSize(28),
              alignItems: 'center',
            }}>
            <View
              style={{
                width: scaleSize(76),
                height: scaleSize(76),
                borderRadius: scaleSize(38),
                overflow: 'hidden',
              }}>
              <Image
                source={MINE_AVATAR_SOURCE}
                style={{
                  width: '100%',
                  height: '100%',
                }}
                resizeMode="cover"
              />
            </View>

            <Text
              style={{
                marginTop: scaleSize(20),
                color: '#222222',
                fontSize: scaleSize(22),
                lineHeight: scaleSize(30),
                fontWeight: '700',
              }}>
              登录后查看完整账号信息
            </Text>

            <Text
              style={{
                marginTop: scaleSize(10),
                color: '#9B9B9B',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(20),
                textAlign: 'center',
              }}>
              优惠券、地址管理、账号安全和帮助反馈都会在这里统一管理。
            </Text>

            <View
              style={{
                width: '100%',
                marginTop: scaleSize(24),
              }}>
              <MinePrimaryButton label="去登录" onPress={() => router.push('/mine-login')} />
            </View>
          </MineCard>
        ) : null}

        {showLoggedInState ? (
          <>
            <MineCard
              style={{
                paddingTop: scaleSize(6),
                paddingBottom: scaleSize(18),
                backgroundColor: 'transparent',
                paddingHorizontal: 0,
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: scaleSize(60),
                    height: scaleSize(60),
                    borderRadius: scaleSize(30),
                    overflow: 'hidden',
                  }}>
                  <Image
                    source={MINE_AVATAR_SOURCE}
                    style={{
                      width: '100%',
                      height: '100%',
                    }}
                    resizeMode="cover"
                  />
                </View>

                <View
                  style={{
                    flex: 1,
                    marginLeft: scaleSize(16),
                  }}>
                  <Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(18),
                      lineHeight: scaleSize(26),
                      fontWeight: '700',
                    }}>
                    {loggedInProfile?.nickname}
                  </Text>

                  <Text
                    style={{
                      marginTop: scaleSize(4),
                      color: '#8F8F8F',
                      fontSize: scaleSize(13),
                      lineHeight: scaleSize(18),
                    }}>
                    ID：{loggedInProfile?.userId}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/mine-settings')}
                  style={{
                    width: scaleSize(28),
                    height: scaleSize(28),
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <MineSettingsIcon size={scaleSize(20)} />
                </Pressable>
              </View>
            </MineCard>

            <MineCard
              style={{
                marginTop: scaleSize(16),
                paddingTop: scaleSize(18),
                paddingBottom: scaleSize(10),
              }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: scaleSize(12),
                }}>
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(16),
                    lineHeight: scaleSize(22),
                    fontWeight: '600',
                  }}>
                  我的订单
                </Text>

                <Pressable
                  onPress={handlePendingFeaturePress}
                  style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text
                    style={{
                      color: '#999999',
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(16),
                    }}>
                    全部
                  </Text>
                  <Text
                    style={{
                      marginLeft: scaleSize(4),
                      color: '#B2B2B2',
                      fontSize: scaleSize(14),
                      lineHeight: scaleSize(16),
                    }}>
                    ›
                  </Text>
                </Pressable>
              </View>

              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingBottom: scaleSize(8),
                }}>
                {ORDER_STATUS_ITEMS.map((item) => (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    onPress={handlePendingFeaturePress}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: scaleSize(8),
                    }}>
                    <item.icon size={scaleSize(22)} />

                    <Text
                      style={{
                        marginTop: scaleSize(8),
                        color: '#4A4A4A',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(16),
                      }}>
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </MineCard>

            <MineCard
              style={{
                marginTop: scaleSize(16),
              }}>
              <MineListRow title="地址管理" onPress={() => router.push('/mine-addresses')} />
              <MineListRow title="邀请好友" onPress={() => router.push('/welcome-gift')} />
              <MineListRow title="联系客服" onPress={() => router.push('/mine-help-feedback')} />
              <MineListRow title="优惠券" onPress={() => router.push('/mine-coupons')} isLast />
            </MineCard>
          </>
        ) : null}
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
