import { type FC, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { Image, Pressable, Text, View } from "react-native";
import Svg, { Circle, Defs, RadialGradient, Stop, type SvgProps } from "react-native-svg";

import IconDfh from "@/assets/svgs/icon_dfh.svg";
import IconDsh from "@/assets/svgs/icon_dsh.svg";
import IconDz from "@/assets/svgs/icon_dz.svg";
import IconDzf from "@/assets/svgs/icon_dzf.svg";
import IconKf from "@/assets/svgs/icon_kf.svg";
import IconRight from "@/assets/svgs/icon_right.svg";
import IconVip from "@/assets/svgs/icon_vip.svg";
import IconYwc from "@/assets/svgs/icon_ywc.svg";
import {
  ContactServiceSheet,
  MINE_AVATAR_PLACEHOLDER_SOURCE,
  MineChevronIcon,
  MineSettingsIcon,
  MineCard,
  MinePageShell,
  MinePrimaryButton,
} from "@/components/mine";
import { useAccountProfile } from "@/features/account";
import {
  getCutoutCount,
  subscribeCutoutCount,
  syncCutoutCount,
} from "@/features/diy/cutout-session";
import {
  DEFAULT_SERVICE_EMAIL,
  DEFAULT_SERVICE_PHONE,
  loadGeneralSetting,
} from "@/features/general-setting";
import { useOrderStatusCounts } from "@/features/order";
import { useCurrentRouteReturnTo } from "@/hooks/use-current-route-return-to";
import { useDesignScale } from "@/hooks/use-design-scale";

const ORDER_STATUS_ITEMS = [
  { key: "pending-payment", label: "待支付", Icon: IconDzf },
  { key: "pending-shipment", label: "待发货", Icon: IconDfh },
  { key: "pending-receive", label: "待收货", Icon: IconDsh },
  { key: "completed", label: "已完成", Icon: IconYwc },
] as const;
const MINE_HOME_CARD_RADIUS = 16;

function MineHomeListRow({
  title,
  Icon,
  showDivider = false,
  onPress,
}: {
  title: string;
  Icon: FC<SvgProps>;
  showDivider?: boolean;
  onPress: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        height: scaleSize(60),
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: scaleSize(12),
      }}
    >
      <View
        style={{
          width: scaleSize(36),
          height: scaleSize(36),
          borderRadius: scaleSize(18),
          backgroundColor: "rgba(201, 154, 70, 0.1)",
          alignItems: "center",
          justifyContent: "center",
          marginRight: scaleSize(10),
        }}
      >
        <Icon width={scaleSize(16)} height={scaleSize(16)} />
      </View>

      <View
        style={{
          flex: 1,
          height: "100%",
          flexDirection: "row",
          alignItems: "center",
          paddingRight: scaleSize(18),
          borderBottomWidth: showDivider ? 1 : 0,
          borderBottomColor: "rgba(0, 0, 0, 0.05)",
        }}
      >
        <Text
          style={{
            flex: 1,
            color: "#000000",
            fontSize: scaleSize(12),
            lineHeight: scaleSize(18),
            fontWeight: "400",
            includeFontPadding: false,
          }}
        >
          {title}
        </Text>
        <MineChevronIcon
          size={scaleSize(15)}
          color="rgba(28, 28, 30, 0.3)"
        />
      </View>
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
  // 角标走独立计数接口，不再为此请求整个订单列表。
  // 「我的」页不展示任何倒计时，因此不需要订单状态时钟（原实现会让整页每秒重渲染一次）。
  const orderCounts = useOrderStatusCounts();
  const mineHomeCardSurface = {
    borderRadius: scaleSize(MINE_HOME_CARD_RADIUS),
    overflow: "hidden" as const,
  };
  const loggedOutProfile = profile && !profile.isLoggedIn ? profile : null;
  const loggedInProfile = profile?.isLoggedIn ? profile : null;
  const showInitialPlaceholder = !profile && loading;
  const showLoggedOutState = Boolean(loggedOutProfile);
  const showLoggedInState = Boolean(loggedInProfile);
  const isLoggedIn = Boolean(loggedInProfile);
  const [contactSheetVisible, setContactSheetVisible] = useState(false);
  const [servicePhone, setServicePhone] = useState(DEFAULT_SERVICE_PHONE);
  const remainingCutoutCount = useSyncExternalStore(
    subscribeCutoutCount,
    getCutoutCount,
    getCutoutCount,
  );
  const hasCutoutCredits = remainingCutoutCount > 0;
  const awaitingCutoutPurchaseReturnRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!isLoggedIn) {
        return;
      }
      const returnedFromPurchase = awaitingCutoutPurchaseReturnRef.current;
      awaitingCutoutPurchaseReturnRef.current = false;
      void syncCutoutCount(returnedFromPurchase ? { force: true } : undefined);
    }, [isLoggedIn]),
  );

  const handleOpenCutoutPurchase = () => {
    awaitingCutoutPurchaseReturnRef.current = true;
    router.push({
      pathname: "/cutout-purchase",
      params: { source: "mine" },
    } as Href);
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
        backgroundColor="#F7F8FA"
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
                  marginLeft: scaleSize(16),
                }}
              >
                <Text
                  style={{
                    color: "#222222",
                    fontSize: scaleSize(20),
                    lineHeight: scaleSize(24),
                    fontWeight: "500",
                    includeFontPadding: false,
                  }}
                >
                  {loggedInProfile?.nickname}
                </Text>

                <Text
                  style={{
                    marginTop: scaleSize(10),
                    color: "#666666",
                    fontSize: scaleSize(12),
                    lineHeight: scaleSize(16),
                    includeFontPadding: false,
                  }}
                >
                  ID : {loggedInProfile?.userId}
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

            <Pressable
              onPress={handleOpenCutoutPurchase}
              accessibilityRole="button"
              accessibilityLabel={
                hasCutoutCredits ? "抠图权益详情" : "立即充值抠图权益"
              }
              style={{
                marginTop: scaleSize(20),
                borderRadius: scaleSize(16),
                backgroundColor: "#18181B",
                overflow: "hidden",
                position: "relative",
              }}
            >
              <Svg
                pointerEvents="none"
                width={scaleSize(220)}
                height={scaleSize(220)}
                viewBox="0 0 220 220"
                style={{
                  position: "absolute",
                  right: scaleSize(-74),
                  top: scaleSize(-84),
                }}
              >
                <Defs>
                  <RadialGradient
                    id="mine-cutout-vip-glow"
                    cx="50%"
                    cy="50%"
                    rx="50%"
                    ry="50%"
                  >
                    <Stop offset="0" stopColor="#CAA44C" stopOpacity="0.28" />
                    <Stop
                      offset="0.45"
                      stopColor="#CAA44C"
                      stopOpacity="0.16"
                    />
                    <Stop
                      offset="0.75"
                      stopColor="#CAA44C"
                      stopOpacity="0.06"
                    />
                    <Stop offset="1" stopColor="#CAA44C" stopOpacity="0" />
                  </RadialGradient>
                </Defs>
                <Circle
                  cx="110"
                  cy="110"
                  r="110"
                  fill="url(#mine-cutout-vip-glow)"
                />
              </Svg>

              <View
                style={{
                  height: scaleSize(76),
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: scaleSize(20),
                }}
              >
                <View
                  style={{
                    width: scaleSize(32),
                    height: scaleSize(32),
                    borderRadius: scaleSize(16),
                    backgroundColor: "rgba(218, 182, 106, 0.15)",
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: scaleSize(8),
                  }}
                >
                  <IconVip width={scaleSize(16)} height={scaleSize(16)} />
                </View>

                <View style={{ flex: 1, marginRight: scaleSize(8) }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: "#FFFFFF",
                      fontSize: scaleSize(15),
                      lineHeight: scaleSize(19),
                      fontWeight: "700",
                      includeFontPadding: false,
                    }}
                  >
                    轻松抠图 更便捷
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: hasCutoutCredits
                        ? "rgba(255, 255, 255, 0.31)"
                        : "rgba(255, 255, 255, 0.5)",
                      fontSize: scaleSize(11),
                      lineHeight: scaleSize(14),
                      fontWeight: "400",
                      marginTop: scaleSize(3),
                      includeFontPadding: false,
                    }}
                  >
                    开通即享-智能抠图权益
                  </Text>
                </View>

                <View
                  style={{
                    height: scaleSize(36),
                    borderRadius: scaleSize(18),
                    backgroundColor: "#DAB66A",
                    paddingLeft: scaleSize(16),
                    paddingRight: scaleSize(12),
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: scaleSize(4),
                    minWidth: hasCutoutCredits ? undefined : scaleSize(96),
                    flexShrink: 0,
                  }}
                >
                  <Text
                    style={{
                      color: "#18181B",
                      fontSize: scaleSize(13),
                      lineHeight: scaleSize(16.25),
                      fontWeight: "500",
                      includeFontPadding: false,
                    }}
                  >
                    {hasCutoutCredits ? "详情" : "立即充值"}
                  </Text>
                  <IconRight width={scaleSize(12)} height={scaleSize(12)} />
                </View>
              </View>

              {hasCutoutCredits ? (
                <>
                  <View
                    style={{
                      marginHorizontal: scaleSize(20),
                      height: 0.5,
                      backgroundColor: "rgba(255, 255, 255, 0.16)",
                    }}
                  />
                  <View
                    style={{
                      height: scaleSize(55),
                      paddingHorizontal: scaleSize(20),
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text
                      style={{
                        color: "rgba(255, 255, 255, 0.55)",
                        fontSize: scaleSize(13),
                        lineHeight: scaleSize(20),
                        includeFontPadding: false,
                      }}
                    >
                      剩余抠图次数
                    </Text>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "baseline",
                        gap: scaleSize(4),
                      }}
                    >
                      <Text
                        style={{
                          color: "#DAB66A",
                          fontSize: scaleSize(26),
                          lineHeight: scaleSize(28),
                          fontWeight: "700",
                          includeFontPadding: false,
                        }}
                      >
                        {remainingCutoutCount}
                      </Text>
                      <Text
                        style={{
                          color: "rgba(255, 255, 255, 0.55)",
                          fontSize: scaleSize(13),
                          lineHeight: scaleSize(18),
                          includeFontPadding: false,
                        }}
                      >
                        次
                      </Text>
                    </View>
                  </View>
                </>
              ) : null}
            </Pressable>

            <MineCard
              style={{
                marginTop: scaleSize(20),
                paddingHorizontal: scaleSize(12),
                paddingTop: scaleSize(12),
                paddingBottom: scaleSize(14),
                ...mineHomeCardSurface,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text
                  style={{
                    color: "#000000",
                    fontSize: scaleSize(14),
                    lineHeight: scaleSize(22),
                    fontWeight: "400",
                    includeFontPadding: false,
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
                  }}
                >
                  <Text
                    style={{
                      color: "rgba(0, 0, 0, 0.5)",
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(22),
                      includeFontPadding: false,
                    }}
                  >
                    全部
                  </Text>
                  <View
                    style={{
                      marginLeft: scaleSize(4),
                      justifyContent: "center",
                    }}
                  >
                    <MineChevronIcon
                      size={scaleSize(14)}
                      color="rgba(28, 28, 30, 0.5)"
                    />
                  </View>
                </Pressable>
              </View>

              <View
                style={{
                  marginTop: scaleSize(12),
                  flexDirection: "row",
                  justifyContent: "space-around",
                }}
              >
                {ORDER_STATUS_ITEMS.map((item) => {
                  const { Icon } = item;
                  return (
                    <Pressable
                      key={item.key}
                      accessibilityRole="button"
                      onPress={() => handleOpenOrders(item.key)}
                      style={{
                        flex: 1,
                        alignItems: "center",
                        paddingVertical: scaleSize(2),
                      }}
                    >
                      <View>
                        <Icon width={scaleSize(24)} height={scaleSize(24)} />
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
                          marginTop: scaleSize(8),
                          color: "rgba(0, 0, 0, 0.7)",
                          fontSize: scaleSize(11),
                          lineHeight: scaleSize(16),
                          includeFontPadding: false,
                        }}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </MineCard>

            <MineCard
              style={{
                marginTop: scaleSize(20),
                paddingHorizontal: 0,
                paddingTop: 0,
                paddingBottom: 0,
                ...mineHomeCardSurface,
              }}
            >
              <MineHomeListRow
                title="地址管理"
                Icon={IconDz}
                showDivider
                onPress={() => router.push("/mine-addresses")}
              />
              <MineHomeListRow
                title="联系客服"
                Icon={IconKf}
                showDivider={false}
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
