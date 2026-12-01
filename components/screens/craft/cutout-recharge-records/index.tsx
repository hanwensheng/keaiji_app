import { useId } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";

import IconVip from "@/assets/svgs/icon_vip.svg";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { useSafeRouterBack } from "@/hooks/use-safe-router-back";
import { useCutoutRechargeRecordsLogic } from "./index.logic";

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

function CutoutRecordBadge({ size }: { size: number }) {
  const gradientId = useId();
  const innerSize = Math.round(size * 0.55);
  const iconSize = Math.round(size * 0.4);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: "#18181B",
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
      }}
    >
      <Svg
        pointerEvents="none"
        width={size}
        height={size}
        viewBox="0 0 40 40"
        style={{ position: "absolute", inset: 0 }}
      >
        <Defs>
          <RadialGradient id={gradientId} cx="75%" cy="15%" rx="70%" ry="70%">
            <Stop offset="0" stopColor="#CAA44C" stopOpacity="0.15" />
            <Stop offset="0.55" stopColor="#CAA44C" stopOpacity="0.06" />
            <Stop offset="1" stopColor="#CAA44C" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="20" cy="20" r="20" fill={`url(#${gradientId})`} />
      </Svg>

      <View
        style={{
          width: innerSize,
          height: innerSize,
          borderRadius: innerSize / 2,
          backgroundColor: "rgba(218, 182, 106, 0.15)",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <IconVip width={iconSize} height={iconSize} />
      </View>
    </View>
  );
}

export function CutoutRechargeRecordsScreen() {
  const safeBack = useSafeRouterBack("/mine");
  const insets = useSafeAreaInsets();
  const { scaleSize: s } = useDesignScale();
  const bottom = useBottomSafeSpacing({ minimum: s(24), extra: s(4) });
  const {
    records,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    errorMessage,
    reload,
    refresh,
    loadMore,
  } = useCutoutRechargeRecordsLogic();

  const handleScroll = (offsetY: number, contentHeight: number, layoutHeight: number) => {
    if (loading || loadingMore || refreshing || !hasMore || !records.length) {
      return;
    }

    if (contentHeight - (offsetY + layoutHeight) > s(80)) {
      return;
    }

    void loadMore();
  };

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
          hitSlop={12}
          onPress={safeBack}
          style={{
            position: "absolute",
            left: s(20),
            width: s(20),
            height: s(20),
            alignItems: "flex-start",
            justifyContent: "center",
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
          充值记录
        </Text>
      </View>

      <ScrollView
        bounces
        alwaysBounceVertical
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor="#222222"
            colors={["#222222"]}
            title={refreshing ? "正在更新充值记录" : undefined}
            titleColor="#777777"
          />
        }
        scrollEventThrottle={16}
        onScroll={(event) => {
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
          handleScroll(contentOffset.y, contentSize.height, layoutMeasurement.height);
        }}
        contentContainerStyle={{
          paddingHorizontal: s(12),
          paddingTop: s(10),
          paddingBottom: bottom,
          flexGrow: 1,
        }}
      >
        {loading && records.length === 0 ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator size="small" color="#222222" />
          </View>
        ) : !loading && records.length === 0 && Boolean(errorMessage) ? (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: s(20),
            }}
          >
            <Text
              style={{
                fontSize: s(13),
                lineHeight: s(18),
                color: "rgba(0, 0, 0, 0.5)",
                textAlign: "center",
                includeFontPadding: false,
              }}
            >
              {errorMessage}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={reload}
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
              <Text
                style={{
                  fontSize: s(13),
                  color: "#FFFFFF",
                  fontWeight: "500",
                  includeFontPadding: false,
                }}
              >
                重新加载
              </Text>
            </Pressable>
          </View>
        ) : !loading && records.length === 0 ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Text
              style={{
                fontSize: s(14),
                lineHeight: s(20),
                color: "rgba(0, 0, 0, 0.5)",
                textAlign: "center",
                includeFontPadding: false,
              }}
            >
              暂无充值记录
            </Text>
          </View>
        ) : (
          <>
            {records.map((item) => (
              <View
                key={item.id}
                style={{
                  height: s(72),
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: s(12),
                  borderBottomWidth: 1,
                  borderBottomColor: "rgba(0, 0, 0, 0.1)",
                }}
              >
                <CutoutRecordBadge size={s(40)} />

                <View style={{ flex: 1, marginLeft: s(10), marginRight: s(12) }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: "#000000",
                      fontSize: s(12),
                      lineHeight: s(18),
                      fontWeight: "500",
                      includeFontPadding: false,
                    }}
                  >
                    {item.title}
                  </Text>
                  {item.timeText ? (
                    <Text
                      numberOfLines={1}
                      style={{
                        marginTop: s(4),
                        color: "rgba(0, 0, 0, 0.5)",
                        fontSize: s(12),
                        lineHeight: s(18),
                        fontWeight: "400",
                        includeFontPadding: false,
                      }}
                    >
                      {item.timeText}
                    </Text>
                  ) : null}
                </View>

                <Text
                  style={{
                    alignSelf: "flex-start",
                    marginTop: s(16),
                    color: "#000000",
                    fontSize: s(16),
                    lineHeight: s(22),
                    fontWeight: "700",
                    textAlign: "right",
                    includeFontPadding: false,
                  }}
                >
                  {item.amountLabel}
                </Text>
              </View>
            ))}

            {loadingMore && records.length > 0 ? (
              <View
                style={{
                  paddingTop: s(12),
                  paddingBottom: s(8),
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: s(8),
                }}
              >
                <ActivityIndicator size="small" color="#222222" />
                <Text
                  style={{
                    color: "#8A8A8A",
                    fontSize: s(12),
                    includeFontPadding: false,
                  }}
                >
                  加载中...
                </Text>
              </View>
            ) : null}

            {!loadingMore && !hasMore && records.length > 0 ? (
              <View
                style={{
                  paddingTop: s(14),
                  paddingBottom: s(8),
                  alignItems: "center",
                }}
              >
                <Text
                  style={{
                    color: "#B0B0B0",
                    fontSize: s(12),
                    includeFontPadding: false,
                  }}
                >
                  没有更多了
                </Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
