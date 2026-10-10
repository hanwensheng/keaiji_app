import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";


function DiyEditorSheetCloseIcon({
  size,
  color = "#999999",
}: {
  size: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M4 4L12 12M12 4L4 12"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function DiyLeaveConfirmSheet({
  visible,
  saving = false,
  onClose,
  onContinueEdit,
  onSaveAndLeave,
}: {
  visible: boolean;
  saving?: boolean;
  onClose: () => void;
  onContinueEdit: () => void;
  onSaveAndLeave: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const sheetHeight = scaleSize(264);
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={saving ? undefined : onClose}
      closeOnOverlayPress={!saving}
      overlayOpacity={0.35}
      sheetStyle={{
        minHeight: sheetHeight,
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
        paddingBottom: 0,
      }}
    >
      <View
        style={{
          minHeight: sheetHeight,
          paddingTop: scaleSize(40),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}
      >
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={onClose}
          style={{
            position: "absolute",
            top: scaleSize(10),
            right: scaleSize(6),
            width: scaleSize(44),
            height: scaleSize(44),
            alignItems: "center",
            justifyContent: "center",
            opacity: saving ? 0.45 : 1,
            zIndex: 2,
          }}
        >
          <DiyEditorSheetCloseIcon size={scaleSize(16)} />
        </Pressable>

        <Text
          style={{
            marginHorizontal: scaleSize(20),
            color: "#222222",
            fontSize: scaleSize(20),
            fontStyle: "normal",
            fontWeight: "500",
            textAlign: "center",
            includeFontPadding: false,
          }}
        >
          您是否要返回首页？
        </Text>
        <View
          style={{
            flex: 1,
            width: "100%",
            justifyContent: "flex-end",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              gap: scaleSize(15),
            }}
          >
            <Pressable
              disabled={saving}
              onPress={onContinueEdit}
              style={{
                flex: 1,
                height: scaleSize(50),
                borderRadius: scaleSize(25),
                borderWidth: 1,
                borderColor: "#222222",
                backgroundColor: "#FFFFFF",
                alignItems: "center",
                justifyContent: "center",
                opacity: saving ? 0.7 : 1,
              }}
            >
              <Text
                style={{
                  color: "#222222",
                  fontSize: scaleSize(14),
                  fontWeight: "500",
                }}
              >
                继续编辑
              </Text>
            </Pressable>
            <Pressable
              disabled={saving}
              onPress={onSaveAndLeave}
              style={{
                flex: 1,
                height: scaleSize(50),
                borderRadius: scaleSize(25),
                backgroundColor: "#222222",
                alignItems: "center",
                justifyContent: "center",
                opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text
                  style={{
                    color: "#FFFFFF",
                    fontSize: scaleSize(14),
                    fontWeight: "500",
                  }}
                >
                  保存并返回
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </BottomSheetModal>
  );
}

/**
 * DIY 编辑器页面主体。
 * 负责承接手机工艺页第三步“选择图案”的正式编辑流程。
 */
