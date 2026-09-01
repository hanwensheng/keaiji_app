import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  View,
} from "react-native";
import Svg, { Path } from "react-native-svg";

import {
  DiyFineCutoutCompletedIcon,
  DiyFineCutoutFailedIcon,
  DiyFineEditorConfirmIcon,
} from "@/components/diy-editor/diy-editor-icons";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import type { PreparedSelectedImageCutout } from "@/features/diy-editor/repository";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";

export type SelectedImageCutoutState = {
  status: "processing" | "success" | "failure";
  sourceUri: string;
  resultUri?: string;
  message?: string;
  preparedCutout?: PreparedSelectedImageCutout;
};

function DiyEditorSheetCloseIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M4 4L12 12M12 4L4 12"
        stroke="#111111"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function DiyCutoutCheckerboard({ width, height }: { width: number; height: number }) {
  const cols = 24;
  const cellSize = width / cols;
  const rows = Math.ceil(height / cellSize);

  return (
    <View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
      {Array.from({ length: rows }).map((_, row) => {
        const rowHeight = Math.min(cellSize, height - row * cellSize);

        return (
          <View key={row} style={{ flexDirection: "row", height: rowHeight }}>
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
  const [imageLayout, setImageLayout] = useState<{ width: number; height: number } | null>(null);
  const [displayedPreviewUri, setDisplayedPreviewUri] = useState<string>();
  const isProcessing = state?.status === "processing";
  const isFailure = state?.status === "failure";
  const previewUri = state?.resultUri ?? state?.sourceUri;
  const title = isProcessing ? "抠图中..." : isFailure ? "抠图失败" : "抠图完成";
  const maxPreviewWidth = scaleSize(200);
  const maxPreviewHeight = scaleSize(300);
  const previewLayout = imageLayout
    ? {
        width: Math.min(maxPreviewWidth, (imageLayout.width / imageLayout.height) * maxPreviewHeight),
        height: Math.min(maxPreviewHeight, (imageLayout.height / imageLayout.width) * maxPreviewWidth),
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
      <View style={{ minHeight: scaleSize(500), width: "100%", alignItems: "center", paddingTop: scaleSize(40), paddingHorizontal: scaleSize(24), paddingBottom: bottomPadding }}>
        <View style={{ height: 300, width: 300, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <View style={{ width: previewLayout.width, height: previewLayout.height, overflow: "hidden" }}>
            {!isProcessing ? <DiyCutoutCheckerboard {...previewLayout} /> : null}
            {displayedPreviewUri ? <Image source={{ uri: displayedPreviewUri }} style={{ width: "100%", height: "100%" }} /> : null}
            {previewUri && previewUri !== displayedPreviewUri ? <Image source={{ uri: previewUri }} onLoad={() => setDisplayedPreviewUri(previewUri)} style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} /> : null}
          </View>
        </View>
        <View style={{ width: "100%", minHeight: scaleSize(26), marginTop: scaleSize(24), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: scaleSize(7) }}>
          {isProcessing ? <ActivityIndicator size="small" color="#222222" /> : null}
          <Text style={{ color: "#000", fontSize: scaleSize(20), fontWeight: "500", textAlign: "center" }}>{title}</Text>
          {state?.status === "success" ? <DiyFineCutoutCompletedIcon size={scaleSize(18)} color="#222222" /> : null}
          {isFailure ? <DiyFineCutoutFailedIcon size={scaleSize(18)} color="#FFFFFF" /> : null}
        </View>
        {isFailure && state?.message ? <Text style={{ width: "100%", marginTop: scaleSize(6), color: "rgba(28,28,30,0.55)", fontSize: scaleSize(12), textAlign: "center" }}>{state.message}</Text> : null}
        <View style={{ marginTop: "auto", width: "100%", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: scaleSize(4) }}>
          <Pressable disabled={isProcessing} onPress={onDone} hitSlop={10} style={{ width: scaleSize(42), height: scaleSize(42), justifyContent: "center", alignItems: "center", opacity: isProcessing ? 0.35 : 1 }}>
            <DiyEditorSheetCloseIcon size={scaleSize(30)} />
          </Pressable>
          <Pressable disabled={isProcessing} onPress={state?.status === "success" ? onConfirm : onDone} hitSlop={10} style={{ width: scaleSize(42), height: scaleSize(42), justifyContent: "center", alignItems: "center", opacity: isProcessing ? 0.35 : 1 }}>
            <DiyFineEditorConfirmIcon size={scaleSize(30)} color="#222222" />
          </Pressable>
        </View>
      </View>
    </BottomSheetModal>
  );
}
