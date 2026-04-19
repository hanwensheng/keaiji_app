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
import { useOrders, type OrderTabKey } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

const ORDER_STATUS_ITEMS = [
  { key: 'pending-payment', label: '待付款', icon: MinePendingPaymentIcon },
  { key: 'pending-shipment', label: '待发货', icon: MinePendingShipmentIcon },
  { key: 'pending-receive', label: '待收货', icon: MinePendingReceiveIcon },
  { key: 'completed', label: '已完成', icon: MineCompletedOrderIcon },
] as const;

function MineAvatar({
  size,
}: {
  size: number;
}) {
  const imageSize = size * 1.08;

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        backgroundColor: '#FFFFFF',
      }}>
      <Image
        source={MINE_AVATAR_SOURCE}
        style={{
          width: imageSize,
          height: imageSize,
          marginLeft: (size - imageSize) / 2,
          marginTop: (size - imageSize) / 2,
          borderRadius: imageSize / 2,
        }}
        resizeMode="cover"
      />
    </View>
  );
}

/**
 * “我的”首页。
 */
export function MineScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile, loading } = useAccountProfile();
  const { orders } = useOrders();
  const { toastVisible, toastMessage } = useTransientToast();
  const loggedOutProfile = profile && !profile.isLoggedIn ? profile : null;
  const loggedInProfile = profile?.isLoggedIn ? profile : null;
  const showInitialPlaceholder = !profile && loading;
  const showLoggedOutState = Boolean(loggedOutProfile);
  const showLoggedInState = Boolean(loggedInProfile);
  const orderCounts: Record<OrderTabKey, number> = {
    all: orders.length,
    'pending-payment': orders.filter((order) => order.status === 'pending-payment').length,
    'pending-shipment': orders.filter((order) => order.status === 'pending-shipment').length,
    'pending-receive': orders.filter((order) => order.status === 'pending-receive').length,
    completed: orders.filter((order) => order.status === 'completed').length,
  };

  const handleOpenOrders = (tab?: (typeof ORDER_STATUS_ITEMS)[number]['key'] | 'all') => {
    if (!loggedInProfile) {
      router.push('/mine-login');
      return;
    }

    if (!tab || tab === 'all') {
      router.push('/mine-orders');
      return;
    }

    router.push({
      pathname: '/mine-orders',
      params: {
        tab,
      },
    });
  };

  return (
    <>
      <MinePageShell
        title=""
        headerVariant="none"
        bodyPaddingTop={18}
        showBack={false}
      >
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
            <MineAvatar size={scaleSize(76)} />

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
                <MineAvatar size={scaleSize(60)} />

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
                  <MineSettingsIcon size={scaleSize(18)} />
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
                  onPress={() => handleOpenOrders('all')}
                  style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text
                    style={{
                      color: '#8D8D8D',
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(17),
                    }}>
                    全部 {orderCounts.all}
                  </Text>
                  <Text
                    style={{
                      marginLeft: scaleSize(2),
                      color: '#B2B2B2',
                      fontSize: scaleSize(13),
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
                    onPress={() => handleOpenOrders(item.key)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: scaleSize(8),
                    }}>
                    <View>
                      <item.icon size={scaleSize(26)} />
                      {orderCounts[item.key] > 0 ? (
                        <View
                          style={{
                            position: 'absolute',
                            top: scaleSize(-5),
                            right: scaleSize(-12),
                            minWidth: scaleSize(15),
                            height: scaleSize(15),
                            paddingHorizontal: scaleSize(4),
                            borderRadius: 999,
                            backgroundColor: '#FF4343',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}>
                          <Text
                            style={{
                              color: '#FFFFFF',
                              fontSize: scaleSize(9),
                              lineHeight: scaleSize(10),
                              fontWeight: '600',
                            }}>
                            {orderCounts[item.key]}
                          </Text>
                        </View>
                      ) : null}
                    </View>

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
