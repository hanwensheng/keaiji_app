import { useEffect, useState } from "react";
import { Animated, Easing, Image, Pressable, Text, View } from "react-native";

import IconCutoutLoading from "@/assets/svgs/icon_cutout_loading.svg";
import IconCutoutSuccess from "@/assets/svgs/icon_cutout_success.svg";
import IconSheetClose from "@/assets/svgs/icon_sheet_close.svg";
import IconSheetConfirm from "@/assets/svgs/icon_sheet_confirm.svg";
import { DiyFineCutoutFailedIcon } from "@/components/diy-editor/diy-editor-icons";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import type { SelectedImageCutoutState } from "../index.type";

function CutoutLoadingSpinner({ size }: { size: number }) {
  const [spinValue] = useState(() => new Animated.Value(0));

  useEffect(() => {
    spinValue.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spinValue, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [spinValue]);

  const rotate = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
      <IconCutoutLoading width={size} height={size} />
    </Animated.View>
  );
}

export function DiySelectedImageCutoutDialog({
  state,
  remainingCount,
  onDone,
  onConfirm,
}: {
  state: SelectedImageCutoutState | null;
  remainingCount: number;
  onDone: () => void;
  onConfirm: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const bottom = useBottomSafeSpacing({
    minimum: scaleSize(16),
    extra: scaleSize(4),
  });
  const [cachedState, setCachedState] = useState<SelectedImageCutoutState | null>(state);

  useEffect(() => {
    if (state) {
      setCachedState(state);
    }
  }, [state]);

  const activeState = state ?? cachedState;
  const processing = activeState?.status === "processing";
  const success = activeState?.status === "success";
  const failure = activeState?.status === "failure";

  return (
    <BottomSheetModal
      visible={Boolean(state)}
      onClose={processing ? undefined : onDone}
      onAfterClose={() => setCachedState(null)}
      closeOnOverlayPress={false}
      overlayOpacity={0.5}
      sheetStyle={{
        backgroundColor: "#FFFFFF",
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
      }}
    >
      <View
        style={{
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottom,
          minHeight: scaleSize(543) + bottom,
        }}
      >
        <View
          style={{
            height: scaleSize(62),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{
              color: "#000000",
              fontSize: scaleSize(16),
              lineHeight: scaleSize(22),
              fontWeight: "600",
              includeFontPadding: false,
            }}
          >
            抠图
          </Text>
          {failure ? (
            <Pressable
              disabled={!state}
              onPress={onDone}
              accessibilityRole="button"
              accessibilityLabel="关闭抠图弹窗"
              hitSlop={10}
            >
              <IconSheetClose width={scaleSize(22)} height={scaleSize(22)} />
            </Pressable>
          ) : null}
        </View>

        <View
          style={{
            width: "100%",
            aspectRatio: 1,
            borderWidth: 1,
            borderColor: "#8F96A1",
            borderRadius: scaleSize(8),
            overflow: "hidden",
            backgroundColor: "#F2F4F5",
          }}
        >
          {success ? (
            <View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
              {Array.from({ length: 16 }, (_, row) => (
                <View key={row} style={{ flex: 1, flexDirection: "row" }}>
                  {Array.from({ length: 16 }, (_, column) => (
                    <View
                      key={column}
                      style={{
                        flex: 1,
                        backgroundColor:
                          (row + column) % 2 ? "#FFFFFF" : "#E0E0E0",
                      }}
                    />
                  ))}
                </View>
              ))}
            </View>
          ) : null}
          {activeState?.sourceUri ? (
            <Image
              source={{ uri: activeState.resultUri ?? activeState.sourceUri }}
              resizeMode="contain"
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
        </View>

        <View
          style={{
            marginTop: scaleSize(20),
            flexDirection: "row",
            gap: scaleSize(10),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {processing ? (
            <CutoutLoadingSpinner size={scaleSize(24)} />
          ) : success ? (
            <IconCutoutSuccess width={scaleSize(24)} height={scaleSize(24)} />
          ) : failure ? (
            <DiyFineCutoutFailedIcon size={scaleSize(20)} />
          ) : null}
          <Text
            style={{
              color: "#222222",
              fontSize: scaleSize(16),
              lineHeight: scaleSize(20),
              fontWeight: "600",
              includeFontPadding: false,
            }}
          >
            {processing ? "抠图中..." : success ? "抠图完成" : failure ? "抠图失败" : ""}
          </Text>
        </View>

        {success ? (
          <Text
            style={{
              color: "rgba(0, 0, 0, 0.5)",
              fontSize: scaleSize(12),
              lineHeight: scaleSize(18),
              fontWeight: "400",
              textAlign: "center",
              marginTop: scaleSize(10),
              includeFontPadding: false,
            }}
          >{`次数-1，剩余次数${remainingCount}\n（抠图已完成，不使用本图次数不予归还）`}</Text>
        ) : null}

        {failure && activeState?.message ? (
          <Text
            style={{
              color: "rgba(0, 0, 0, 0.5)",
              fontSize: scaleSize(12),
              lineHeight: scaleSize(18),
              textAlign: "center",
              marginTop: scaleSize(8),
              includeFontPadding: false,
            }}
          >
            {activeState.message}
          </Text>
        ) : null}

        {!processing ? (
          <View
            style={{
              marginTop: "auto",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: scaleSize(14),
              paddingHorizontal: scaleSize(4),
            }}
          >
            <Pressable
              disabled={!state}
              accessibilityRole="button"
              accessibilityLabel="取消抠图结果"
              hitSlop={10}
              onPress={onDone}
              style={{
                width: scaleSize(42),
                height: scaleSize(42),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <IconSheetClose width={scaleSize(34)} height={scaleSize(34)} />
            </Pressable>
            {success ? (
              <Pressable
                disabled={!state}
                accessibilityRole="button"
                accessibilityLabel="确认抠图结果"
                hitSlop={10}
                onPress={onConfirm}
                style={{
                  width: scaleSize(42),
                  height: scaleSize(42),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <IconSheetConfirm width={scaleSize(34)} height={scaleSize(34)} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </BottomSheetModal>
  );
}
