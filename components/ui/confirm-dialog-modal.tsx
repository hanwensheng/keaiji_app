import { Modal, Pressable, Text, View } from "react-native";

import { useDesignScale } from "@/hooks/use-design-scale";
import { createButtonLabelStyle } from "@/components/ui/button-text";

type ConfirmDialogModalProps = {
  visible: boolean;
  title: string;
  message?: string;
  cancelLabel?: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  loading?: boolean;
  loadingLabel?: string;
  dismissible?: boolean;
  confirmDisabled?: boolean;
};

/**
 * 通用的居中确认弹窗。
 */
export function ConfirmDialogModal({
  visible,
  title,
  message,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  loading = false,
  loadingLabel,
  dismissible = true,
  confirmDisabled = false,
}: ConfirmDialogModalProps) {
  const { scaleSize } = useDesignScale();
  const confirmText = loading ? (loadingLabel ?? confirmLabel) : confirmLabel;
  const isConfirmDisabled = loading || confirmDisabled;

  return (
    <Modal
      animationType="fade"
      hardwareAccelerated
      onRequestClose={dismissible && !loading ? onCancel : undefined}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0, 0, 0, 0.34)",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: scaleSize(24),
        }}
      >
        <Pressable
          disabled={!dismissible || loading}
          onPress={onCancel}
          style={{
            position: "absolute",
            inset: 0,
          }}
        />

        <View
          style={{
            width: scaleSize(320),
            maxWidth: "100%",
            borderRadius: scaleSize(28),
            backgroundColor: "#FFFFFF",
            paddingTop: scaleSize(40),
            paddingBottom: scaleSize(28),
            paddingHorizontal: scaleSize(28),
          }}
        >
          <Text
            style={{
              color: "#222222",
              fontSize: scaleSize(18),
              fontWeight: "700",
              textAlign: "center",
            }}
          >
            {title}
          </Text>

          {message ? (
            <Text
              style={{
                marginTop: scaleSize(24),
                color: "#222222",
                fontSize: scaleSize(16),
                fontWeight: "400",
                textAlign: "center",
              }}>
              {message}
            </Text>
          ) : null}

          <View
            style={{
              marginTop: scaleSize(34),
              flexDirection: "row",
              justifyContent: "space-between",
              gap: scaleSize(16),
            }}
          >
            {cancelLabel && (
              <Pressable
                disabled={loading}
                onPress={onCancel}
                style={{
                  flex: 1,
                  height: scaleSize(52),
                  borderRadius: scaleSize(26),
                  borderWidth: 1,
                  borderColor: "#222222",
                  backgroundColor: "#FFFFFF",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: loading ? 0.7 : 1,
                }}
              >
                <Text
                  style={createButtonLabelStyle({
                    color: "#222222",
                    fontSize: scaleSize(16),
                    fontWeight: "500",
                  })}
                >
                  {cancelLabel}
                </Text>
              </Pressable>
            )}

            <Pressable
              disabled={isConfirmDisabled}
              onPress={onConfirm}
              style={{
                flex: 1,
                height: scaleSize(52),
                borderRadius: scaleSize(26),
                backgroundColor: "#222222",
                alignItems: "center",
                justifyContent: "center",
                opacity: isConfirmDisabled ? 0.7 : 1,
              }}
            >
              <Text
                style={createButtonLabelStyle({
                  color: "#FFFFFF",
                  fontSize: scaleSize(16),
                  fontWeight: "500",
                })}
              >
                {confirmText}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
