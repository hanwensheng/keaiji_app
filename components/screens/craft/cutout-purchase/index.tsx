import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import IconDp from "@/assets/svgs/icon_dp.svg";
import IconHint from "@/assets/svgs/icon_hint.svg";
import IconSd from "@/assets/svgs/icon_sd.svg";
import IconVip from "@/assets/svgs/icon_vip.svg";
import IconZs from "@/assets/svgs/icon_zs.svg";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { useCutoutPurchaseLogic } from "./index.logic";
import type { CutoutNoticeItem } from "./index.api";

function NavBackIcon({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 8 14" fill="none">
      <Path
        d="M7.66633 13.6604C7.22221 14.1132 6.50153 14.1132 6.0563 13.6604L0.33293 7.82114C-0.110977 7.36751 -0.110977 6.63198 0.33293 6.17924L6.0563 0.340229C6.50143 -0.11341 7.22215 -0.11341 7.66633 0.340229C8.11122 0.79322 8.11122 1.52857 7.66633 1.98233L2.74771 7.00023L7.66632 12.0175C8.11119 12.4712 8.11118 13.2066 7.66632 13.6605L7.66633 13.6604Z"
        fill="#1F1F1F"
      />
    </Svg>
  );
}

function SheetCloseIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M15.7131 14.3274C16.0956 14.71 16.0956 15.3304 15.7131 15.7129C15.5218 15.9042 15.271 16 15.0204 16C14.7698 16 14.519 15.9042 14.3277 15.7129L8.00012 9.38549L1.67252 15.7129C1.48123 15.9042 1.23042 16 0.979854 16C0.729288 16 0.478477 15.9042 0.287184 15.7129C-0.0954014 15.3304 -0.0954014 14.71 0.287184 14.3274L6.61454 7.99994L0.286939 1.67249C-0.0956463 1.28991 -0.0956463 0.669509 0.286939 0.286932C0.669524 -0.0956441 1.28994 -0.0956441 1.67252 0.286932L8.00012 6.61438L14.3275 0.287177C14.7101 -0.0953992 15.3305 -0.0953992 15.7131 0.287177C16.0956 0.669754 16.0956 1.29015 15.7131 1.67273L9.38546 8.00018L15.7131 14.3276V14.3274Z"
        fill="#1C1C1E"
      />
    </Svg>
  );
}

function RadioCheckedIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M8 0C12.4183 0 16 3.58172 16 8C16 12.4183 12.4183 16 8 16C3.58172 16 0 12.4183 0 8C0 3.58172 3.58172 0 8 0ZM11.4268 5.18066C11.3486 5.15979 11.2654 5.16062 11.1875 5.18262C11.1098 5.20464 11.039 5.24706 10.9834 5.30566L6.84863 9.44336C6.84119 9.45104 6.83211 9.45676 6.82227 9.46094C6.8124 9.46511 6.80173 9.46777 6.79102 9.46777C6.78038 9.46774 6.76956 9.46509 6.75977 9.46094C6.75005 9.45675 6.74075 9.45096 6.7334 9.44336L4.84668 7.55566C4.79819 7.50687 4.73974 7.4687 4.67578 7.44336C4.61185 7.41804 4.54333 7.40586 4.47461 7.4082C4.40591 7.41055 4.33841 7.42744 4.27637 7.45703C4.21433 7.48665 4.15929 7.52912 4.11426 7.58105C4.03306 7.68335 3.99224 7.81207 4.00098 7.94238C4.00976 8.07276 4.0669 8.19561 4.16113 8.28613L6.53125 10.7158C6.78114 10.9657 6.93838 10.7658 7.09082 10.6133L11.6738 6.03125C11.7206 5.98474 11.7579 5.92909 11.7832 5.86816C11.8085 5.80724 11.8213 5.74175 11.8213 5.67578C11.8195 5.56125 11.7794 5.45088 11.708 5.36133C11.6366 5.27185 11.538 5.20784 11.4268 5.18066Z"
        fill="#1C1C1E"
      />
    </Svg>
  );
}

function PackageBadgeIcon({ uri, size }: { uri?: string; size: number }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (!uri || failed) {
    return null;
  }

  return (
    <Image
      source={{ uri }}
      resizeMode="contain"
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
    />
  );
}

