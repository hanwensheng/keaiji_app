import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { SheetAction } from "@/components/diy-editor/sheet-action";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import type { SelectedImageCutoutState } from "../index.type";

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
    minimum: scaleSize(20),
    iosExtra: scaleSize(16),
  });
  const processing = state?.status === "processing";
  const success = state?.status === "success";
  return (
    <BottomSheetModal
      visible={Boolean(state)}
      onClose={processing ? undefined : onDone}
      closeOnOverlayPress={false}
      overlayOpacity={0.48}
      sheetStyle={{
        backgroundColor: "#fff",
        borderTopLeftRadius: scaleSize(18),
        borderTopRightRadius: scaleSize(18),
      }}
    >
      <View
        style={{
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottom,
          minHeight: scaleSize(570),
        }}
      >
        <View
          style={{
            height: scaleSize(60),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{
              color: "#1C1C1E",
              fontSize: scaleSize(16),
              fontWeight: "600",
            }}
          >
            抠图
          </Text>
          {state?.status === "failure" ? (
            <Pressable
              onPress={onDone}
              accessibilityLabel="关闭抠图弹窗"
              hitSlop={10}
            >
              <Svg
                width={scaleSize(24)}
                height={scaleSize(24)}
                viewBox="0 0 24 24"
              >
                <Path
                  d="M5 5L19 19M19 5L5 19"
                  stroke="#1C1C1E"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                />
              </Svg>
            </Pressable>
          ) : null}
        </View>
        <View
          style={{
            width: "100%",
            aspectRatio: 1,
            borderWidth: 1,
            borderColor: "#C8C8C8",
            borderRadius: scaleSize(6),
            overflow: "hidden",
            backgroundColor: "#F3F4F5",
          }}
        >
          {success ? (
            <View
              pointerEvents="none"
              style={{ position: "absolute", inset: 0 }}
            >
              {Array.from({ length: 20 }, (_, row) => (
                <View key={row} style={{ flex: 1, flexDirection: "row" }}>
                  {Array.from({ length: 20 }, (_, column) => (
                    <View
                      key={column}
                      style={{
                        flex: 1,
                        backgroundColor:
                          (row + column) % 2 ? "#fff" : "#dedede",
                      }}
                    />
                  ))}
                </View>
              ))}
            </View>
          ) : null}
          {state?.sourceUri ? (
            <Image
              source={{ uri: state.resultUri ?? state.sourceUri }}
              resizeMode="contain"
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
        </View>
        <View
          style={{
            marginTop: scaleSize(20),
            flexDirection: "row",
            gap: scaleSize(8),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {processing ? (
            <ActivityIndicator size="small" color="#222" />
          ) : (
            <Text
              style={{
                color: success ? "#30B653" : "#D34040",
                fontSize: scaleSize(18),
              }}
            >
              {success ? "✓" : "×"}
            </Text>
          )}
          <Text
            style={{
              color: "#1C1C1E",
              fontSize: scaleSize(14),
              fontWeight: "500",
            }}
          >
            {processing ? "抠图中..." : success ? "抠图完成" : "抠图失败"}
          </Text>
        </View>
        {success ? (
          <Text
            style={{
              color: "#999",
              fontSize: scaleSize(12),
              lineHeight: scaleSize(18),
              textAlign: "center",
              marginTop: scaleSize(10),
            }}
          >{`次数-1，剩余次数${remainingCount}\n（抠图已完成，不使用本图次数不归还）`}</Text>
        ) : null}
        {state?.status === "failure" && state.message ? (
          <Text style={{ color: "#777", textAlign: "center", marginTop: 8 }}>
            {state.message}
          </Text>
        ) : null}
        {!processing ? (
          <View
            style={{
              marginTop: "auto",
              flexDirection: "row",
              justifyContent: "space-between",
              paddingTop: scaleSize(20),
              paddingHorizontal: scaleSize(4),
            }}
          >
            <SheetAction label="取消抠图结果" onPress={onDone} />
            {success ? (
              <SheetAction label="确认抠图结果" onPress={onConfirm} confirm />
            ) : null}
          </View>
        ) : null}
      </View>
    </BottomSheetModal>
  );
}
