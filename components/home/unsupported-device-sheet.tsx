import { Pressable, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useDesignScale } from "@/hooks/use-design-scale";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { createButtonLabelStyle } from "@/components/ui/button-text";

type UnsupportedDeviceSheetProps = {
  visible: boolean;
  currentModel: string;
  showCurrentModel?: boolean;
  onClose: () => void;
  onRegisterModel: () => void;
  onDesignOtherModel: () => void;
};

function UnsupportedDeviceCloseIcon({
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

/**
 * 当前机型暂不支持时展示的提示弹层。
 */
export function UnsupportedDeviceSheet({
  visible,
  currentModel,
  showCurrentModel = true,
  onClose,
  onRegisterModel,
  onDesignOtherModel,
}: UnsupportedDeviceSheetProps) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const sheetHeight = scaleSize(264);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress
      overlayColor="#000000"
      overlayOpacity={0.32}
      sheetStyle={{
        minHeight: sheetHeight,
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
        paddingBottom: 0,
      }}
    >
      <View
        style={{
          width: "100%",
          minHeight: sheetHeight,
          paddingTop: scaleSize(48),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={{
            position: "absolute",
            right: scaleSize(20),
            top: scaleSize(24),
            width: scaleSize(16),
            height: scaleSize(16),
            alignItems: "center",
            justifyContent: "center",
            zIndex: 2,
          }}
        >
          <UnsupportedDeviceCloseIcon size={scaleSize(16)} />
        </Pressable>

        {showCurrentModel ? (
          <Text
            style={{
              color: "#222222",
              fontSize: scaleSize(20),
              fontStyle: "normal",
              fontWeight: "500",
              textAlign: "center",
              paddingHorizontal: scaleSize(20),
              includeFontPadding: false,
            }}
          >
            当前手机型号：{currentModel}
          </Text>
        ) : null}

        <View
          style={{
            flex: 1,
            width: "100%",
            // justifyContent: 'flex-end',
          }}
        >
          <Text
            style={{
              color: "#222222",
              fontSize: scaleSize(20),
              fontStyle: "normal",
              fontWeight: "500",
              textAlign: "center",
              paddingTop: showCurrentModel ? scaleSize(12) : 0,
              includeFontPadding: false,
            }}
          >
            抱歉，暂不支持当前型号
          </Text>

          <View
            style={{
              flexDirection: "row",
              gap: scaleSize(15),
              marginTop: scaleSize(60),
            }}
          >
            <Pressable
              onPress={onRegisterModel}
              style={{
                flex: 1,
                height: scaleSize(50),
                borderRadius: 999,
                borderWidth: 1,
                borderColor: "#15171E",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={createButtonLabelStyle({
                  color: "#15171E",
                  fontSize: scaleSize(14),
                  fontWeight: "500",
                })}
              >
                登记手机型号
              </Text>
            </Pressable>

            <Pressable
              onPress={onDesignOtherModel}
              style={{
                flex: 1,
                height: scaleSize(50),
                borderRadius: 999,
                backgroundColor: "#15171E",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={createButtonLabelStyle({
                  color: "#FFFFFF",
                  fontSize: scaleSize(14),
                  fontWeight: "500",
                })}
              >
                设计其他型号手机
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </BottomSheetModal>
  );
}
