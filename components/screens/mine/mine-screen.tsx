import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { Image, Pressable, Text, View } from "react-native";

import {
  ContactServiceSheet,
  MINE_AVATAR_PLACEHOLDER_SOURCE,
  MineChevronIcon,
  MineCompletedOrderIcon,
  MinePendingPaymentIcon,
  MinePendingReceiveIcon,
  MinePendingShipmentIcon,
  MineSettingsIcon,
  MineCard,
  MinePageShell,
  MinePrimaryButton,
} from "@/components/mine";
import { useAccountProfile } from "@/features/account";
import {
  DEFAULT_SERVICE_EMAIL,
  DEFAULT_SERVICE_PHONE,
  loadGeneralSetting,
} from "@/features/general-setting";
import {
  getDisplayOrderStatus,
  useOrderStatusClock,
  useOrders,
  type OrderTabKey,
} from "@/features/order";
import { useCurrentRouteReturnTo } from "@/hooks/use-current-route-return-to";
import { useDesignScale } from "@/hooks/use-design-scale";

const ORDER_STATUS_ITEMS = [
  { key: "pending-payment", label: "待付款", icon: MinePendingPaymentIcon },
  { key: "pending-shipment", label: "待发货", icon: MinePendingShipmentIcon },
  { key: "pending-receive", label: "待收货", icon: MinePendingReceiveIcon },
  { key: "completed", label: "已完成", icon: MineCompletedOrderIcon },
] as const;
const MINE_HOME_CARD_RADIUS = 16;
const MINE_ORDER_STATUS_ICON_SIZE = 28;
const MINE_ORDER_CARD_HORIZONTAL_PADDING = 20;
const MINE_ORDER_CARD_TOP_PADDING = 18;
const MINE_ORDER_CARD_BOTTOM_PADDING = 14;
const MINE_ORDER_CARD_HEADER_GAP = 14;
const MINE_ORDER_STATUS_LABEL_GAP = 8;
const MINE_ORDER_STATUS_TOUCH_HEIGHT = 64;

function MineHomeListRow({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        height: scaleSize(51),
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      <Text
        style={{
          flex: 1,
          color: "#222222",
          fontSize: scaleSize(13),
          fontWeight: "400",
        }}
      >
        {title}
      </Text>
      <MineChevronIcon size={scaleSize(14)} color="#222222" />
    </Pressable>
  );
}