export function CutoutPurchaseScreen() {
  const {
    showRemainingCard,
    headerReady,
    remainingCutoutCount,
    status,
    errorMessage,
    reload,
    content,
    selected,
    selectedId,
    setSelectedId,
    noticesVisible,
    setNoticesVisible,
    paying,
    handleBack,
    handleOpenRechargeRecords,
    purchase,
  } = useCutoutPurchaseLogic();
  const { scaleSize: s } = useDesignScale();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bottom = useBottomSafeSpacing({ minimum: s(16), extra: s(4) });
  const noticesScrollMaxHeight = Math.max(s(220), Math.floor(windowHeight * 0.52));
  const [bannerLoadFailed, setBannerLoadFailed] = useState(false);
  const [bannerAspectRatio, setBannerAspectRatio] = useState<number>();
  const [bannerLoaded, setBannerLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setBannerLoadFailed(false);
    setBannerAspectRatio(undefined);
    setBannerLoaded(false);

    if (content.bannerUri) {
      Image.getSize(
        content.bannerUri,
        (width, height) => {
          if (!cancelled && width > 0 && height > 0) {
            setBannerAspectRatio(width / height);
          }
        },
        () => {}
      );
    }

    return () => {
      cancelled = true;
    };
  }, [content.bannerUri]);

  const maxBannerHeight = s(155);
  const bannerHeight = bannerAspectRatio
    ? Math.min(maxBannerHeight, windowWidth / bannerAspectRatio)
    : undefined;

  const noticeItems: CutoutNoticeItem[] =
    content.noticeItems.length > 0
      ? content.noticeItems
      : [{ kind: "paragraph", text: "暂无购买须知" }];

  const featureItems = [
    { key: "speed", label: "快速抠图", Icon: IconSd },
    { key: "quality", label: "高清输出", Icon: IconZs },
    { key: "security", label: "安全可靠", Icon: IconDp },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: "#F7F8FA", paddingTop: insets.top }}>
      <View
        style={{
          height: s(48),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回"
          disabled={paying}
          hitSlop={12}
          onPress={handleBack}
          style={{
            position: "absolute",
            left: s(20),
            width: s(20),
            height: s(20),
            alignItems: "flex-start",
            justifyContent: "center",
            opacity: paying ? 0.45 : 1,
          }}
        >
          <NavBackIcon width={s(8)} height={s(14)} />
        </Pressable>
        <Text
          style={{
            fontSize: s(18),
            lineHeight: s(22),
            fontWeight: "300",
            color: "#000000",
            includeFontPadding: false,
          }}
        >
          抠图权益
        </Text>
        {headerReady && showRemainingCard ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="充值记录"
            disabled={paying}
            hitSlop={10}
            onPress={handleOpenRechargeRecords}
            style={{
              position: "absolute",
              right: s(20),
              height: s(24),
              justifyContent: "center",
              opacity: paying ? 0.45 : 1,
            }}
          >
            <Text
              style={{
                fontSize: s(14),
                lineHeight: s(18),
                fontWeight: "300",
                color: "#000000",
                includeFontPadding: false,
              }}
            >
              充值记录
            </Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: s(16) }}
      >
        {headerReady ? (
          showRemainingCard ? (
            <View
              style={{
                marginHorizontal: s(20),
                marginTop: s(10),
                height: s(72),
                borderRadius: s(16),
                backgroundColor: "#18181B",
                overflow: "hidden",
                position: "relative",
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: s(20),
              }}
            >
              <Svg
                pointerEvents="none"
                width={s(200)}
                height={s(200)}
                viewBox="0 0 200 200"
                style={{ position: "absolute", right: s(-52), top: s(-96) }}
              >
                <Defs>
                  <RadialGradient id="cutout-purchase-vip-glow" cx="50%" cy="50%" rx="50%" ry="50%">
                    <Stop offset="0" stopColor="#CAA44C" stopOpacity="0.17" />
                    <Stop offset="0.45" stopColor="#CAA44C" stopOpacity="0.10" />
                    <Stop offset="0.75" stopColor="#CAA44C" stopOpacity="0.04" />
                    <Stop offset="1" stopColor="#CAA44C" stopOpacity="0" />
                  </RadialGradient>
                </Defs>
                <Circle cx="100" cy="100" r="100" fill="url(#cutout-purchase-vip-glow)" />
              </Svg>

              <View
                style={{
                  width: s(32),
                  height: s(32),
                  borderRadius: s(16),
                  backgroundColor: "rgba(218, 182, 106, 0.15)",
                  alignItems: "center",
                  justifyContent: "center",
                  marginRight: s(10),
                }}
              >
                <IconVip width={s(16)} height={s(16)} />
              </View>

              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  color: "rgba(255, 255, 255, 0.55)",
                  fontSize: s(13),
                  lineHeight: s(20),
                  includeFontPadding: false,
                }}
              >
                剩余抠图次数
              </Text>

              <View style={{ flexDirection: "row", alignItems: "baseline", gap: s(4) }}>
                <Text
                  style={{
                    color: "#DAB66A",
                    fontSize: s(26),
                    lineHeight: s(28),
                    fontWeight: "700",
                    includeFontPadding: false,
                  }}
                >
                  {remainingCutoutCount}
                </Text>
                <Text
                  style={{
                    color: "rgba(255, 255, 255, 0.55)",
                    fontSize: s(13),
                    lineHeight: s(18),
                    includeFontPadding: false,
                  }}
                >
                  次
                </Text>
              </View>
            </View>
          ) : content.bannerUri && !bannerLoadFailed ? (
            <View
              style={{
                width: "100%",
                height: bannerHeight ?? maxBannerHeight,
                maxHeight: maxBannerHeight,
                backgroundColor: bannerHeight || bannerLoaded ? "#F2F3F5" : "transparent",
                overflow: "hidden",
              }}
            >
              <Image
                source={{ uri: content.bannerUri }}
                resizeMode="cover"
                onLoad={(event) => {
                  const source = event.nativeEvent?.source;
                  if (source && source.width > 0 && source.height > 0) {
                    setBannerAspectRatio(source.width / source.height);
                  }
                  setBannerLoaded(true);
                }}
                onError={() => setBannerLoadFailed(true)}
                style={{
                  width: "100%",
                  height: "100%",
                  opacity: bannerHeight || bannerLoaded ? 1 : 0,
                }}
              />
            </View>
          ) : null
        ) : null}

        {status === "loading" ? (
          <View style={{ paddingVertical: s(64), alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator size="small" color="#262629" />
          </View>
        ) : status === "error" || content.packages.length === 0 ? (
          <View style={{ paddingVertical: s(56), paddingHorizontal: s(20), alignItems: "center" }}>
            <Text style={{ fontSize: s(13), color: "rgba(0, 0, 0, 0.5)", textAlign: "center" }}>
              {errorMessage || "暂无可用抠图套餐"}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void reload()}
              style={{
                marginTop: s(16),
                paddingHorizontal: s(20),
                height: s(36),
                borderRadius: s(18),
                backgroundColor: "#262629",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: s(13), color: "#FFFFFF", fontWeight: "500" }}>重新加载</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={{ paddingHorizontal: s(20), marginTop: showRemainingCard ? s(20) : s(12) }}>
              {content.packages.map((item) => {
                const isSelected = selectedId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    disabled={paying}
                    onPress={() => setSelectedId(item.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isSelected, disabled: paying }}
                    style={{
                      height: s(100),
                      marginBottom: s(12),
                      borderRadius: s(8),
                      borderWidth: 1,
                      borderColor: isSelected ? "#262629" : "#E7E7E7",
                      backgroundColor: isSelected ? "#FDFBFA" : "transparent",
                      overflow: "hidden",
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                  >
                    {item.badge ? (
                      <View
                        style={{
                          position: "absolute",
                          top: 0,
                          right: 0,
                          height: s(19),
                          backgroundColor: "#DAB66A",
                          borderBottomLeftRadius: s(8),
                          paddingHorizontal: s(8),
                          flexDirection: "row",
                          alignItems: "center",
                          gap: s(3),
                        }}
                      >
                        <PackageBadgeIcon uri={item.iconUri} size={s(11)} />
                        <Text
                          style={{
                            fontSize: s(10),
                            lineHeight: s(11),
                            fontWeight: "500",
                            color: "#000000",
                            includeFontPadding: false,
                          }}
                        >
                          {item.badge}
                        </Text>
                      </View>
                    ) : null}

                    <View
                      style={{
                        width: s(100),
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "baseline" }}>
                        <Text
                          style={{
                            fontSize: s(12),
                            lineHeight: s(14),
                            color: "#000000",
                            marginRight: s(2),
                            includeFontPadding: false,
                          }}
                        >
                          ¥
                        </Text>
                        <Text
                          style={{
                            fontSize: s(34),
                            lineHeight: s(36),
                            fontWeight: "600",
                            color: "#000000",
                            includeFontPadding: false,
                          }}
                        >
                          {item.priceLabel}
                        </Text>
                      </View>
                      <Text
                        style={{
                          marginTop: s(4),
                          fontSize: s(12),
                          lineHeight: s(14),
                          color: "#000000",
                          includeFontPadding: false,
                        }}
                      >
                        {item.count}次
                      </Text>
                    </View>

                    <View
                      style={{
                        width: 1,
                        height: s(35),
                        backgroundColor: "rgba(0, 0, 0, 0.1)",
                      }}
                    />

                    <Text
                      numberOfLines={2}
                      style={{
                        flex: 1,
                        marginLeft: s(20),
                        marginRight: s(12),
                        fontSize: s(12),
                        lineHeight: s(16),
                        color: "#000000",
                        includeFontPadding: false,
                      }}
                    >
                      {item.description}
                    </Text>

                    <View style={{ marginRight: s(20) }}>
                      {isSelected ? (
                        <RadioCheckedIcon size={s(16)} />
                      ) : (
                        <View
                          style={{
                            width: s(16),
                            height: s(16),
                            borderRadius: s(8),
                            borderWidth: 1,
                            borderColor: "rgba(0, 0, 0, 0.3)",
                          }}
                        />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={{
                marginTop: s(8),
                paddingHorizontal: s(24),
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              {featureItems.map((feature, index) => {
                const { Icon } = feature;
                return (
                  <View key={feature.key} style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
                    {index > 0 ? (
                      <View
                        style={{
                          width: 1,
                          height: s(38),
                          backgroundColor: "#E4E4E7",
                        }}
                      />
                    ) : null}
                    <View
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        gap: s(8),
                      }}
                    >
                      <Icon width={s(20)} height={s(20)} />
                      <Text
                        style={{
                          fontSize: s(12),
                          lineHeight: s(16.25),
                          color: "rgba(0, 0, 0, 0.5)",
                          includeFontPadding: false,
                        }}
                      >
                        {feature.label}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: s(20), paddingTop: s(12), paddingBottom: bottom }}>
        <View
          style={{
            alignSelf: "center",
            minWidth: s(275),
            maxWidth: s(279),
            height: s(29),
            backgroundColor: "#FDFBFA",
            borderTopLeftRadius: s(12),
            borderTopRightRadius: s(12),
            borderWidth: 0.5,
            borderBottomWidth: 0,
            borderColor: "#DAB66A",
            paddingHorizontal: s(11.5),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: s(4),
          }}
        >
          <IconHint width={s(16)} height={s(16)} />
          <Text
            numberOfLines={1}
            style={{
              flexShrink: 1,
              fontSize: s(11),
              lineHeight: s(16),
              color: "rgba(0, 0, 0, 0.52)",
              includeFontPadding: false,
            }}
          >
            虚拟权益一经购买并到账，原则上不支持退款。
          </Text>
        </View>

        <Pressable
          onPress={() => void purchase()}
          disabled={!selected || paying}
          accessibilityRole="button"
          accessibilityState={{ disabled: !selected || paying, busy: paying }}
          style={{
            height: s(56),
            borderRadius: s(28),
            backgroundColor: selected ? "#262629" : "rgba(38, 38, 41, 0.25)",
            opacity: paying ? 0.82 : 1,
            alignItems: "center",
            justifyContent: "center",
            shadowColor: "#000000",
            shadowOffset: { width: 0, height: s(10) },
            shadowOpacity: selected ? 0.14 : 0,
            shadowRadius: s(12),
            elevation: selected ? 6 : 0,
          }}
        >
          {paying ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: s(8) }}>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text
                style={{
                  color: "#FFFFFF",
                  fontSize: s(16),
                  lineHeight: s(18),
                  fontWeight: "700",
                  includeFontPadding: false,
                }}
              >
                支付中...
              </Text>
            </View>
          ) : (
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: s(16),
                lineHeight: s(18),
                fontWeight: "700",
                includeFontPadding: false,
              }}
            >
              {selected ? `立即购买 ¥${selected.priceLabel} （${selected.count}次）` : "立即购买"}
            </Text>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => setNoticesVisible(true)}
          style={{ alignItems: "center", marginTop: s(20) }}
        >
          <Text
            style={{
              color: "rgba(0, 0, 0, 0.5)",
              fontSize: s(12),
              lineHeight: s(14),
              includeFontPadding: false,
            }}
          >
            购买须知 &gt;
          </Text>
        </Pressable>
      </View>

      <BottomSheetModal
        visible={noticesVisible}
        onClose={() => setNoticesVisible(false)}
        overlayOpacity={0.5}
        sheetStyle={{
          backgroundColor: "#FFFFFF",
          borderTopLeftRadius: s(24),
          borderTopRightRadius: s(24),
        }}
      >
        <View
          style={{
            paddingHorizontal: s(20),
            paddingBottom: bottom,
          }}
        >
          <View
            style={{
              height: s(62),
              flexShrink: 0,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <Text
              style={{
                fontSize: s(16),
                lineHeight: s(22),
                fontWeight: "600",
                color: "#000000",
                includeFontPadding: false,
                textAlignVertical: "center",
              }}
            >
              购买须知
            </Text>
            <Pressable
              onPress={() => setNoticesVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="关闭购买须知"
              hitSlop={10}
              style={{
                width: s(24),
                height: s(24),
                alignItems: "flex-end",
                justifyContent: "center",
              }}
            >
              <SheetCloseIcon size={s(16)} />
            </Pressable>
          </View>

          <ScrollView
            style={{ maxHeight: noticesScrollMaxHeight, flexGrow: 0 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: s(8) }}
          >
            {noticeItems.map((item, i) => {
              const isLast = i === noticeItems.length - 1;
              const spacing = isLast ? 0 : s(14);

              if (item.kind === "paragraph") {
                return (
                  <Text
                    key={i}
                    style={{
                      color: "#000000",
                      fontSize: s(12),
                      lineHeight: s(18),
                      marginBottom: spacing,
                      includeFontPadding: false,
                    }}
                  >
                    {item.text}
                  </Text>
                );
              }

              const marker = item.kind === "ordered-item" ? `${item.index}.` : "•";
              return (
                <View
                  key={i}
                  style={{
                    flexDirection: "row",
                    alignItems: "flex-start",
                    paddingLeft: s(4),
                    marginBottom: spacing,
                  }}
                >
                  <Text
                    style={{
                      width: s(18),
                      color: "#000000",
                      fontSize: s(12),
                      lineHeight: s(18),
                      includeFontPadding: false,
                    }}
                  >
                    {marker}
                  </Text>
                  <Text
                    style={{
                      flex: 1,
                      fontSize: s(12),
                      lineHeight: s(18),
                      color: "rgba(0, 0, 0, 0.5)",
                      includeFontPadding: false,
                    }}
                  >
                    {item.lead ? (
                      <Text style={{ color: "#000000" }}>{item.lead}</Text>
                    ) : null}
                    {item.body}
                  </Text>
                </View>
              );
            })}
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            onPress={() => setNoticesVisible(false)}
            style={{
              marginTop: s(20),
              height: s(56),
              borderRadius: s(28),
              backgroundColor: "#262629",
              alignItems: "center",
              justifyContent: "center",
              shadowColor: "#000000",
              shadowOffset: { width: 0, height: s(10) },
              shadowOpacity: 0.14,
              shadowRadius: s(12),
              elevation: 6,
            }}
          >
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: s(16),
                lineHeight: s(18),
                fontWeight: "700",
                includeFontPadding: false,
              }}
            >
              我知道了
            </Text>
          </Pressable>
        </View>
      </BottomSheetModal>
    </View>
  );
}
