import { type ReactNode, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import {
  MINE_AVATAR_SOURCE,
  MineChevronIcon,
  MineCompletedOrderIcon,
  MinePendingPaymentIcon,
  MinePendingReceiveIcon,
  MinePendingShipmentIcon,
  MineSettingsIcon,
  MineCard,
  MinePageShell,
  MinePrimaryButton,
} from '@/components/mine';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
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
const CONTACT_SERVICE_PHONE = '400-xxx-xxxx';
const CONTACT_SERVICE_EMAIL = 'service@xxx.com';
const MINE_HOME_CARD_SURFACE = {
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.04,
  shadowRadius: 8,
  elevation: 1,
};

type ContactServiceAction = 'phone' | 'email';

function MineHomeListRow({
  title,
  onPress,
  isLast = false,
}: {
  title: string;
  onPress: () => void;
  isLast?: boolean;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        minHeight: scaleSize(54),
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: isLast ? 0 : 1,
        borderBottomColor: '#F0F0F0',
      }}>
      <Text
        style={{
          flex: 1,
          color: '#222222',
          fontSize: scaleSize(13),
          lineHeight: scaleSize(18),
          fontWeight: '500',
        }}>
        {title}
      </Text>
      <MineChevronIcon size={scaleSize(14)} color="#222222" />
    </Pressable>
  );
}