function MineAvatar({ size, avatarUrl }: { size: number; avatarUrl?: string }) {
  const imageSize = size * 1.08;
  const normalizedAvatarUrl = avatarUrl?.trim();
  const [hasAvatarLoadError, setHasAvatarLoadError] = useState(false);
  const [hasAvatarLoaded, setHasAvatarLoaded] = useState(false);

  useEffect(() => {
    setHasAvatarLoadError(false);
    setHasAvatarLoaded(false);
  }, [normalizedAvatarUrl]);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        backgroundColor: "#FFFFFF",
      }}
    >
      <Image
        source={MINE_AVATAR_PLACEHOLDER_SOURCE}
        style={{
          width: imageSize,
          height: imageSize,
          marginLeft: (size - imageSize) / 2,
          marginTop: (size - imageSize) / 2,
          borderRadius: imageSize / 2,
        }}
        resizeMode="cover"
      />
      {normalizedAvatarUrl && !hasAvatarLoadError ? (
        <Image
          source={{ uri: normalizedAvatarUrl }}
          style={{
            position: "absolute",
            width: imageSize,
            height: imageSize,
            left: (size - imageSize) / 2,
            top: (size - imageSize) / 2,
            borderRadius: imageSize / 2,
            opacity: hasAvatarLoaded ? 1 : 0,
          }}
          resizeMode="cover"
          onLoad={() => setHasAvatarLoaded(true)}
          onError={() => {
            setHasAvatarLoadError(true);
            setHasAvatarLoaded(false);
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * “我的”首页。
 */
export function MineScreen() {
  const router = useRouter();
  const currentReturnTo = useCurrentRouteReturnTo();
  const { scaleSize } = useDesignScale();
  const { profile, loading } = useAccountProfile();
  const { orders } = useOrders();
  useOrderStatusClock(
    orders.some((order) => order.status === "pending-payment"),
  );
  const mineHomeCardSurface = {
    borderRadius: scaleSize(MINE_HOME_CARD_RADIUS),
    overflow: "hidden" as const,
  };
  const loggedOutProfile = profile && !profile.isLoggedIn ? profile : null;
  const loggedInProfile = profile?.isLoggedIn ? profile : null;
  const showInitialPlaceholder = !profile && loading;
  const showLoggedOutState = Boolean(loggedOutProfile);
  const showLoggedInState = Boolean(loggedInProfile);
  const [contactSheetVisible, setContactSheetVisible] = useState(false);
  const [servicePhone, setServicePhone] = useState(DEFAULT_SERVICE_PHONE);
  const orderCounts: Record<OrderTabKey, number> = {
    all: orders.length,
    "pending-payment": orders.filter(
      (order) => getDisplayOrderStatus(order) === "pending-payment",
    ).length,
    "pending-shipment": orders.filter(
      (order) => getDisplayOrderStatus(order) === "pending-shipment",
    ).length,
    "pending-receive": orders.filter(
      (order) => getDisplayOrderStatus(order) === "pending-receive",
    ).length,
    completed: orders.filter(
      (order) => getDisplayOrderStatus(order) === "completed",
    ).length,
  };

  const handleOpenOrders = (
    tab?: (typeof ORDER_STATUS_ITEMS)[number]["key"] | "all",
  ) => {
    if (!loggedInProfile) {
      router.replace({
        pathname: "/mine-login",
        params: {
          returnTo: currentReturnTo || "/mine",
        },
      });
      return;
    }

    if (!tab || tab === "all") {
      router.push("/mine-orders");
      return;
    }

    router.push({
      pathname: "/mine-orders",
      params: {
        tab,
      },
    });
  };

  useEffect(() => {
    let cancelled = false;

    const hydrateGeneralSetting = async () => {
      try {
        const setting = await loadGeneralSetting();

        if (!cancelled && setting.servicePhone) {
          setServicePhone(setting.servicePhone);
        }
      } catch {
        if (!cancelled) {
          setServicePhone(DEFAULT_SERVICE_PHONE);
        }
      }
    };

    void hydrateGeneralSetting();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <MinePageShell
        title=""
        headerVariant="none"
        bodyPaddingHorizontal={20}
        bodyPaddingTop={40}
        showBack={false}
      >
        {showInitialPlaceholder ? (
          <MineCard
            style={{
              paddingTop: scaleSize(28),
              paddingBottom: scaleSize(28),
              alignItems: "center",
            }}
          >
            <Text
              style={{
                color: "#999999",
                fontSize: scaleSize(14),
              }}
            >
              正在读取账号信息...
            </Text>
          </MineCard>
        ) : null}

        {showLoggedOutState ? (
          <MineCard
            style={{
              paddingTop: scaleSize(32),
              paddingBottom: scaleSize(28),
              alignItems: "center",
            }}
          >
            <MineAvatar size={scaleSize(76)} />

            <Text
              style={{
                marginTop: scaleSize(20),
                color: "#222222",
                fontSize: scaleSize(22),
                fontWeight: "700",
              }}
            >
              登录后查看完整账号信息
            </Text>

            <Text
              style={{
                marginTop: scaleSize(10),
                color: "#9B9B9B",
                fontSize: scaleSize(14),
                textAlign: "center",
              }}
            >
              优惠券、地址管理、账号安全和帮助反馈都会在这里统一管理。
            </Text>

            <View
              style={{
                width: "100%",
                marginTop: scaleSize(24),
              }}
            >
              <MinePrimaryButton
                label="去登录"
                onPress={() =>
                  router.replace({
                    pathname: "/mine-login",
                    params: {
                      returnTo: currentReturnTo || "/mine",
                    },
                  })
                }
              />
            </View>
          </MineCard>
        ) : null}

        {showLoggedInState ? (
          <>
            <View
              style={{
                height: scaleSize(72),
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <MineAvatar
                size={scaleSize(72)}
                avatarUrl={loggedInProfile?.avatarUrl}
              />

              <View
                style={{
                  flex: 1,
                  marginLeft: scaleSize(20),
                }}
              >
                <Text
                  style={{
                    color: "#222222",
                    fontSize: scaleSize(18),
                    fontWeight: "700",
                  }}
                >
                  {loggedInProfile?.nickname}
                </Text>

                <Text
                  style={{
                    marginTop: scaleSize(4),
                    color: "#666666",
                    fontSize: scaleSize(12),
                  }}
                >
                  ID：{loggedInProfile?.userId}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/mine-settings")}
                style={{
                  width: scaleSize(32),
                  height: scaleSize(32),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <MineSettingsIcon size={scaleSize(20)} />
              </Pressable>
            </View>

            <MineCard
              style={{
                marginTop: scaleSize(40),
                paddingHorizontal: scaleSize(
                  MINE_ORDER_CARD_HORIZONTAL_PADDING,
                ),
                paddingTop: scaleSize(MINE_ORDER_CARD_TOP_PADDING),
                paddingBottom: scaleSize(MINE_ORDER_CARD_BOTTOM_PADDING),
                ...mineHomeCardSurface,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: scaleSize(MINE_ORDER_CARD_HEADER_GAP),
                }}
              >
                <Text
                  style={{
                    color: "#222222",
                    fontSize: scaleSize(13),
                    fontWeight: "400",
                  }}
                >
                  我的订单
                </Text>

                <Pressable
                  onPress={() => handleOpenOrders("all")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingLeft: scaleSize(8),
                    marginRight: scaleSize(-1),
                  }}
                >
                  <Text
                    style={{
                      color: "#666666",
                      fontSize: scaleSize(12),
                    }}
                  >
                    全部
                  </Text>
                  <View
                    style={{
                      marginLeft: scaleSize(4),
                      height: scaleSize(12),
                      justifyContent: "center",
                    }}
                  >
                    <MineChevronIcon size={scaleSize(14)} color="#666666" />
                  </View>
                </Pressable>
              </View>

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-around",
                }}
              >
                {ORDER_STATUS_ITEMS.map((item) => (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    onPress={() => handleOpenOrders(item.key)}
                    style={{
                      // flex: 1,
                      alignItems: "center",
                      minHeight: scaleSize(MINE_ORDER_STATUS_TOUCH_HEIGHT),
                      // justifyContent: "space-between",
                      // paddingTop: scaleSize(2),
                      paddingLeft: scaleSize(2),
                      paddingRight: scaleSize(2),
                    }}
                  >
                    <View>
                      <item.icon
                        size={scaleSize(MINE_ORDER_STATUS_ICON_SIZE)}
                      />
                      {orderCounts[item.key] > 0 ? (
                        <View
                          style={{
                            position: "absolute",
                            top: scaleSize(-7),
                            right: scaleSize(-7),
                            minWidth: scaleSize(14),
                            height: scaleSize(14),
                            paddingHorizontal: scaleSize(4),
                            borderRadius: 999,
                            backgroundColor: "#FF4343",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Text
                            style={{
                              color: "#FFFFFF",
                              fontSize: scaleSize(8),
                              fontWeight: "600",
                            }}
                          >
                            {orderCounts[item.key]}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Text
                      style={{
                        marginTop: scaleSize(MINE_ORDER_STATUS_LABEL_GAP),
                        color: "#222222",
                        fontSize: scaleSize(12),
                      }}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </MineCard>

            <MineCard
              style={{
                marginTop: scaleSize(12),
                // height: scaleSize(174),
                paddingHorizontal: scaleSize(17),
                paddingTop: scaleSize(10),
                paddingBottom: scaleSize(11),
                ...mineHomeCardSurface,
              }}
            >
              <MineHomeListRow
                title="地址管理"
                onPress={() => router.push("/mine-addresses")}
              />
              <MineHomeListRow
                title="联系客服"
                onPress={() => setContactSheetVisible(true)}
              />
              {/* <MineHomeListRow title="优惠券" onPress={() => router.push('/mine-coupons')} /> */}
            </MineCard>
          </>
        ) : null}
      </MinePageShell>

      <ContactServiceSheet
        visible={contactSheetVisible}
        servicePhone={servicePhone}
        serviceEmail={DEFAULT_SERVICE_EMAIL}
        onClose={() => setContactSheetVisible(false)}
      />
    </>
  );
}
