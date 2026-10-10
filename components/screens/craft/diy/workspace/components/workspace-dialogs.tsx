import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { DiyFineEditorConfirmIcon, DiyFineCutoutCompletedIcon, DiyFineCutoutFailedIcon } from "@/components/diy-editor/diy-editor-icons";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";

import type { SelectedImageCutoutState } from '../index.type';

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

function DiyCutoutCheckerboard({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  const cols = 24;
  const cellSize = width / cols;
  const rows = Math.ceil(height / cellSize);

  // Keep fractional cell widths within each row; flexWrap can round their sum past the preview width.
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", inset: 0 }}
    >
      {Array.from({ length: rows }).map((_, row) => {
        const rowHeight = Math.min(cellSize, height - row * cellSize);

        return (
          <View
            key={row}
            style={{
              flexDirection: "row",
              height: rowHeight,
            }}
          >
            {Array.from({ length: cols }).map((_, column) => (
              <View
                key={column}
                style={{
                  flex: 1,
                  backgroundColor: (row + column) % 2 === 0 ? "#E5E5E5" : "#FFFFFF",
                }}
              />
            ))}
          </View>
        );
      })}
    </View>
  );
}

export function DiySelectedImageCutoutDialog({
  state,
  onDone,
  onConfirm,
}: {
  state: SelectedImageCutoutState | null;
  onDone: () => void;
  onConfirm: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const [imageLayout, setImageLayout] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [displayedPreviewUri, setDisplayedPreviewUri] = useState<string>();
  const isProcessing = state?.status === "processing";
  const isFailure = state?.status === "failure";
  const previewUri = state?.resultUri ?? state?.sourceUri;
  const title = isProcessing ? "抠图中..." : isFailure ? "抠图失败" : "抠图完成";
  const maxPreviewWidth = scaleSize(200);
  const maxPreviewHeight = scaleSize(300);
  const previewLayout = imageLayout
    ? {
        width: Math.min(
          maxPreviewWidth,
          (imageLayout.width / imageLayout.height) * maxPreviewHeight,
        ),
        height: Math.min(
          maxPreviewHeight,
          (imageLayout.height / imageLayout.width) * maxPreviewWidth,
        ),
      }
    : { width: maxPreviewWidth, height: maxPreviewHeight };
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(16),
  });

  useEffect(() => {
    setDisplayedPreviewUri(state?.sourceUri);
    setImageLayout(null);
  }, [state?.sourceUri]);

  useEffect(() => {
    let cancelled = false;

    if (!displayedPreviewUri) {
      return () => {
        cancelled = true;
      };
    }

    Image.getSize(
      displayedPreviewUri,
      (width, height) => {
        if (!cancelled && width > 0 && height > 0) {
          setImageLayout({ width, height });
        }
      },
      () => undefined,
    );

    return () => {
      cancelled = true;
    };
  }, [displayedPreviewUri]);

  return (
    <BottomSheetModal
      visible={Boolean(state)}
      onClose={isProcessing ? undefined : onDone}
      closeOnOverlayPress={false}
      overlayOpacity={0.48}
      sheetStyle={{
        minHeight: scaleSize(322),
        borderTopLeftRadius: scaleSize(18),
        borderTopRightRadius: scaleSize(18),
        backgroundColor: isProcessing ? "#D1D1D1" : "#FFFFFF",
      }}
    >
      <View
        style={{
          minHeight: scaleSize(500),
          width: "100%",
          alignItems: "center",
          paddingTop: scaleSize(40),
          paddingHorizontal: scaleSize(24),
          paddingBottom: bottomPadding,
        }}
      >
        <View style={{height: 300, width:300, alignItems:'center', justifyContent:'center',  overflow: "hidden"}}>
        <View
          style={{
            width: previewLayout.width,
            height: previewLayout.height,
            overflow: "hidden",
            // backgroundColor: "#FFFFFF",
          }}
        >
          {!isProcessing ? (
            <DiyCutoutCheckerboard
              width={previewLayout.width}
              height={previewLayout.height}
            />
          ) : null}
          {displayedPreviewUri ? (
            <Image
              source={{ uri: displayedPreviewUri }}
              // resizeMode="contain"
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
          {previewUri && previewUri !== displayedPreviewUri ? (
            <Image
              source={{ uri: previewUri }}
              onLoad={() => setDisplayedPreviewUri(previewUri)}
              style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
            />
          ) : null}
        </View>
        </View>
        <View
          style={{
            width: "100%",
            minHeight: scaleSize(26),
            marginTop: scaleSize(24),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: scaleSize(7),
          }}
        >
          {isProcessing ? <ActivityIndicator size="small" color="#222222" /> : null}
          <Text
            style={{
              color: "#000",
              fontSize: scaleSize(20),
              fontWeight: "500",
              textAlign: "center",
            }}
          >
            {title}
          </Text>
          {state?.status === "success" ? (
            <DiyFineCutoutCompletedIcon size={scaleSize(18)} color="#222222" />
          ) : null}
          {isFailure ? (
            <View
              style={{
                width: scaleSize(18),
                height: scaleSize(18),
                borderRadius: scaleSize(8),
              }}
            >
              {state?.status === "failure" ? (
                <DiyFineCutoutFailedIcon size={scaleSize(18)} color="#FFFFFF" />
              ) : null}
            </View>
          ) : null}
        </View>
        {isFailure && state?.message ? (
          <Text
            style={{
              width: "100%",
              marginTop: scaleSize(6),
              color: "rgba(28,28,30,0.55)",
              fontSize: scaleSize(12),
              textAlign: "center",
            }}
          >
            {state.message}
          </Text>
        ) : null}
        <View
          style={{
            marginTop: "auto",
            width: "100%",
            flexDirection: "row",
            justifyContent: "space-between",
            paddingHorizontal: scaleSize(4),
          }}
        >
          <Pressable
            disabled={isProcessing}
            onPress={onDone}
            hitSlop={10}
            style={{
              width: scaleSize(42),
              height: scaleSize(42),
              justifyContent: "center",
              alignItems: "center",
              opacity: isProcessing ? 0.35 : 1,
            }}
          >
            <DiyEditorSheetCloseIcon size={scaleSize(30)} color="#111111" />
          </Pressable>
          <Pressable
            disabled={isProcessing}
            onPress={state?.status === "success" ? onConfirm : onDone}
            hitSlop={10}
            style={{
              width: scaleSize(42),
              height: scaleSize(42),
              justifyContent: "center",
              alignItems: "center",
              opacity: isProcessing ? 0.35 : 1,
            }}
          >
            <DiyFineEditorConfirmIcon size={scaleSize(30)} color="#222222" />
          </Pressable>
        </View>
      </View>
    </BottomSheetModal>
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