function MineAvatar({
  size,
  avatarUrl,
}: {
  size: number;
  avatarUrl?: string;
}) {
  const imageSize = size * 1.08;
  const source = avatarUrl?.trim() ? { uri: avatarUrl.trim() } : MINE_AVATAR_SOURCE;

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
        source={source}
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

function ContactSheetCloseIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <Path d="M5 5L15 15" stroke="#9B9B9B" strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M15 5L5 15" stroke="#9B9B9B" strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function ContactPhoneIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none">
      <Path
        d="M5.26 3.57L6.74 5.95C6.95 6.29 6.9 6.72 6.62 7L5.55 8.06C5.86 9.16 6.43 10.2 7.27 11.16C8.11 12.1 9.04 12.76 10.09 13.12L11.14 12.07C11.43 11.79 11.86 11.73 12.2 11.95L14.43 13.39C14.84 13.66 14.98 14.19 14.76 14.62C14.34 15.45 13.62 15.88 12.6 15.88C10.95 15.88 9.26 14.95 7.53 13.1C5.8 11.25 4.94 9.48 4.94 7.79C4.94 6.8 5.33 6.07 6.1 5.62C6.5 5.39 5.99 5.14 5.26 3.57Z"
        stroke="#222222"
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ContactMailIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none">
      <Rect
        x="2.5"
        y="4"
        width="13"
        height="10"
        rx="2"
        stroke="#222222"
        strokeWidth={1.4}
      />
      <Path
        d="M4 6L9 10L14 6"
        stroke="#222222"
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ContactServiceActionRow({
  icon,
  label,
  onPress,
  isLast = false,
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  isLast?: boolean;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        minHeight: scaleSize(58),
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: isLast ? 0 : 1,
        borderBottomColor: '#F0F0F0',
      }}>
      <View
        style={{
          width: scaleSize(24),
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {icon}
      </View>

      <Text
        style={{
          flex: 1,
          marginLeft: scaleSize(12),
          color: '#1A1A1A',
          fontSize: scaleSize(15),
          lineHeight: scaleSize(21),
        }}>
        {label}
      </Text>

      <MineChevronIcon size={scaleSize(16)} color="#B0B0B0" />
    </Pressable>
  );
}

function ContactServiceSheet({
  visible,
  onClose,
  onAfterClose,
  onSelectAction,
}: {
  visible: boolean;
  onClose: () => void;
  onAfterClose: () => void;
  onSelectAction: (action: ContactServiceAction) => void;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = scaleSize(18);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      sheetStyle={{
        minHeight: scaleSize(252),
        borderTopLeftRadius: scaleSize(20),
        borderTopRightRadius: scaleSize(20),
      }}>
      <View
        style={{
          minHeight: scaleSize(252),
          paddingTop: scaleSize(26),
          paddingHorizontal: scaleSize(24),
          paddingBottom: bottomPadding,
        }}>
        <View
          style={{
            position: 'relative',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(18),
              lineHeight: scaleSize(25),
              fontWeight: '600',
            }}>
            联系客服
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={{
              position: 'absolute',
              right: -scaleSize(4),
              top: -scaleSize(3),
              width: scaleSize(28),
              height: scaleSize(28),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <ContactSheetCloseIcon size={scaleSize(18)} />
          </Pressable>
        </View>

        <Text
          style={{
            marginTop: scaleSize(14),
            textAlign: 'center',
            color: '#666666',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(20),
          }}>
          工作日 9:00-18:00
        </Text>

        <View
          style={{
            marginTop: scaleSize(22),
            borderTopWidth: 1,
            borderTopColor: '#F0F0F0',
          }}>
          <ContactServiceActionRow
            icon={<ContactPhoneIcon size={scaleSize(18)} />}
            label={`拨打 ${CONTACT_SERVICE_PHONE} 咨询`}
            onPress={() => onSelectAction('phone')}
          />

          <ContactServiceActionRow
            icon={<ContactMailIcon size={scaleSize(18)} />}
            label={`发送邮件：${CONTACT_SERVICE_EMAIL}`}
            onPress={() => onSelectAction('email')}
            isLast
          />
        </View>
      </View>
    </BottomSheetModal>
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
  const { showToast } = useTransientToast();
  const loggedOutProfile = profile && !profile.isLoggedIn ? profile : null;
  const loggedInProfile = profile?.isLoggedIn ? profile : null;
  const showInitialPlaceholder = !profile && loading;
  const showLoggedOutState = Boolean(loggedOutProfile);
  const showLoggedInState = Boolean(loggedInProfile);
  const [contactSheetVisible, setContactSheetVisible] = useState(false);
  const pendingContactActionRef = useRef<ContactServiceAction | null>(null);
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

  const handleCloseContactSheet = () => {
    pendingContactActionRef.current = null;
    setContactSheetVisible(false);
  };

  const handleSelectContactAction = (action: ContactServiceAction) => {
    pendingContactActionRef.current = action;
    setContactSheetVisible(false);
  };

  const handleContactSheetAfterClose = () => {
    const nextAction = pendingContactActionRef.current;
    pendingContactActionRef.current = null;

    if (nextAction === 'phone') {
      showToast(`客服电话：${CONTACT_SERVICE_PHONE}`);
      return;
    }

    if (nextAction === 'email') {
      showToast(`客服邮箱：${CONTACT_SERVICE_EMAIL}`);
    }
  };

  return (
    <>
      <MinePageShell
        title=""
        headerVariant="none"
        bodyPaddingHorizontal={20}
        bodyPaddingTop={20}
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
            <MineAvatar size={scaleSize(76)} avatarUrl={loggedOutProfile?.avatarUrl} />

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
                paddingTop: scaleSize(8),
                paddingBottom: scaleSize(16),
                backgroundColor: 'transparent',
                paddingHorizontal: 0,
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <MineAvatar size={scaleSize(64)} avatarUrl={loggedInProfile?.avatarUrl} />

                <View
                  style={{
                    flex: 1,
                    marginLeft: scaleSize(14),
                  }}>
                  <Text
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(18),
                      lineHeight: scaleSize(24),
                      fontWeight: '700',
                    }}>
                    {loggedInProfile?.nickname}
                  </Text>

                  <Text
                    style={{
                      marginTop: scaleSize(4),
                      color: '#8F8F8F',
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(16),
                    }}>
                    ID：{loggedInProfile?.userId}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/mine-settings')}
                  style={{
                    width: scaleSize(32),
                    height: scaleSize(32),
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <MineSettingsIcon size={scaleSize(20)} />
                </Pressable>
              </View>
            </MineCard>

              <MineCard
              style={{
                marginTop: scaleSize(24),
                paddingHorizontal: scaleSize(15),
                paddingTop: scaleSize(14),
                paddingBottom: scaleSize(8),
                ...MINE_HOME_CARD_SURFACE,
              }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: scaleSize(10),
                }}>
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(18),
                    fontWeight: '500',
                  }}>
                  我的订单
                </Text>

                <Pressable
                  onPress={() => handleOpenOrders('all')}
                  style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text
                    style={{
                      color: '#8D8D8D',
                      fontSize: scaleSize(11),
                      lineHeight: scaleSize(15),
                    }}>
                    全部 {orderCounts.all}
                  </Text>
                  <Text
                    style={{
                      marginLeft: scaleSize(2),
                      color: '#B2B2B2',
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(15),
                    }}>
                    ›
                  </Text>
                </Pressable>
              </View>

              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingBottom: scaleSize(4),
                }}>
                {ORDER_STATUS_ITEMS.map((item) => (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    onPress={() => handleOpenOrders(item.key)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: scaleSize(6),
                    }}>
                    <View>
                      <item.icon size={scaleSize(22)} />
                      {orderCounts[item.key] > 0 ? (
                        <View
                          style={{
                            position: 'absolute',
                            top: scaleSize(-6),
                            right: scaleSize(-11),
                            minWidth: scaleSize(14),
                            height: scaleSize(14),
                            paddingHorizontal: scaleSize(4),
                            borderRadius: 999,
                            backgroundColor: '#FF4343',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}>
                          <Text
                            style={{
                              color: '#FFFFFF',
                              fontSize: scaleSize(8),
                              lineHeight: scaleSize(9),
                              fontWeight: '600',
                            }}>
                            {orderCounts[item.key]}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Text
                      style={{
                        marginTop: scaleSize(7),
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
                marginTop: scaleSize(12),
                paddingHorizontal: scaleSize(15),
                ...MINE_HOME_CARD_SURFACE,
              }}>
              <MineHomeListRow title="地址管理" onPress={() => router.push('/mine-addresses')} />
              <MineHomeListRow title="邀请好友" onPress={() => router.push('/mine-invite-friends')} />
              <MineHomeListRow title="联系客服" onPress={() => setContactSheetVisible(true)} />
              <MineHomeListRow title="优惠券" onPress={() => router.push('/mine-coupons')} isLast />
            </MineCard>
          </>
        ) : null}
      </MinePageShell>

      <ContactServiceSheet
        visible={contactSheetVisible}
        onClose={handleCloseContactSheet}
        onAfterClose={handleContactSheetAfterClose}
        onSelectAction={handleSelectContactAction}
      />
    </>
  );
}
