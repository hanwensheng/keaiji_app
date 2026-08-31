import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Image,
  InteractionManager,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { setStatusBarStyle, StatusBar } from "expo-status-bar";
import { captureRef } from "react-native-view-shot";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { Image as ExpoImage } from "expo-image";

import { debugLog, getAccessToken } from "@/api";
import {
  DIY_CANVAS_HEIGHT,
  DIY_CANVAS_WIDTH,
  DIY_DEFAULT_TEXT_COLOR,
  DIY_DEFAULT_TEXT_FONT_SIZE,
  DIY_DEFAULT_TEXT_FONT_PRESET_KEY,
  DIY_DEFAULT_IMAGE_OUTLINE_COLOR,
  DIY_DEFAULT_IMAGE_OUTLINE_WIDTH,
  DIY_ELEMENT_LIMIT_MESSAGE,
  DIY_IMAGE_OUTLINE_COLOR_PRESETS,
  DIY_IMAGE_OUTLINE_WIDTH_PRESETS,
  DIY_TEXT_FONT_PRESETS,
} from "@/features/diy-editor/constants";
import {
  buildDiyPreviewTextures,
  createPreviewSession,
} from "@/features/diy-editor/preview-session";
import { useDiyEditor } from "@/features/diy-editor/use-diy-editor";
import type { PreparedSelectedImageCutout } from "@/features/diy-editor/repository";
import type {
  DiyDraft,
  DiyElement,
  DiyTextElement,
  DiyToolKey,
} from "@/features/diy-editor/types";
import { hasRequiredDiyPreviewBackground } from "@/features/diy-editor/utils";
import { FACTORY_BLEED_EXPORT_PX } from "@/features/factory-composite/constants";
import { resolveLineArtPixelSize } from "@/features/factory-composite/line-art-size";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { useRequireLogin } from "@/hooks/use-require-login";
import { pickFirstParam } from "@/utils/route-params";
import { DiyEditorCanvas } from "@/components/diy-editor/diy-editor-canvas";
import { DiyEditorOverview } from "@/components/diy-editor/diy-editor-overview";
import {
  DIY_EDITOR_MAX_SCALE,
  DIY_EDITOR_MIN_SCALE,
  DiyEditorRuler,
  type DiyEditorRulerMode,
} from "@/components/diy-editor/diy-editor-ruler";
import {
  DiyBackIcon,
  DiyBringToFrontIcon,
  DiyFineEditorConfirmIcon,
  DiyFineEditorDeleteIcon,
  DiyFineCutoutCompletedIcon,
  DiyFineCutoutFailedIcon,
} from "@/components/diy-editor/diy-editor-icons";
import { DiyEditorOpacitySlider } from "@/components/diy-editor/diy-editor-opacity-slider";
import { DiyMissingForegroundDialog } from "@/components/diy-editor/diy-missing-foreground-dialog";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { showGlobalToast } from "@/components/ui/toast-service";
import {
  DiyCutoutPanel,
  DiyCutoutResultSheet,
  DiyImagePanel,
  DiyLayersPanel,
  DiyStickerPanel,
  DiyTextPanel,
} from "@/components/diy-editor/panels/diy-editor-panels";
import { useAccountProfile } from "@/features/account";
import { useCurrentRouteReturnTo } from "@/hooks/use-current-route-return-to";

type ExportLayerMode = "composite" | "foreground" | "background";
const HIDDEN_DIY_TOOL_KEYS = new Set<DiyToolKey>(["cutout", "text", "sticker"]);

type SelectedImageCutoutState = {
  status: "processing" | "success" | "failure";
  sourceUri: string;
  resultUri?: string;
  message?: string;
  preparedCutout?: PreparedSelectedImageCutout;
};

function hasVisibleSceneContent(elements: { visible: boolean }[]) {
  return elements.some((item) => item.visible);
}

function hasCompleteDraftExport(draft: DiyDraft, isDualMode: boolean) {
  return Boolean(
    draft.renderedPreviewUri &&
    draft.printImg1Uri &&
    (!isDualMode || draft.printImg2Uri),
  );
}
type ExportCaptureResult = "tmpfile" | "data-uri";

/**
 * 工厂图导出出血位开关(当前禁用,2026-08-27)。
 *
 * 出血的本义:用户手动把图片拖大超出画布时,切割线附近是图片中段,图片仍有
 * 内容可延伸到切割线外,出血能防止工厂切割误差切掉贴边内容。
 *
 * 但对"双击铺满"的 cover 图片,受限维度精确填满显示框,贴图片边缘的内容永远
 * 贴框边——外扩出血只会把贴边内容推出切割线(合成图呈现放大效果,与预览不一致),
 * 无法真正保护内容。此时所见即所得优先:导出图 = 线稿区,合成时居中放入定位图,
 * 四周留白,预览与成品严格一致。
 *
 * 未来若恢复:置为 true 前必须先解决"cover 贴边内容的出血保护"策略
 * (需要图片存在可向切割线外延伸的内容,如用户手动放大的图片)。
 */
const FACTORY_EXPORT_BLEED_ENABLED = false;

/**
 * 判断是否为"铺满整个画布的 cover 图片"。工厂图导出时这类元素向外扩展
 * 覆盖出血区:cover 裁剪窗口变大只会多露出图片周围一圈内容(中心锚定),
 * 编辑时贴边的内容因此退到出血带内,工厂切割误差不会切到设计内容。
 * contain 元素内容不满框、文字/贴纸无周围内容可延伸,不做外扩。
 */
function isFullBleedCoverImageElement(element: DiyElement) {
  if (
    (element.type !== "image" && element.type !== "cutout") ||
    element.contentMode !== "cover"
  ) {
    return false;
  }

  const { x, y, width, height, rotation } = element.transform;

  return (
    rotation === 0 &&
    x <= 0 &&
    y <= 0 &&
    x + width >= DIY_CANVAS_WIDTH &&
    y + height >= DIY_CANVAS_HEIGHT
  );
}

type TextStyleDraft = Pick<
  DiyTextElement,
  "color" | "fontPresetKey" | "fontFamily" | "fontWeight" | "fontSize"
>;

type ImageOutlineDraft = {
  // 面板草稿与持久化图层分离：关闭/取消只丢弃这里的值，不产生撤销记录或导出失效。
  elementId: string;
  color: string;
  // 自定义色需要随图层保存，重新打开时才能在预设色列表前恢复为独立色点。
  customColor?: string;
  // 不能只用颜色值推断来源：自定义色可能恰好与某个预设色相同。
  colorSource: "custom" | "preset";
  width: number;
};

/** 色盘内部使用 HSV；色相滑条和明度/饱和度二维面可以分别更新而不丢失其他通道。 */
type HsvColor = {
  hue: number;
  saturation: number;
  value: number;
};

type OutlineColorPickerLayout = {
  width: number;
  height: number;
};

// 非选中点按粗细递增显示，作为六档离散粗细的视觉提示，不参与实际粗细计算。
const OUTLINE_WIDTH_DOT_SIZES = [6, 8, 10, 12, 14, 16] as const;

function getInitialOutlineWidth(width: number | undefined) {
  const normalizedWidth = width ?? -1;

  return (DIY_IMAGE_OUTLINE_WIDTH_PRESETS as readonly number[]).includes(normalizedWidth)
    ? normalizedWidth
    : DIY_DEFAULT_IMAGE_OUTLINE_WIDTH;
}

function getNearestOutlineWidth(progress: number) {
  const lastIndex = DIY_IMAGE_OUTLINE_WIDTH_PRESETS.length - 1;
  const position = clampColorChannel(progress) * lastIndex;
  const index = Math.max(0, Math.min(lastIndex, Math.ceil(position - 0.5)));

  return DIY_IMAGE_OUTLINE_WIDTH_PRESETS[index];
}

/** 所有手势坐标在计算 HSV 前必须限于色盘范围，避免越界拖动生成无效颜色。 */
function clampColorChannel(value: number) {
  return Math.min(1, Math.max(0, value));
}

function hsvToHex({ hue, saturation, value }: HsvColor) {
  // 颜色最终写进草稿的是跨平台稳定的 #RRGGBB，而不是临时 HSV 值。
  const normalizedHue = ((hue % 360) + 360) % 360;
  const chroma = clampColorChannel(value) * clampColorChannel(saturation);
  const second = chroma * (1 - Math.abs(((normalizedHue / 60) % 2) - 1));
  const match = clampColorChannel(value) - chroma;
  const [red, green, blue] =
    normalizedHue < 60
      ? [chroma, second, 0]
      : normalizedHue < 120
        ? [second, chroma, 0]
        : normalizedHue < 180
          ? [0, chroma, second]
          : normalizedHue < 240
            ? [0, second, chroma]
            : normalizedHue < 300
              ? [second, 0, chroma]
              : [chroma, 0, second];
  const toHex = (channel: number) =>
    Math.round((channel + match) * 255)
      .toString(16)
      .padStart(2, "0");

  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`.toUpperCase();
}

function hexToHsv(color: string): HsvColor {
  // 草稿可能来自旧版本或手动编辑；格式异常时回退白色，避免色盘无法打开。
  const normalized = color.replace("#", "");
  if (!/^[0-9A-Fa-f]{6}$/.test(normalized)) {
    return { hue: 0, saturation: 0, value: 1 };
  }

  const red = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const green = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(normalized.slice(4, 6), 16) / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  const hue =
    delta === 0
      ? 0
      : maximum === red
        ? 60 * (((green - blue) / delta) % 6)
        : maximum === green
          ? 60 * ((blue - red) / delta + 2)
          : 60 * ((red - green) / delta + 4);

  return {
    hue: (hue + 360) % 360,
    saturation: maximum === 0 ? 0 : delta / maximum,
    value: maximum,
  };
}

function getOutlineCheckmarkColor(color: string) {
  // 勾选图标根据底色亮度自动切换黑/白，保证浅色和深色预设均可辨认。
  const normalized = color.replace("#", "");
  if (!/^[0-9A-Fa-f]{6}$/.test(normalized)) {
    return "#1C1C1E";
  }

  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  const luminance = (red * 299 + green * 587 + blue * 114) / 1000;

  return luminance < 96 ? "#FFFFFF" : "#1C1C1E";
}

const DEFAULT_TEXT_FONT_PRESET =
  DIY_TEXT_FONT_PRESETS.find(
    (item) => item.key === DIY_DEFAULT_TEXT_FONT_PRESET_KEY,
  ) ?? DIY_TEXT_FONT_PRESETS[0];

const DEFAULT_TEXT_STYLE_DRAFT: TextStyleDraft = {
  color: DIY_DEFAULT_TEXT_COLOR,
  fontPresetKey: DEFAULT_TEXT_FONT_PRESET.key,
  fontFamily: DEFAULT_TEXT_FONT_PRESET.fontFamily,
  fontWeight: DEFAULT_TEXT_FONT_PRESET.fontWeight,
  fontSize: DIY_DEFAULT_TEXT_FONT_SIZE,
};

const DIY_CANVAS_DISPLAY_SCALE = 1.06;
const DIY_CANVAS_FRAME_TOP = 24;
const DIY_EDITOR_CONTENT_HEIGHT = 594;
const DIY_OPACITY_SLIDER_LEFT = 6;
const DIY_OPACITY_SLIDER_GROUP_HEIGHT = 272;
const EXPORT_LAYER_CAPTURE_DELAY_MS = 120;
const EXPORT_CAPTURE_TIMEOUT_MS = 15000;
const SUBMIT_EXPORT_RETRY_DELAY_MS = 700;
const SUBMIT_EXPORT_MAX_ATTEMPTS = 3;
const SAVE_EXPORT_MAX_ATTEMPTS = Platform.OS === "android" ? 3 : 2;
const SAVED_EXPORT_CAPTURE_RESULT: ExportCaptureResult =
  Platform.OS === "web" ? "data-uri" : "tmpfile";
const MANUAL_SAVE_MIN_LOADING_MS = 1000;
const FINE_EDITOR_360_ICON = require("../../../assets/images/ui/diy-editor/view-360.png");
const FINE_EDITOR_DUPLICATE_ICON = require("../../../assets/images/ui/diy-editor/figma/duplicate.png");
const FINE_EDITOR_FLIP_HORIZONTAL_ICON = require("../../../assets/images/ui/diy-editor/figma/horizontal.png");
const FINE_EDITOR_FLIP_VERTICAL_ICON = require("../../../assets/images/ui/diy-editor/figma/vertical.png");
const FINE_EDITOR_IMAGE_ICON = require("../../../assets/images/ui/diy-editor/image.png");
const FINE_EDITOR_LAYERS_ICON = require("../../../assets/images/ui/diy-editor/layers.png");

async function waitForNextFrame(ms = EXPORT_LAYER_CAPTURE_DELAY_MS) {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitBeforeExportRetry(attempt: number) {
  const delay = Math.min(
    SUBMIT_EXPORT_RETRY_DELAY_MS * Math.max(attempt, 1),
    3000,
  );
  await new Promise<void>((resolve) => setTimeout(resolve, delay));
  await waitForNextFrame(80);
}

async function waitForExportCanvasReady(readyRef: { current: boolean }) {
  const startedAt = Date.now();
  while (!readyRef.current) {
    if (Date.now() - startedAt >= EXPORT_CAPTURE_TIMEOUT_MS) {
      throw new Error("DIY export canvas preparation timed out");
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 30));
  }
}

async function captureRefWithTimeout(
  target: Parameters<typeof captureRef>[0],
  options: Parameters<typeof captureRef>[1],
) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      captureRef(target, options),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("DIY export capture timed out")),
          EXPORT_CAPTURE_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    setStatusBarStyle("dark");
  }
}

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

function DiySelectedImageCutoutDialog({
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

type DiyEditorWorkspaceProps = {
  mode: "single" | "dual";
};

function DiyLeaveConfirmSheet({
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
export function DiyEditorWorkspace({ mode }: DiyEditorWorkspaceProps) {
  const router = useRouter();
  const { width: screenWidth, scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();
  const requireLogin = useRequireLogin();

  const { profile, loading } = useAccountProfile();
  const currentReturnTo = useCurrentRouteReturnTo();

  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
    openCutoutGuide?: string | string[];
  }>();
  const canvasRef = useRef<View>(null);
  const exportCanvasRef = useRef<View>(null);
  const exportTextureAtlasRef = useRef<View>(null);
  const outlineWidthSliderRef = useRef<View>(null);
  const outlineWidthSliderBoundsRef = useRef<{ x: number; width: number } | null>(
    null,
  );
  const selectedElementRef = useRef<DiyElement | undefined>(undefined);
  const [fineEditorScaleBaselines, setFineEditorScaleBaselines] = useState<
    Record<string, number>
  >({});
  const fineEditorAutoSelectKeyRef = useRef<string | null>(null);
  const previewRequestTokenRef = useRef(0);
  const previewOpeningRef = useRef(false);
  const exportQueueRef = useRef<Promise<void>>(Promise.resolve());
  const exportCanvasReadyRef = useRef(false);
  const submitExportCancelledRef = useRef(false);
  const manualSaveInFlightRef = useRef(false);
  const nativePickerActiveRef = useRef(false);
  const backgroundCheckpointPendingRef = useRef(false);
  const [exportLayerMode, setExportLayerMode] =
    useState<ExportLayerMode>("composite");
  const [exportCanvasMounted, setExportCanvasMounted] = useState(false);
  const [exportDraftSnapshot, setExportDraftSnapshot] =
    useState<DiyDraft | null>(null);
  const [exportCanvasSize, setExportCanvasSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [, setManualSaveLoading] = useState(false);
  const [cutoutPanelVisible, setCutoutPanelVisible] = useState(false);
  const [cutoutPanelMode, setCutoutPanelMode] = useState<"library" | "guide">(
    "library",
  );
  const [leaveConfirmVisible, setLeaveConfirmVisible] = useState(false);
  const [missingForegroundConfirmVisible, setMissingForegroundConfirmVisible] =
    useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<
    "overview" | "fine-editor"
  >("overview");
  const [fineEditorConfirming, setFineEditorConfirming] = useState(false);
  const [rulerMode, setRulerMode] = useState<DiyEditorRulerMode>("scale");
  const [selectedImageCutoutState, setSelectedImageCutoutState] =
    useState<SelectedImageCutoutState | null>(null);
  const [textStyleDraft, setTextStyleDraft] = useState<TextStyleDraft>(
    DEFAULT_TEXT_STYLE_DRAFT,
  );
  const [imageOutlineDraft, setImageOutlineDraft] =
    useState<ImageOutlineDraft | null>(null);
  // 取色器的颜色是 imageOutlineDraft 的二级暂存；点击取色器内取消不能改变主面板预览。
  const [outlineColorPickerDraft, setOutlineColorPickerDraft] = useState<string | null>(null);
  const [selectedOutlineColorItemKey, setSelectedOutlineColorItemKey] = useState<string | null>(null);
  const [outlineColorPickerLayout, setOutlineColorPickerLayout] =
    useState<OutlineColorPickerLayout | null>(null);
  const [outlineHueSliderLayout, setOutlineHueSliderLayout] =
    useState<OutlineColorPickerLayout | null>(null);
  const [editorViewportHeight, setEditorViewportHeight] = useState(0);
  const modelName = pickFirstParam(params.model)?.trim() || undefined;
  const brandName = pickFirstParam(params.brand)?.trim() || undefined;
  const routeDraftId = pickFirstParam(params.draftId) || undefined;
  const shouldOpenCutoutGuideFromRoute =
    pickFirstParam(params.openCutoutGuide) === "1";
  const shouldReturnHomeFromLoginFlow =
    shouldOpenCutoutGuideFromRoute && Boolean(getAccessToken());
  const isDualMode = mode === "dual";
  const baseContentHeight = scaleSize(DIY_EDITOR_CONTENT_HEIGHT);
  const editorContentScale =
    editorViewportHeight > 0
      ? Math.min(1, editorViewportHeight / baseContentHeight)
      : 1;
  const scaleEditorSize = useCallback(
    (value: number) => scaleSize(value) * editorContentScale,
    [editorContentScale, scaleSize],
  );
  // 高度不足时只压缩纵向内容，横向工作区始终铺满屏幕。
  // 图层仍以手机线稿为坐标系，左右越界预览则可以延伸到屏幕边缘。
  const contentWidth = screenWidth;
  const contentHeight = baseContentHeight * editorContentScale;
  const canvasDisplayScale = DIY_CANVAS_DISPLAY_SCALE * editorContentScale;
  const opacitySliderHeight = scaleEditorSize(DIY_OPACITY_SLIDER_GROUP_HEIGHT);
  const canvasRenderWidth = scaleSize(DIY_CANVAS_WIDTH) * canvasDisplayScale;
  const canvasRenderHeight = scaleSize(DIY_CANVAS_HEIGHT) * canvasDisplayScale;
  const canvasFrameLeft = Math.max(0, (contentWidth - canvasRenderWidth) / 2);
  const canvasFrameTop = scaleEditorSize(DIY_CANVAS_FRAME_TOP);
  const opacitySliderTop =
    canvasFrameTop + (canvasRenderHeight - opacitySliderHeight) / 2;

  const {
    draft,
    isLoading,
    isCuttingOut,
    hasUnsavedChanges,
    errorMessage,
    setErrorMessage,
    uiState,
    textDraft,
    setTextDraft,
    selectedElement,
    activeTransformOverride,
    activeScene,
    getCurrentDraft,
    cutoutLibraryAssets,
    pendingCutoutAsset,
    orderedLayerElements,
    stickerPresets,
    selectScene,
    openTool,
    closeTool,
    selectElement,
    updateSceneOpacity,
    addImageFromPicker,
    addCutoutFromPicker,
    addCutoutToCanvas,
    cutoutSelectedImage,
    confirmSelectedImageCutout,
    dismissPendingCutout,
    removeCutoutAsset,
    addTextElement,
    updateSelectedTextContent,
    updateSelectedImageOutline,
    addStickerElement,
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    duplicateSelectedElement,
    isAtElementLimit,
    flipSelectedElement,
    moveSelectedLayerToEdge,
    moveLayerToEdgeById,
    deleteElementById,
    toggleFillImage,
    saveNow,
    submitDraft,
    reloadDraft,
  } = useDiyEditor({
    draftId: routeDraftId,
    modelName,
    brandName,
  });
  const cutoutPickerLaunchLockedRef = useRef(false);
  const pendingImagePickerSourceRef = useRef<"library" | "camera" | null>(null);
  const imagePickerLaunchTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const pendingCutoutPickerLaunchRef = useRef(false);
  const cutoutPickerLaunchTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const consumedCutoutGuideReturnRef = useRef<string | null>(null);

  const assetUriMap = useMemo(() => {
    return Object.fromEntries(
      (draft?.assets ?? []).map((item) => [item.id, item.uri]),
    );
  }, [draft?.assets]);
  const pendingCutoutPreviewUri = pendingCutoutAsset
    ? (assetUriMap[pendingCutoutAsset.id] ??
      pendingCutoutAsset.remoteUri ??
      pendingCutoutAsset.uri)
    : undefined;
  const selectedTextElement =
    selectedElement?.type === "text" ? selectedElement : undefined;
  const selectedImageElement =
    selectedElement?.type === "image" || selectedElement?.type === "cutout"
      ? selectedElement
      : undefined;
  const outlinePreview =
    // 只有面板仍对应当前选中图层才注入预览，切换图层时不能把样式带到新图层。
    imageOutlineDraft && selectedImageElement?.id === imageOutlineDraft.elementId
      ? {
          elementId: imageOutlineDraft.elementId,
          outlineColor: imageOutlineDraft.color,
          outlineWidth: imageOutlineDraft.width,
        }
      : undefined;
  const currentDraftId = draft?.draftId ?? routeDraftId;
  const hasEditableContent = useMemo(
    () =>
      Boolean(
        draft &&
        [
          ...draft.scenes.background.elements,
          ...draft.scenes.foreground.elements,
        ].some((element) => element.visible),
      ),
    [draft],
  );
  const hasEditorLayers = useMemo(
    () =>
      Boolean(
        draft &&
        [
          ...draft.scenes.background.elements,
          ...draft.scenes.foreground.elements,
        ].length > 0,
      ),
    [draft],
  );
  const hasPreviewBackground = Boolean(
    draft &&
    hasRequiredDiyPreviewBackground(draft.product.craftMode, {
      hasBackgroundContent: hasVisibleSceneContent(
        draft.scenes.background.elements,
      ),
      hasForegroundContent: hasVisibleSceneContent(
        draft.scenes.foreground.elements,
      ),
    }),
  );
  const selectedTransform =
    selectedElement && activeTransformOverride?.elementId === selectedElement.id
      ? activeTransformOverride.transform
      : selectedElement?.transform;
  const outlineColorItems = useMemo(() => {
    // 自定义色始终放在预设色之前，且只在确实存在时渲染，防止出现空白占位色点。
    const presetItems = DIY_IMAGE_OUTLINE_COLOR_PRESETS.map((color, index) => ({
      key: `preset-${index}`,
      color,
    }));

    return imageOutlineDraft?.customColor
      ? [{ key: "custom", color: imageOutlineDraft.customColor }, ...presetItems]
      : presetItems;
  }, [imageOutlineDraft?.customColor]);

  useEffect(() => {
    selectedElementRef.current = selectedElement;
  }, [selectedElement]);

  useEffect(() => {
    // 选中图层在面板打开期间被删除、切换或替换时，立即放弃临时状态，避免确认到错误图层。
    if (
      imageOutlineDraft &&
      (!selectedImageElement || selectedImageElement.id !== imageOutlineDraft.elementId)
    ) {
      setImageOutlineDraft(null);
      setOutlineColorPickerDraft(null);
      setSelectedOutlineColorItemKey(null);
    }
  }, [imageOutlineDraft, selectedImageElement]);

  const handleOpenImageOutline = useCallback(() => {
    if (!selectedImageElement || fineEditorConfirming || isCuttingOut) {
      return;
    }

    // 旧草稿没有描边字段时只提供默认预览；此时尚未写入草稿。
    const outlineColor =
      selectedImageElement.outlineColor ?? DIY_DEFAULT_IMAGE_OUTLINE_COLOR;
    const persistedCustomColor = selectedImageElement.outlineCustomColor;
    // 兼容早期仅保存 outlineColor 的草稿：非预设色视作历史自定义色。
    const customColor =
      persistedCustomColor ??
      ((DIY_IMAGE_OUTLINE_COLOR_PRESETS as readonly string[]).includes(outlineColor)
        ? undefined
        : outlineColor);
    const colorSource =
      customColor &&
      (selectedImageElement.outlineColorSource === "custom" ||
        (!selectedImageElement.outlineColorSource && outlineColor === customColor))
        ? "custom"
        : "preset";
    const presetIndex = DIY_IMAGE_OUTLINE_COLOR_PRESETS.findIndex(
      (color) => color === outlineColor,
    );

    setImageOutlineDraft({
      elementId: selectedImageElement.id,
      color: outlineColor,
      customColor,
      colorSource,
      width: getInitialOutlineWidth(selectedImageElement.outlineWidth),
    });
    setSelectedOutlineColorItemKey(
      colorSource === "custom"
        ? "custom"
        : `preset-${Math.max(presetIndex, 0)}`,
    );
  }, [fineEditorConfirming, isCuttingOut, selectedImageElement]);

  const handleConfirmImageOutline = useCallback(() => {
    if (!imageOutlineDraft || imageOutlineDraft.elementId !== selectedImageElement?.id) {
      setImageOutlineDraft(null);
      return;
    }

    // 唯一会写入图层的出口。hook 内部负责失效导出和压入撤销历史。
    updateSelectedImageOutline({
      outlineColor: imageOutlineDraft.color,
      outlineCustomColor: imageOutlineDraft.customColor,
      outlineColorSource: imageOutlineDraft.colorSource,
      outlineWidth: imageOutlineDraft.width,
    });
    setImageOutlineDraft(null);
  }, [imageOutlineDraft, selectedImageElement?.id, updateSelectedImageOutline]);

  const handleCloseImageOutline = useCallback(() => {
    // Overlay、取消按钮和图层切换均走这里，确保关闭没有任何草稿副作用。
    setOutlineColorPickerDraft(null);
    setSelectedOutlineColorItemKey(null);
    setImageOutlineDraft(null);
  }, []);

  const handleOpenOutlineColorPicker = useCallback(() => {
    if (imageOutlineDraft) {
      setOutlineColorPickerDraft(imageOutlineDraft.color);
    }
  }, [imageOutlineDraft]);

  const handleConfirmOutlineColorPicker = useCallback(() => {
    if (!outlineColorPickerDraft) {
      return;
    }

    // 取色器确认只回写主面板草稿；用户仍可在主面板取消整个描边编辑。
    setImageOutlineDraft((current) =>
      current
        ? {
            ...current,
            color: outlineColorPickerDraft,
            customColor: outlineColorPickerDraft,
            colorSource: "custom",
          }
        : current,
    );
    setSelectedOutlineColorItemKey("custom");
    setOutlineColorPickerDraft(null);
  }, [outlineColorPickerDraft]);

  const handleOutlineColorPickerLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setOutlineColorPickerLayout({ width, height });
  }, []);

  const handleOutlineHueSliderLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setOutlineHueSliderLayout({ width, height });
  }, []);

  const handleOutlineWidthSliderLayout = useCallback(() => {
    outlineWidthSliderRef.current?.measureInWindow((x, _y, measuredWidth) => {
      outlineWidthSliderBoundsRef.current = { x, width: measuredWidth };
    });
  }, []);

  const handleOutlineColorPickerPress = useCallback(
    (event: GestureResponderEvent) => {
      if (!outlineColorPickerDraft || !outlineColorPickerLayout) {
        return;
      }

      // 二维面固定当前色相，只更新饱和度和明度；坐标原点在左上角。
      const { locationX, locationY } = event.nativeEvent;
      const { hue } = hexToHsv(outlineColorPickerDraft);
      setOutlineColorPickerDraft(
        hsvToHex({
          hue,
          saturation: clampColorChannel(locationX / outlineColorPickerLayout.width),
          value: clampColorChannel(1 - locationY / outlineColorPickerLayout.height),
        }),
      );
    },
    [outlineColorPickerDraft, outlineColorPickerLayout],
  );

  const handleOutlineHueSliderPress = useCallback(
    (event: GestureResponderEvent) => {
      if (!outlineColorPickerDraft || !outlineHueSliderLayout) {
        return;
      }

      // 色相滑条只更新 hue，保留二维面已经选择的饱和度和明度。
      const { locationX } = event.nativeEvent;
      const { saturation, value } = hexToHsv(outlineColorPickerDraft);
      setOutlineColorPickerDraft(
        hsvToHex({
          hue: clampColorChannel(locationX / outlineHueSliderLayout.width) * 360,
          saturation,
          value,
        }),
      );
    },
    [outlineColorPickerDraft, outlineHueSliderLayout],
  );

  const handleOutlineWidthSliderMove = useCallback(
    (event: GestureResponderEvent) => {
      const { pageX } = event.nativeEvent;
      const bounds = outlineWidthSliderBoundsRef.current;

      if (!bounds) {
        return;
      }

      const horizontalPadding = scaleSize(9);
      const trackWidth = Math.max(1, bounds.width - horizontalPadding * 2);
      const outlineWidth = getNearestOutlineWidth(
        (pageX - bounds.x - horizontalPadding) / trackWidth,
      );

      setImageOutlineDraft((current) =>
        current && current.width !== outlineWidth
          ? { ...current, width: outlineWidth }
          : current,
      );
    },
    [scaleSize],
  );

  useEffect(() => {
    if (workspaceMode !== "fine-editor") {
      setFineEditorScaleBaselines({});
      return;
    }

    if (!selectedElement) {
      return;
    }

    setFineEditorScaleBaselines((current) => {
      if (current[selectedElement.id]) {
        return current;
      }

      return {
        ...current,
        [selectedElement.id]: Math.max(selectedElement.transform.width, 1),
      };
    });
  }, [selectedElement, workspaceMode]);

  useEffect(() => {
    if (workspaceMode !== "fine-editor" || !draft) {
      if (workspaceMode !== "fine-editor") {
        fineEditorAutoSelectKeyRef.current = null;
      }
      return;
    }

    const autoSelectKey = `${draft.draftId}:${draft.activeScene}`;
    if (fineEditorAutoSelectKeyRef.current === autoSelectKey) {
      return;
    }

    fineEditorAutoSelectKeyRef.current = autoSelectKey;
    if (selectedElement) {
      return;
    }

    const sceneElements = draft.scenes[draft.activeScene].elements.filter(
      (element) => element.visible,
    );
    const topElement = sceneElements[sceneElements.length - 1];
    if (topElement) {
      selectElement(topElement.id);
    }
  }, [draft, selectedElement, selectElement, workspaceMode]);

  useEffect(() => {
    submitExportCancelledRef.current = false;

    return () => {
      submitExportCancelledRef.current = true;
    };
  }, []);

  useEffect(() => {
    if (!draft || isDualMode) {
      return;
    }

    if (draft.activeScene !== "foreground") {
      selectScene("foreground");
    }
  }, [draft, isDualMode, selectScene]);

  useEffect(() => {
    return () => {
      if (cutoutPickerLaunchTimeoutRef.current) {
        clearTimeout(cutoutPickerLaunchTimeoutRef.current);
        cutoutPickerLaunchTimeoutRef.current = null;
      }
    };
  }, []);

  const closeAllEditorPopups = useCallback(() => {
    pendingCutoutPickerLaunchRef.current = false;
    setCutoutPanelMode("library");
    setCutoutPanelVisible(false);
    closeTool();
  }, [closeTool]);

  /**
   * 抠图工具面板使用单一 sheet，在“图库 / 说明”之间切换内容，
   * 避免两个 ActionSheet 连续切换导致 Android 卡死。
   */
  useEffect(() => {
    if (uiState.activeTool === "cutout") {
      setCutoutPanelVisible(true);
      return;
    }

    setCutoutPanelVisible(false);
  }, [uiState.activeTool]);

  /**
   * 返回编辑器页时刷新草稿。
   * 承接系统选图完成后的新增图片回填。
   */
  useFocusEffect(
    useCallback(() => {
      previewRequestTokenRef.current += 1;
      previewOpeningRef.current = false;
      setPreviewing(false);
      closeAllEditorPopups();

      return () => {
        previewRequestTokenRef.current += 1;
        previewOpeningRef.current = false;
      };
    }, [closeAllEditorPopups]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!draft?.draftId) {
        return undefined;
      }

      void reloadDraft();
      return undefined;
    }, [draft?.draftId, reloadDraft]),
  );

  useFocusEffect(
    useCallback(() => {
      if (
        !shouldOpenCutoutGuideFromRoute ||
        !getAccessToken() ||
        !draft?.draftId
      ) {
        return undefined;
      }

      if (HIDDEN_DIY_TOOL_KEYS.has("cutout")) {
        return undefined;
      }

      if (consumedCutoutGuideReturnRef.current === draft.draftId) {
        return undefined;
      }

      consumedCutoutGuideReturnRef.current = draft.draftId;
      setCutoutPanelMode("guide");
      openTool("cutout");
      return undefined;
    }, [draft?.draftId, openTool, shouldOpenCutoutGuideFromRoute]),
  );

  /**
   * 错误统一用原生弹窗提示，避免静默失败。
   */
  useEffect(() => {
    if (!errorMessage) {
      return;
    }

    Alert.alert("提示", errorMessage, [
      {
        text: "知道了",
        onPress: () => setErrorMessage(null),
      },
    ]);
  }, [errorMessage, setErrorMessage]);

  /**
   * 当选中文字并打开文字面板时，自动回填文案。
   */
  useEffect(() => {
    if (uiState.activeTool === "text" && selectedElement?.type === "text") {
      setTextDraft(selectedElement.text);
    }
  }, [selectedElement, setTextDraft, uiState.activeTool]);

  useEffect(() => {
    if (uiState.activeTool === "text" && selectedTextElement) {
      setTextStyleDraft({
        color: selectedTextElement.color,
        fontPresetKey:
          selectedTextElement.fontPresetKey ??
          DEFAULT_TEXT_STYLE_DRAFT.fontPresetKey,
        fontFamily:
          selectedTextElement.fontFamily ?? DEFAULT_TEXT_STYLE_DRAFT.fontFamily,
        fontWeight: selectedTextElement.fontWeight,
        fontSize: selectedTextElement.fontSize,
      });
    }
  }, [selectedTextElement, uiState.activeTool]);

  const captureCanvasForExport = useCallback(
    async (mode: ExportLayerMode, result: ExportCaptureResult = "tmpfile") => {
      const latestDraft = getCurrentDraft();
      if (!latestDraft) {
        throw new Error("latest draft is unavailable for export");
      }

      // 草稿 ref 是编辑事务的同步真值。显式锁定调用瞬间的对象快照，避免
      // “翻转后立即确认”时隐藏画布仍读取上一轮 React render 的 draft。
      setExportDraftSnapshot(latestDraft);
      setExportLayerMode(mode);
      exportCanvasReadyRef.current = false;
      setExportCanvasMounted(true);

      // 工厂印刷图按该机型线稿图的实际像素尺寸导出，上下左右各留出血位；
      // 与编辑画布“线稿图拉伸铺满”的所见即所得一致。预览合成图与 web 降级
      // 路径保持屏幕级分辨率，解析失败时同样回退，不阻塞用户流程。
      // exportPixelSize = 线稿区像素(合成/native 目标)；exportRenderSize =
      // 导出画布渲染尺寸(点/dp)。两平台 view-shot 输出像素语义不同
      // (iOS width/height 被当“点”再乘屏密度、Android 精确当像素)，
      // 统一改为“画布渲染成像素/屏密度、截图按画布物理尺寸输出”，
      // 使两端截图像素都恰好等于线稿像素，避免 iOS 导出 3 倍大文件。
      let exportPixelSize: { width: number; height: number } | null = null;
      let exportRenderSize: { width: number; height: number } | null = null;

      try {
        if (result === "tmpfile" && mode !== "composite") {
          const lineArtSize = await resolveLineArtPixelSize(
            latestDraft.product.caseLineImageUri,
          );

          if (lineArtSize) {
            // 出血位受 FACTORY_EXPORT_BLEED_ENABLED 开关控制;禁用时导出图 = 线稿区
            // 实际像素,与编辑预览严格所见即所得(合成时居中放入定位图,四周留白)。
            const bleedPx = FACTORY_EXPORT_BLEED_ENABLED
              ? FACTORY_BLEED_EXPORT_PX
              : 0;
            exportPixelSize = {
              width: lineArtSize.width + bleedPx * 2,
              height: lineArtSize.height + bleedPx * 2,
            };
            // RN 长度单位是"点/dp":物理像素 = 点/dp × 屏密度。渲染尺寸取
            // 像素/屏密度,view-shot 不传 width/height 时按画布物理尺寸输出,
            // 即两平台都得到 exportPixelSize 像素;少部分机型密度非整数引起
            // 的 1px 舍入由合成侧的 targetWidth/targetHeight(精确线稿像素)兜底。
            exportRenderSize = {
              width: Math.round(exportPixelSize.width / PixelRatio.get()),
              height: Math.round(exportPixelSize.height / PixelRatio.get()),
            };
          }
        }

        setExportCanvasSize(exportRenderSize);

        // 本地素材已在编辑画布中完成解码。导出只等待 React 提交新模式和
        // 原生完成一轮布局，不再依赖 Android MaskedView 不稳定的 onLoadEnd。
        await waitForNextFrame();
        await waitForExportCanvasReady(exportCanvasReadyRef);
        await waitForNextFrame(30);
        const captureTargetRef =
          result === "data-uri" && mode !== "composite"
            ? exportTextureAtlasRef.current
            : exportCanvasRef.current;

        if (!captureTargetRef) {
          throw new Error("export canvas is unavailable");
        }

        const captureOptions: Parameters<typeof captureRefWithTimeout>[1] = {
          format: "png",
          quality: 1,
          result,
        };

        if (exportPixelSize) {
          // 不再传 width/height:iPhone 密度为 2/3,view-shot 会把该值当“点”
          // 输出 width×密度 像素(文件 3 倍偏大,Android 又精确当像素,行为不一致);
          // 画布已按像素/密度渲染,交由画布物理尺寸决定输出像素。
          captureOptions.useRenderInContext = true;
        } else if (captureTargetRef === exportCanvasRef.current) {
          // 离屏导出画布统一走 renderInContext:composite 预览图同样在屏幕外渲染。
          // iOS Fabric 下 drawViewHierarchyInRect:afterScreenUpdates: 对离屏大视图
          // 返回失败（"The view cannot be captured..."），renderInContext 官方注释
          // 明确 work for large views，success 恒 YES；Android 忽略该参数不受影响。
          captureOptions.useRenderInContext = true;
        }

        return await captureRefWithTimeout(captureTargetRef, captureOptions);
      } finally {
        setExportCanvasSize(null);
        setExportCanvasMounted(false);
        exportCanvasReadyRef.current = false;
        await waitForNextFrame(20);
        setExportDraftSnapshot(null);
      }
    },
    [getCurrentDraft],
  );

  const performCaptureOrderPrintImages = useCallback(
    async (options?: { textureResult?: ExportCaptureResult }) => {
      const textureResult = options?.textureResult ?? "tmpfile";

      try {
        await waitForNextFrame(80);
        const compositeUri = await captureCanvasForExport("composite");

        if (!isDualMode) {
          const foregroundUri = await captureCanvasForExport(
            "foreground",
            textureResult,
          );

          if (!compositeUri || !foregroundUri) {
            throw new Error("single-layer export is incomplete");
          }

          return {
            renderedPreviewUri: compositeUri,
            printImg1Uri: foregroundUri,
            printImg2Uri: undefined,
          };
        }

        const backgroundUri = await captureCanvasForExport(
          "background",
          textureResult,
        );
        const foregroundUri = await captureCanvasForExport(
          "foreground",
          textureResult,
        );

        if (!compositeUri || !backgroundUri || !foregroundUri) {
          throw new Error("dual-layer export is incomplete");
        }

        return {
          renderedPreviewUri: compositeUri,
          printImg1Uri: backgroundUri,
          printImg2Uri: foregroundUri,
        };
      } finally {
        setExportLayerMode("composite");
      }
    },
    [captureCanvasForExport, isDualMode],
  );

  const captureOrderPrintImages = useCallback(
    async (options?: { textureResult?: ExportCaptureResult }) => {
      const previousTask = exportQueueRef.current;
      const currentTask = previousTask
        .catch(() => undefined)
        .then(() => performCaptureOrderPrintImages(options));

      exportQueueRef.current = currentTask.then(
        () => undefined,
        () => undefined,
      );

      return currentTask;
    },
    [performCaptureOrderPrintImages],
  );

  /**
   * 提交制作必须拿到完整的最新导出结果。
   * 原生 Image 在 iOS/Android 上可能在导出画布首次挂载后才完成解码，
   * 因此一次 capture 失败不能被当作业务失败；这里允许有限次数重试。
   * 不回退旧导出结果，避免用户刚改完图却提交了旧成图。
   * 重试耗尽必须退出 loading，不能让页面永久停留在“正在生成”。
   */
  const captureOrderPrintImagesForSubmit = useCallback(async () => {
    for (let attempt = 1; attempt <= SUBMIT_EXPORT_MAX_ATTEMPTS; attempt += 1) {
      try {
        return await captureOrderPrintImages();
      } catch (error) {
        if (
          submitExportCancelledRef.current ||
          attempt === SUBMIT_EXPORT_MAX_ATTEMPTS
        ) {
          throw error;
        }

        debugLog(
          "diy-editor",
          "submit export retry",
          {
            attempt,
            message: error instanceof Error ? error.message : String(error),
          },
          "warn",
        );

        await waitBeforeExportRetry(attempt);
      }
    }

    throw new Error("DIY submit export retry limit reached");
  }, [captureOrderPrintImages]);

  /**
   * 打开预览。
   */
  const handleOpenPreview = useCallback(async () => {
    if (previewOpeningRef.current) {
      return;
    }

    if (pendingCutoutAsset) {
      showGlobalToast("请先确认或取消当前抠图结果");
      return;
    }

    const currentDraft = getCurrentDraft() ?? draft;
    if (
      !currentDraft ||
      !hasRequiredDiyPreviewBackground(currentDraft.product.craftMode, {
        hasBackgroundContent: hasVisibleSceneContent(
          currentDraft.scenes.background.elements,
        ),
        hasForegroundContent: hasVisibleSceneContent(
          currentDraft.scenes.foreground.elements,
        ),
      })
    ) {
      showGlobalToast("请先设置背景图");
      return;
    }

    previewOpeningRef.current = true;
    setPreviewing(true);
    closeAllEditorPopups();
    const requestToken = previewRequestTokenRef.current + 1;
    previewRequestTokenRef.current = requestToken;
    InteractionManager.runAfterInteractions(() => {
      void (async () => {
        let didNavigate = false;

        try {
          const latestDraft = getCurrentDraft() ?? draft;
          const hasAnyVisibleContent = Boolean(
            latestDraft &&
            [
              ...latestDraft.scenes.background.elements,
              ...latestDraft.scenes.foreground.elements,
            ].some((element) => element.visible),
          );
          let exportImages:
            | Awaited<ReturnType<typeof captureOrderPrintImages>>
            | undefined;
          let liveCaptureError: unknown;

          if (hasAnyVisibleContent) {
            try {
              exportImages = await captureOrderPrintImages({
                textureResult: "tmpfile",
              });
            } catch (error) {
              liveCaptureError = error;
              debugLog(
                "diy-editor",
                "live preview capture failed, trying persisted images",
                {
                  message:
                    error instanceof Error ? error.message : String(error),
                },
                "warn",
              );
            }
          }

          const previewImages =
            exportImages ??
            (latestDraft?.renderedPreviewUri && latestDraft.printImg1Uri
              ? {
                  renderedPreviewUri: latestDraft.renderedPreviewUri,
                  printImg1Uri: latestDraft.printImg1Uri,
                  printImg2Uri: latestDraft.printImg2Uri,
                }
              : undefined);
          const uri =
            previewImages?.renderedPreviewUri ??
            latestDraft?.product.caseBackImageUri ??
            latestDraft?.product.caseBaseImageUri;

          if (hasAnyVisibleContent && !uri) {
            throw liveCaptureError ?? new Error("preview image is unavailable");
          }

          if (previewRequestTokenRef.current !== requestToken) {
            return;
          }

          const hasForegroundContent = latestDraft
            ? hasVisibleSceneContent(latestDraft.scenes.foreground.elements)
            : false;
          const previewTextures = buildDiyPreviewTextures({
            craftMode: isDualMode ? "dual" : "single",
            printImg1Uri: previewImages?.printImg1Uri,
            printImg2Uri: previewImages?.printImg2Uri,
            hasForegroundContent,
          });
          const sessionId = createPreviewSession({
            source: "editor",
            title: "预览",
            imageUri: uri,
            modelUrl: latestDraft?.product.caseModelGlbUri,
            modelName: latestDraft?.product.modelName,
            brandName: latestDraft?.product.brandName,
            brandLogoUri: latestDraft?.product.brandLogoUri,
            effectLabel: latestDraft?.product.effectLabel,
            materialLabel: latestDraft?.product.materialLabel,
            baseTextureUri:
              latestDraft?.product.caseBackImageUri ??
              latestDraft?.product.caseBaseImageUri,
            caseMaterialTextureUri: latestDraft?.product.caseMaterialImageUri,
            maskTextureUri: latestDraft?.product.caseMaskImageUri,
            ...previewTextures,
            texturesReady: true,
            allowZRotation: false,
          });
          router.push({
            pathname: "/design-preview",
            params: { sessionId },
          });
          didNavigate = true;
          previewOpeningRef.current = false;
          setPreviewing(false);
        } catch {
          showGlobalToast("预览生成失败，请稍后重试");
        } finally {
          if (!didNavigate) {
            previewOpeningRef.current = false;
            setPreviewing(false);
          }
        }
      })();
    });
  }, [
    captureOrderPrintImages,
    closeAllEditorPopups,
    draft,
    getCurrentDraft,
    isDualMode,
    pendingCutoutAsset,
    router,
  ]);

  /**
   * 立即保存。
   */
  const handleSave = useCallback(
    async (options?: { showLoading?: boolean }) => {
      const showLoading = options?.showLoading !== false;

      if (showLoading && manualSaveInFlightRef.current) {
        return;
      }

      const startedAt = Date.now();
      if (showLoading) {
        manualSaveInFlightRef.current = true;
        setManualSaveLoading(true);
      }

      try {
        let exportImages:
          | Awaited<ReturnType<typeof captureOrderPrintImages>>
          | undefined;

        for (
          let attempt = 1;
          attempt <= SAVE_EXPORT_MAX_ATTEMPTS;
          attempt += 1
        ) {
          try {
            exportImages = await captureOrderPrintImages({
              textureResult: SAVED_EXPORT_CAPTURE_RESULT,
            });
            break;
          } catch (error) {
            if (attempt === SAVE_EXPORT_MAX_ATTEMPTS) {
              throw error;
            }

            debugLog(
              "diy-editor",
              "retrying saved export capture after transient failure",
              {
                attempt,
                message: error instanceof Error ? error.message : String(error),
              },
              "warn",
            );
            await waitBeforeExportRetry(attempt);
          }
        }

        if (!exportImages) {
          throw new Error("saved export is unavailable");
        }

        const savedDraft = await saveNow({
          ...exportImages,
        });

        if (!savedDraft || !hasCompleteDraftExport(savedDraft, isDualMode)) {
          throw new Error("saved draft export is incomplete");
        }

        return savedDraft;
      } catch {
        // 保存失败已由编辑器状态承接，避免频繁点击时弹出原生提示。
        return null;
      } finally {
        if (showLoading) {
          const remainingLoadingMs =
            MANUAL_SAVE_MIN_LOADING_MS - (Date.now() - startedAt);

          if (remainingLoadingMs > 0) {
            await new Promise<void>((resolve) =>
              setTimeout(resolve, remainingLoadingMs),
            );
          }

          manualSaveInFlightRef.current = false;
          setManualSaveLoading(false);
        }
      }
    },
    [captureOrderPrintImages, isDualMode, saveNow],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        if (
          hasEditableContent &&
          !nativePickerActiveRef.current &&
          !submitting &&
          !leaving &&
          !previewOpeningRef.current
        ) {
          backgroundCheckpointPendingRef.current = true;
        }
        return;
      }

      if (!backgroundCheckpointPendingRef.current) {
        return;
      }

      backgroundCheckpointPendingRef.current = false;
      InteractionManager.runAfterInteractions(() => {
        void handleSave({ showLoading: false });
      });
    });

    return () => subscription.remove();
  }, [handleSave, hasEditableContent, leaving, submitting]);

  /** 精调确认是最终图进入草稿首页的保存边界。 */
  const handleConfirmFineEditor = useCallback(async () => {
    if (fineEditorConfirming || submitting || leaving) {
      return;
    }

    setFineEditorConfirming(true);

    try {
      if (hasEditorLayers) {
        const savedDraft = await handleSave({ showLoading: false });

        if (!savedDraft) {
          throw new Error("fine editor draft save failed");
        }
      }

      closeTool();
      selectElement(undefined);
      setWorkspaceMode("overview");
    } catch (error) {
      debugLog(
        "diy-editor",
        "fine editor return save failed",
        { message: error instanceof Error ? error.message : String(error) },
        "warn",
      );
      showGlobalToast("保存设计失败，请稍后重试");
    } finally {
      setFineEditorConfirming(false);
    }
  }, [
    closeTool,
    fineEditorConfirming,
    handleSave,
    hasEditorLayers,
    leaving,
    selectElement,
    submitting,
  ]);

  /**
   * 精调页统一删除入口。删除最后一个图层后，先让画布完成删除事务，
   * 再于下一帧返回概览页，避免空精调页残留或 Fabric 同帧卸载闪动。
   */
  const handleDeleteEditorElement = useCallback(
    (elementId: string) => {
      const currentDraft = getCurrentDraft();
      const totalElementCount = currentDraft
        ? currentDraft.scenes.background.elements.length +
          currentDraft.scenes.foreground.elements.length
        : 0;
      const shouldReturnToOverview =
        workspaceMode === "fine-editor" && totalElementCount <= 1;

      deleteElementById(elementId);

      if (!shouldReturnToOverview) {
        return;
      }

      closeTool();
      selectElement(undefined);
      requestAnimationFrame(() => {
        setWorkspaceMode("overview");
      });
    },
    [
      closeTool,
      deleteElementById,
      getCurrentDraft,
      selectElement,
      workspaceMode,
    ],
  );

  /**
   * 双击图片：一键铺满画布或还原 contain 居中，并用 toast 反馈结果。
   */
  const handleDoubleTapFillImage = useCallback(
    (elementId: string) => {
      const nextContentMode = toggleFillImage(elementId);
      if (nextContentMode === "cover") {
        showGlobalToast("已铺满画布，再次双击可还原");
      } else if (nextContentMode === "contain") {
        showGlobalToast("已还原居中");
      }
    },
    [toggleFillImage],
  );

  const runImagePicker = useCallback(
    async (source: "library" | "camera") => {
      nativePickerActiveRef.current = true;

      try {
        return await addImageFromPicker(source);
      } finally {
        nativePickerActiveRef.current = false;
      }
    },
    [addImageFromPicker],
  );

  const launchPendingImagePicker = useCallback(() => {
    if (imagePickerLaunchTimeoutRef.current) {
      clearTimeout(imagePickerLaunchTimeoutRef.current);
      imagePickerLaunchTimeoutRef.current = null;
    }

    const source = pendingImagePickerSourceRef.current;
    pendingImagePickerSourceRef.current = null;

    if (!source) {
      return;
    }

    void runImagePicker(source);
  }, [runImagePicker]);

  const handleSelectImageSource = useCallback(
    (source: "library" | "camera") => {
      pendingImagePickerSourceRef.current = source;
      closeTool();

      // BottomSheet 的原生 Modal 通常由 onAfterClose 驱动选择器；部分设备在
      // 快速关闭时可能丢失动画完成回调，短延时仅作为幂等兜底。
      if (imagePickerLaunchTimeoutRef.current) {
        clearTimeout(imagePickerLaunchTimeoutRef.current);
      }
      imagePickerLaunchTimeoutRef.current = setTimeout(() => {
        launchPendingImagePicker();
      }, 220);
    },
    [closeTool, launchPendingImagePicker],
  );

  const handleAfterCloseImagePanel = useCallback(() => {
    launchPendingImagePicker();
  }, [launchPendingImagePicker]);

  useEffect(() => {
    return () => {
      if (imagePickerLaunchTimeoutRef.current) {
        clearTimeout(imagePickerLaunchTimeoutRef.current);
      }
    };
  }, []);

  const handleRequestLeave = useCallback(() => {
    if (leaving || submitting) {
      return;
    }

    if (pendingCutoutAsset) {
      showGlobalToast("请先确认或取消当前抠图结果");
      return;
    }

    closeAllEditorPopups();

    if (!hasUnsavedChanges) {
      if (shouldReturnHomeFromLoginFlow) {
        router.replace("/home");
        return;
      }

      if (router.canGoBack()) {
        router.back();
        return;
      }

      router.replace("/home");
      return;
    }

    setLeaveConfirmVisible(true);
  }, [
    closeAllEditorPopups,
    hasUnsavedChanges,
    leaving,
    pendingCutoutAsset,
    router,
    shouldReturnHomeFromLoginFlow,
    submitting,
  ]);

  const handleConfirmLeave = useCallback(async () => {
    if (leaving) {
      return;
    }

    setLeaving(true);
    try {
      await waitForNextFrame();
      if (hasEditableContent) {
        const savedDraft = await handleSave({ showLoading: false });

        if (!savedDraft) {
          throw new Error("leave export failed");
        }
      }
    } catch {
      setLeaving(false);
      return;
    }

    if (shouldReturnHomeFromLoginFlow) {
      router.replace("/home");
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace("/home");
  }, [
    handleSave,
    hasEditableContent,
    leaving,
    router,
    shouldReturnHomeFromLoginFlow,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") {
        return undefined;
      }

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          if (workspaceMode === "fine-editor") {
            void handleConfirmFineEditor();
          } else {
            handleRequestLeave();
          }
          return true;
        },
      );

      return () => subscription.remove();
    }, [handleConfirmFineEditor, handleRequestLeave, workspaceMode]),
  );

  /** 提交制作后直接进入订单确认，订单页继续承接登录和支付。 */
  const handleSubmit = useCallback(async () => {
    if (submitting) {
      return;
    }

    if (pendingCutoutAsset) {
      showGlobalToast("请先确认或取消当前抠图结果");
      return;
    }

    let submitStage = "prepare";

    try {
      setMissingForegroundConfirmVisible(false);
      closeAllEditorPopups();
      setSubmitting(true);
      // 每次提交都在当前页面的隐藏导出画布重新生成组合预览和印刷图。
      // 不能复用旧缩略图，否则慢速图片加载期间曾截到的裸机图会一路带到订单。
      await waitForNextFrame();
      submitStage = "capture";
      const exportImages = await captureOrderPrintImagesForSubmit();
      submitStage = "save";
      const savedDraft = await submitDraft({
        ...exportImages,
      });

      if (!savedDraft) {
        throw new Error("submit draft failed");
      }
      router.replace({
        pathname: "/order-confirm",
        params: { draftId: savedDraft.draftId },
      });
    } catch (error) {
      debugLog(
        "diy-editor",
        "submit failed",
        {
          stage: submitStage,
          mode,
          message: error instanceof Error ? error.message : String(error),
        },
        "error",
      );
      if (submitStage === "capture") {
        showGlobalToast("成品生成失败，请返回编辑页重试");
      } else {
        showGlobalToast("设计保存失败，请稍后重试");
      }
    } finally {
      setSubmitting(false);
    }
  }, [
    captureOrderPrintImagesForSubmit,
    closeAllEditorPopups,
    mode,
    pendingCutoutAsset,
    router,
    submitDraft,
    submitting,
  ]);

  const handleRequestSubmit = useCallback(() => {
    if (leaving || submitting) {
      return;
    }

    if (pendingCutoutAsset) {
      showGlobalToast("请先确认或取消当前抠图结果");
      return;
    }

    if (!hasEditableContent) {
      showGlobalToast("请先添加设计图，再提交制作");
      return;
    }

    closeAllEditorPopups();
    const currentDraft = getCurrentDraft() ?? draft;
    const foregroundMissing =
      isDualMode &&
      currentDraft &&
      !hasVisibleSceneContent(currentDraft.scenes.foreground.elements);

    if (foregroundMissing) {
      setMissingForegroundConfirmVisible(true);
      return;
    }

    void handleSubmit();
  }, [
    closeAllEditorPopups,
    draft,
    getCurrentDraft,
    handleSubmit,
    hasEditableContent,
    isDualMode,
    leaving,
    pendingCutoutAsset,
    submitting,
  ]);

  /**
   * 点击画布元素时自动切换到对应场景。
   */
  const handlePressElement = useCallback(
    (element: DiyElement) => {
      if (!isDualMode && element.scene !== "foreground") {
        return;
      }

      if (isDualMode && draft?.activeScene !== element.scene) {
        return;
      }

      selectElement(element.id);
    },
    [draft?.activeScene, isDualMode, selectElement],
  );

  /**
   * 双击已选中的文字后，直接打开文字编辑输入。
   */
  const handleOpenSelectedTextEditor = useCallback(() => {
    if (!selectedTextElement) {
      return;
    }

    if (HIDDEN_DIY_TOOL_KEYS.has("text")) {
      return;
    }

    setTextDraft(selectedTextElement.text);
    openTool("text");
  }, [openTool, selectedTextElement, setTextDraft]);

  const handleCutoutSelectedImage = useCallback(async () => {
    if (fineEditorConfirming || isCuttingOut || selectedElement?.type !== "image") {
      return;
    }

    const sourceUri = assetUriMap[selectedElement.assetId];

    if (!sourceUri) {
      setErrorMessage("未找到原始图片，请重新添加后再试。");
      return;
    }

    setSelectedImageCutoutState({ status: "processing", sourceUri });
    const result = await cutoutSelectedImage();

    if (!result) {
      setSelectedImageCutoutState(null);
      return;
    }

    if (result.status === "failure") {
      setSelectedImageCutoutState({
        status: "failure",
        sourceUri: result.sourceUri,
        message: result.message,
      });
      return;
    }

    setSelectedImageCutoutState({
      status: "success",
      sourceUri: result.sourceUri,
      resultUri: result.resultUri,
      preparedCutout: result.preparedCutout,
    });
  }, [
    assetUriMap,
    cutoutSelectedImage,
    fineEditorConfirming,
    isCuttingOut,
    selectedElement,
    setErrorMessage,
  ]);

  const handleConfirmSelectedImageCutout = useCallback(async () => {
    const preparedCutout = selectedImageCutoutState?.preparedCutout;

    if (!preparedCutout || isCuttingOut) {
      return;
    }

    const result = await confirmSelectedImageCutout(preparedCutout);

    if (!result) {
      return;
    }

    if (result.status === "failure") {
      setSelectedImageCutoutState({
        status: "failure",
        sourceUri: result.sourceUri,
        message: result.message,
      });
      return;
    }

    setSelectedImageCutoutState(null);
  }, [confirmSelectedImageCutout, isCuttingOut, selectedImageCutoutState]);

  const buildCutoutGuideReturnTo = useCallback(() => {
    const returnToParams = new URLSearchParams();
    if (currentDraftId) {
      returnToParams.set("draftId", currentDraftId);
    } else {
      if (modelName) {
        returnToParams.set("model", modelName);
      }
      if (brandName) {
        returnToParams.set("brand", brandName);
      }
    }
    returnToParams.set("openCutoutGuide", "1");
    return `/diy-editor?${returnToParams.toString()}`;
  }, [brandName, currentDraftId, modelName]);

  /**
   * 切换工具面板，点击同一个工具时收起。
   */
  const handlePressTool = useCallback(
    (tool: DiyToolKey) => {
      if (fineEditorConfirming) {
        return;
      }

      if (HIDDEN_DIY_TOOL_KEYS.has(tool)) {
        closeTool();
        return;
      }

      if (uiState.activeTool === tool) {
        closeTool();
        return;
      }

      if (tool !== "layers" && isAtElementLimit) {
        setErrorMessage(DIY_ELEMENT_LIMIT_MESSAGE);
        closeTool();
        return;
      }

      if (tool === "cutout" && !requireLogin(buildCutoutGuideReturnTo())) {
        closeAllEditorPopups();
        return;
      }

      if (tool === "cutout") {
        setCutoutPanelMode(
          cutoutLibraryAssets.length > 0 ? "library" : "guide",
        );
      }

      openTool(tool);
    },
    [
      buildCutoutGuideReturnTo,
      closeAllEditorPopups,
      closeTool,
      cutoutLibraryAssets.length,
      fineEditorConfirming,
      isAtElementLimit,
      openTool,
      requireLogin,
      setErrorMessage,
      uiState.activeTool,
    ],
  );

  /**
   * 文字面板提交。
   */
  const handleSubmitText = useCallback(() => {
    const nextText = textDraft.trim();

    if (!nextText) {
      Alert.alert("请输入文字", "文字内容不能为空。");
      return;
    }

    if (selectedTextElement) {
      updateSelectedTextContent(nextText);
      closeTool();
      return;
    }

    addTextElement(nextText, textStyleDraft);
  }, [
    addTextElement,
    closeTool,
    selectedTextElement,
    textDraft,
    textStyleDraft,
    updateSelectedTextContent,
  ]);

  /**
   * 抠图工具点击上传时，先切到说明视图。
   */
  const handleOpenCutoutGuide = useCallback(() => {
    const isLoggedIn = requireLogin(buildCutoutGuideReturnTo());

    if (!isLoggedIn) {
      closeAllEditorPopups();
      return;
    }

    setCutoutPanelMode("guide");
  }, [buildCutoutGuideReturnTo, closeAllEditorPopups, requireLogin]);

  /**
   * 关闭抠图面板。
   */
  const handleCloseCutoutPanel = useCallback(() => {
    setCutoutPanelMode("library");
    closeTool();
  }, [closeTool]);

  const handleCancelPendingCutout = useCallback(() => {
    void dismissPendingCutout();
  }, [dismissPendingCutout]);

  const handleConfirmPendingCutout = useCallback(() => {
    if (!pendingCutoutAsset?.id) {
      return;
    }

    void addCutoutToCanvas(pendingCutoutAsset.id);
  }, [addCutoutToCanvas, pendingCutoutAsset?.id]);

  const handleBlockedPendingCutoutClose = useCallback(() => {
    showGlobalToast("请先确认或取消当前抠图结果");
  }, []);

  /**
   * 阅读抠图说明后，正式进入选图与裁剪流程。
   */
  const handleAcknowledgeCutoutGuide = useCallback(() => {
    if (cutoutPickerLaunchLockedRef.current) {
      return;
    }

    cutoutPickerLaunchLockedRef.current = true;
    pendingCutoutPickerLaunchRef.current = true;
    setCutoutPanelMode("library");
    closeTool();
  }, [closeTool]);

  /**
   * 只有在抠图面板真正关闭之后，才去拉起系统相册。
   * 这样可以避免 Android 下弹层遮罩和系统面板抢占焦点导致的卡死。
   */
  const handleAfterCloseCutoutPanel = useCallback(() => {
    if (!pendingCutoutPickerLaunchRef.current) {
      return;
    }

    pendingCutoutPickerLaunchRef.current = false;

    if (cutoutPickerLaunchTimeoutRef.current) {
      clearTimeout(cutoutPickerLaunchTimeoutRef.current);
    }

    cutoutPickerLaunchTimeoutRef.current = setTimeout(() => {
      cutoutPickerLaunchTimeoutRef.current = null;
      InteractionManager.runAfterInteractions(() => {
        nativePickerActiveRef.current = true;
        void addCutoutFromPicker().finally(() => {
          nativePickerActiveRef.current = false;
          cutoutPickerLaunchLockedRef.current = false;
        });
      });
    }, 120);
  }, [addCutoutFromPicker]);

  /**
   * 删除图库中的单个抠图结果。
   */
  const handleDeleteCutoutAsset = useCallback(
    (assetId: string) => {
      void removeCutoutAsset(assetId);
    },
    [removeCutoutAsset],
  );

  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#F2F2F2",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: "#222222", fontSize: scaleSize(14) }}>
          正在加载 DIY 编辑器...
        </Text>
      </View>
    );
  }

  if (!draft || !activeScene) {
    return (
      <View style={{ flex: 1, backgroundColor: "#F2F2F2" }}>
        <View
          style={{
            paddingTop: insets.top,
            height: insets.top + scaleSize(52),
            justifyContent: "center",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={12}
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace("/home");
              }
            }}
            style={{
              marginLeft: scaleSize(14),
              width: scaleSize(36),
              height: scaleSize(36),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DiyBackIcon size={scaleSize(22)} color="#222222" />
          </Pressable>
        </View>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: scaleSize(32),
          }}
        >
          <Text
            style={{
              color: "#222222",
              fontSize: scaleSize(15),
              textAlign: "center",
            }}
          >
            当前设计加载失败，请返回首页重新进入
          </Text>
        </View>
      </View>
    );
  }

  const renderExportCanvas = () => {
    if (!exportCanvasMounted || !exportDraftSnapshot) {
      return null;
    }

    // 高分辨率工厂图导出:画布 = 线稿区(出血禁用时)或线稿区 + 四周出血。
    // 元素坐标系与线稿区对齐(编辑画布"线稿铺满"的所见即所得),出血偏移作为
    // 元素渲染原点;铺满画布的 cover 背景图向外扩出血逻辑量覆盖出血带。
    // 出血禁用时 exportBleedPx=0,全部几何退化为"导出图=所见即所得"。
    const exportBleedPx =
      exportCanvasSize && FACTORY_EXPORT_BLEED_ENABLED
        ? FACTORY_BLEED_EXPORT_PX
        : 0;
    const exportContentWidth = exportCanvasSize
      ? exportCanvasSize.width - exportBleedPx * 2
      : undefined;
    const exportContentHeight = exportCanvasSize
      ? exportCanvasSize.height - exportBleedPx * 2
      : undefined;
    // displayScale 与内容区对齐，保证 scaleCanvasValue 系计算与元素渲染同一坐标系。
    const exportDisplayScale = exportContentWidth
      ? exportContentWidth / scaleSize(DIY_CANVAS_WIDTH)
      : canvasDisplayScale;
    // 出血换算回逻辑坐标,用于满幅背景元素外扩(transform 是逻辑单位)。
    const bleedLogicX = exportContentWidth
      ? (exportBleedPx * DIY_CANVAS_WIDTH) / exportContentWidth
      : 0;
    const bleedLogicY = exportContentHeight
      ? (exportBleedPx * DIY_CANVAS_HEIGHT) / exportContentHeight
      : 0;
    const expandExportScene = (
      scene: DiyDraft["scenes"][keyof DiyDraft["scenes"]],
    ) => {
      if (bleedLogicX <= 0 || bleedLogicY <= 0) {
        return scene;
      }

      return {
        ...scene,
        elements: scene.elements.map((element) => {
          if (!isFullBleedCoverImageElement(element)) {
            return element;
          }

          const transform = element.transform;

          return {
            ...element,
            transform: {
              ...transform,
              x: transform.x - bleedLogicX,
              y: transform.y - bleedLogicY,
              width: transform.width + bleedLogicX * 2,
              height: transform.height + bleedLogicY * 2,
            },
          };
        }),
      };
    };

    return (
      <View
        collapsable={false}
        pointerEvents="none"
        style={{
          position: "absolute",
          left: -canvasRenderHeight - scaleSize(240),
          top: insets.top + scaleEditorSize(DIY_CANVAS_FRAME_TOP),
        }}
      >
        <View
          ref={exportTextureAtlasRef}
          collapsable={false}
          renderToHardwareTextureAndroid
          needsOffscreenAlphaCompositing
          style={{
            width: canvasRenderHeight,
            height: canvasRenderHeight,
            backgroundColor: "rgba(0,0,0,0)",
            overflow: "hidden",
            alignItems: "flex-start",
            justifyContent: "flex-start",
          }}
        >
          <DiyEditorCanvas
            key={`${exportDraftSnapshot.updatedAt}:${exportLayerMode}`}
            ref={exportCanvasRef}
            backgroundScene={expandExportScene(
              exportDraftSnapshot.scenes.background,
            )}
            foregroundScene={expandExportScene(
              exportDraftSnapshot.scenes.foreground,
            )}
            selectedElement={undefined}
            assetUriMap={assetUriMap}
            onPressElement={() => {}}
            onPressEmpty={() => {}}
            onBeginGesture={() => {}}
            onUpdateTransform={() => {}}
            onFinishGesture={() => {}}
            viewportScale={1}
            displayScale={exportDisplayScale}
            renderWidth={exportCanvasSize?.width}
            renderHeight={exportCanvasSize?.height}
            renderContentWidth={exportContentWidth}
            renderContentHeight={exportContentHeight}
            renderContentOffsetX={exportBleedPx}
            renderContentOffsetY={exportBleedPx}
            interactiveSceneKey={undefined}
            showBackgroundLayer={
              exportLayerMode === "background" ||
              (exportLayerMode === "composite" && isDualMode)
            }
            showForegroundLayer={
              exportLayerMode === "foreground" ||
              // 组合导出必须包含双层设计，不能跟随当前正在编辑的场景隐藏另一层。
              exportLayerMode === "composite"
            }
            backgroundLayerOpacity={1}
            showCaseOverlay={exportLayerMode === "composite"}
            caseBaseImageUri={exportDraftSnapshot.product.caseBaseImageUri}
            caseBackImageUri={exportDraftSnapshot.product.caseBackImageUri}
            // 导出图由真机图 + 镜头编辑图 + 用户背景/前景图组成；线稿只用于精调页。
            caseMaskImageUri={exportDraftSnapshot.product.caseMaskImageUri}
            transparentBackground={exportLayerMode !== "composite"}
            ignoreElementOpacity
            onRenderReadyChange={(ready) => {
              exportCanvasReadyRef.current = ready;
            }}
          />
        </View>
      </View>
    );
  };

  if (workspaceMode === "overview") {
    return (
      <>
        <StatusBar style="dark" translucent backgroundColor="transparent" />
        <DiyEditorOverview
          draft={draft}
          mode={mode}
          assetUriMap={assetUriMap}
          submitting={submitting}
          previewing={previewing}
          onBack={handleRequestLeave}
          onSelectScene={(scene) => {

            if (profile && !profile?.isLoggedIn) {
              router.push({
                pathname: "/mine-login",
                params: {
                  returnTo: currentReturnTo || "/mine",
                },
              });
              return;
            }

            if (
              scene === "foreground" &&
              !draft.summary.hasBackgroundContent &&
              !draft.summary.hasForegroundContent
            ) {
              showGlobalToast("请先完成背景图设计");
              return;
            }
            selectScene(scene);
            selectElement(undefined);
          }}
          onEdit={() => {
            if (profile && !profile?.isLoggedIn) {
              router.push({
                pathname: "/mine-login",
                params: {
                  returnTo: currentReturnTo || "/mine",
                },
              });
              return;
            }

            setRulerMode("scale");
            setWorkspaceMode("fine-editor");
          }}
          onUpload={(source) => {

            if (profile && !profile?.isLoggedIn) {
              router.push({
                pathname: "/mine-login",
                params: {
                  returnTo: currentReturnTo || "/mine",
                },
              });
              return;
            }

            void runImagePicker(source).then((didAddImage) => {
              if (!didAddImage) return;
              setRulerMode("scale");
              setWorkspaceMode("fine-editor");
            });
          }}
          onPreview={handleOpenPreview}
          onNext={() => {
            selectScene("foreground");
            selectElement(undefined);
          }}
          onSubmit={handleRequestSubmit}
        />
        {renderExportCanvas()}
        <DiyMissingForegroundDialog
          visible={missingForegroundConfirmVisible}
          submitting={submitting}
          onCancel={() => setMissingForegroundConfirmVisible(false)}
          onConfirm={() => void handleSubmit()}
        />
        <DiyLeaveConfirmSheet
          visible={leaveConfirmVisible}
          saving={leaving}
          onClose={() => {
            if (!leaving) setLeaveConfirmVisible(false);
          }}
          onContinueEdit={() => {
            if (!leaving) setLeaveConfirmVisible(false);
          }}
          onSaveAndLeave={handleConfirmLeave}
        />
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#F2F2F2" }}>
      <StatusBar style="dark" translucent backgroundColor="transparent" />
      <View
        pointerEvents="box-none"
        style={{
          paddingTop: insets.top,
          height: insets.top + scaleSize(52),
          justifyContent: "center",
          position: "relative",
          zIndex: 100,
          elevation: 100,
        }}
      >
        <Pressable
          accessibilityRole="button"
          disabled={fineEditorConfirming}
          hitSlop={12}
          onPress={() => {
            if (fineEditorConfirming) {
              return;
            }
            void handleConfirmFineEditor();
          }}
          style={{
            position: "absolute",
            left: scaleSize(14),
            top: insets.top + scaleSize(14),
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: "center",
            justifyContent: "center",
            zIndex: 101,
            elevation: 101,
          }}
        >
          <DiyBackIcon size={scaleSize(24)} />
        </Pressable>
        <Text
          style={{
            color: "#15171E",
            fontSize: scaleSize(16),
            fontWeight: "500",
            textAlign: "center",
          }}
        >
          {isDualMode
            ? `编辑-${draft.activeScene === "background" ? "背景图" : "前景图"}`
            : "编辑"}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="360°View"
          accessibilityState={{
            disabled:
              fineEditorConfirming || previewing || !hasPreviewBackground,
          }}
          disabled={fineEditorConfirming || previewing || !hasPreviewBackground}
          onPress={handleOpenPreview}
          hitSlop={10}
          style={{
            position: "absolute",
            right: scaleSize(12),
            top: insets.top + scaleSize(10),
            width: scaleSize(32),
            height: scaleSize(32),
            alignItems: "center",
            justifyContent: "center",
            opacity:
              fineEditorConfirming || previewing || !hasPreviewBackground
                ? 0.45
                : 1,
            zIndex: 101,
            elevation: 101,
          }}
        >
          <Image
            source={FINE_EDITOR_360_ICON}
            style={{ width: scaleSize(24), height: scaleSize(24) }}
          />
        </Pressable>
      </View>

      <View
        onLayout={(event) => {
          setEditorViewportHeight(event.nativeEvent.layout.height);
        }}
        style={{
          flex: 1,
          width: contentWidth,
          alignSelf: "center",
          position: "relative",
          zIndex: 1,
          justifyContent: "center",
          // 精调素材可移出手机壳轮廓，但只能显示在 header 与底部工具区之间。
          overflow: "hidden",
        }}
      >
        <View
          style={{
            height: contentHeight,
            width: "100%",
            position: "relative",
          }}
        >
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: canvasFrameLeft,
              backgroundColor: "transparent",
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: "absolute",
              left: canvasFrameLeft + canvasRenderWidth,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "transparent",
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: "absolute",
              left: canvasFrameLeft,
              top: 0,
              width: canvasRenderWidth,
              height: canvasFrameTop,
              backgroundColor: "transparent",
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: "absolute",
              left: canvasFrameLeft,
              top: canvasFrameTop + canvasRenderHeight,
              width: canvasRenderWidth,
              bottom: 0,
              backgroundColor: "transparent",
            }}
          />
          {/*
           * 透明度滑块固定挂载，仅在前景态可见。
           * 避免切换场景时 mount/unmount 触发兄弟节点 reflow，导致画布闪一下。
           */}
          {isDualMode ? (
            <View
              pointerEvents={
                draft.activeScene === "foreground" ? "auto" : "none"
              }
              style={{
                position: "absolute",
                left: scaleEditorSize(DIY_OPACITY_SLIDER_LEFT),
                top: opacitySliderTop,
                zIndex: 1,
                opacity: draft.activeScene === "foreground" ? 1 : 0,
              }}
            >
              <DiyEditorOpacitySlider
                label="背景图透明度"
                value={draft.scenes.foreground.backgroundOpacity}
                onChange={(value) => updateSceneOpacity("foreground", value)}
              />
            </View>
          ) : null}

          <View
            pointerEvents={fineEditorConfirming ? "none" : "box-none"}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: contentHeight,
              overflow: "visible",
              zIndex: 1,
            }}
          >
            <DiyEditorCanvas
              ref={canvasRef}
              backgroundScene={draft.scenes.background}
              foregroundScene={draft.scenes.foreground}
              selectedElement={selectedElement}
              activeTransformOverride={activeTransformOverride}
              outlinePreview={outlinePreview}
              assetUriMap={assetUriMap}
              onPressElement={handlePressElement}
              onPressEmpty={() => selectElement(undefined)}
              onBeginGesture={beginElementGesture}
              onUpdateTransform={updateSelectedTransform}
              onFinishGesture={finishElementGesture}
              onDeleteSelected={() => {
                const currentSelectedElement = selectedElementRef.current;
                if (currentSelectedElement) {
                  handleDeleteEditorElement(currentSelectedElement.id);
                }
              }}
              onDoubleTapSelectedText={handleOpenSelectedTextEditor}
              onDoubleTapFillImage={handleDoubleTapFillImage}
              onSelectTransformMode={setRulerMode}
              viewportScale={1}
              displayScale={canvasDisplayScale}
              interactionWidth={contentWidth}
              interactionHeight={contentHeight}
              canvasOffsetX={canvasFrameLeft}
              canvasOffsetY={canvasFrameTop}
              interactiveSceneKey={draft.activeScene}
              showBackgroundLayer={isDualMode}
              showForegroundLayer={
                !isDualMode || draft.activeScene === "foreground"
              }
              backgroundLayerOpacity={
                isDualMode && draft.activeScene === "foreground"
                  ? draft.scenes.foreground.backgroundOpacity
                  : 1
              }
              showCaseOverlay
              caseBaseImageUri={draft.product.caseBaseImageUri}
              caseBackImageUri={draft.product.caseBackImageUri}
              caseLineImageUri={draft.product.caseLineImageUri}
              transparentBackground={false}
              showOverflowPreview
            />
          </View>

          <View
            style={{
              position: "absolute",
              left: scaleSize(38),
              right: scaleSize(38),
              bottom: 0,
              height: scaleEditorSize(45),
              overflow: "hidden",
              zIndex: 30,
              elevation: 30,
            }}
          >
            <DiyEditorRuler
              mode={rulerMode}
              disabled={!selectedElement || fineEditorConfirming}
              value={
                rulerMode === "rotate"
                  ? (selectedTransform?.rotation ?? 0)
                  : selectedElement && selectedTransform
                    ? Math.max(
                        DIY_EDITOR_MIN_SCALE,
                        Math.min(
                          DIY_EDITOR_MAX_SCALE,
                          selectedTransform.width /
                            Math.max(
                              fineEditorScaleBaselines[selectedElement.id] ??
                                selectedTransform.width,
                              1,
                            ),
                        ),
                      )
                    : 1
              }
              onBegin={beginElementGesture}
              onChange={(value) => {
                if (!selectedElement || !selectedTransform) return;
                if (rulerMode === "rotate") {
                  updateSelectedTransform({ rotation: value });
                  return;
                }

                const current = selectedTransform;
                const baselineWidth = Math.max(
                  fineEditorScaleBaselines[selectedElement.id] ?? current.width,
                  1,
                );
                const nextWidth = baselineWidth * value;
                const ratio = nextWidth / Math.max(current.width, 1);
                const nextHeight = current.height * ratio;
                updateSelectedTransform({
                  width: nextWidth,
                  height: nextHeight,
                  x: current.x + (current.width - nextWidth) / 2,
                  y: current.y + (current.height - nextHeight) / 2,
                });
              }}
              onEnd={finishElementGesture}
            />
          </View>
        </View>
      </View>

      {renderExportCanvas()}

      <View style={{ height: scaleSize(172), position: "relative" }}>
        <Pressable
          disabled={fineEditorConfirming}
          onPress={() => handlePressTool("image")}
          style={{
            position: "absolute",
            left: scaleSize(20),
            top: scaleSize(26),
            width: scaleSize(24),
            height: scaleSize(36),
          }}
        >
          <Image
            source={FINE_EDITOR_IMAGE_ICON}
            resizeMode="contain"
            style={{ width: "100%", height: "100%" }}
          />
        </Pressable>

        <View
          style={{
            position: "absolute",
            left: scaleSize(65),
            top: scaleSize(16),
            width: scaleSize(245),
            height: scaleSize(56),
            borderRadius: scaleSize(28),
            borderWidth: 0.5,
            borderColor: "rgba(34,34,34,0.1)",
            overflow: "hidden",
          }}
        >
          <ScrollView
            horizontal
            bounces={false}
            scrollEnabled={!fineEditorConfirming}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              flexGrow: 1,
              height: "100%",
              paddingHorizontal: scaleSize(8),
              alignItems: "center",
              gap: scaleSize(4),
              justifyContent: "center",
            }}
          >
            {[
              {
                key: "duplicate",
                label: "复制",
                icon: FINE_EDITOR_DUPLICATE_ICON,
                onPress: duplicateSelectedElement,
              },
              {
                key: "front",
                label: "置顶",
                onPress: () => moveSelectedLayerToEdge("front"),
              },
              ...(rulerMode === "rotate"
                ? [
                    {
                      key: "horizontal",
                      label: "水平",
                      icon: FINE_EDITOR_FLIP_HORIZONTAL_ICON,
                      onPress: () => flipSelectedElement("horizontal"),
                    },
                    {
                      key: "vertical",
                      label: "垂直",
                      icon: FINE_EDITOR_FLIP_VERTICAL_ICON,
                      onPress: () => flipSelectedElement("vertical"),
                    },
                  ]
                : []),
            ].map((item) => (
              <Pressable
                key={item.key}
                disabled={!selectedElement || fineEditorConfirming}
                onPress={item.onPress}
                style={{
                  width: scaleSize(57),
                  height: scaleSize(42),
                  alignItems: "center",
                  justifyContent: "flex-start",
                  opacity: selectedElement ? 1 : 0.35,
                }}
              >
                {item.key === "front" ? (
                  <View
                    style={{
                      marginTop: scaleSize(4),
                      width: scaleSize(16),
                      height: scaleSize(16),
                    }}
                  >
                    <DiyBringToFrontIcon
                      size={scaleSize(16)}
                      color="rgba(28,28,30,0.7)"
                    />
                  </View>
                ) : (
                  <Image
                    source={item.icon!}
                    resizeMode="contain"
                    style={{
                      marginTop: scaleSize(4),
                      width: scaleSize(16),
                      height: scaleSize(16),
                    }}
                  />
                )}
                <Text
                  style={{
                    marginTop: scaleSize(4),
                    width: scaleSize(57),
                    color: "rgba(28,28,30,0.7)",
                    fontSize: scaleSize(12),
                    textAlign: "center",
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <Pressable
          disabled={fineEditorConfirming}
          onPress={() => handlePressTool("layers")}
          style={{
            position: "absolute",
            left: scaleSize(331),
            top: scaleSize(26),
            width: scaleSize(24),
            height: scaleSize(36),
          }}
        >
          <Image
            source={FINE_EDITOR_LAYERS_ICON}
            resizeMode="contain"
            style={{ width: "100%", height: "100%" }}
          />
        </Pressable>

        <ScrollView
          horizontal
          bounces={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: scaleSize(18), paddingHorizontal: scaleSize(4) }}
          style={{
            position: "absolute",
            left: scaleSize(84),
            right: scaleSize(84),
            top: scaleSize(96),
            height: scaleSize(34),
          }}
        >
          {[
            { key: "scale", label: "缩放" },
            { key: "rotate", label: "旋转" },
            { key: "cutout", label: "抠图" },
            { key: "outline", label: "描边" },
            { key: "text", label: "文字" },
          ].map((item) => {
            const isRulerMode = item.key === "scale" || item.key === "rotate";
            const active = isRulerMode && rulerMode === item.key;
            const enabled =
              (isRulerMode && !fineEditorConfirming && !isCuttingOut) ||
              (item.key === "cutout" &&
                selectedElement?.type === "image" &&
                !fineEditorConfirming &&
                !isCuttingOut) ||
              (item.key === "outline" &&
                Boolean(selectedImageElement) &&
                !fineEditorConfirming &&
                !isCuttingOut);

            return (
              <Pressable
                key={item.key}
                disabled={!enabled}
                onPress={() => {
                  if (item.key === "scale" || item.key === "rotate") {
                    setRulerMode(item.key as DiyEditorRulerMode);
                    return;
                  }

                  if (item.key === "cutout") {
                    void handleCutoutSelectedImage();
                    return;
                  }

                  if (item.key === "outline") {
                    handleOpenImageOutline();
                  }
                }}
                style={{
                  width: scaleSize(32),
                  height: scaleSize(30),
                  position: "relative",
                  alignItems: "center",
                  opacity: enabled ? 1 : 0.35,
                }}
              >
                <Text
                  style={{
                    width: scaleSize(32),
                    color: active ? "#1C1C1E" : "rgba(28,28,30,0.5)",
                    fontSize: scaleSize(14),
                    textAlign: "center",
                  }}
                >
                  {item.label}
                </Text>
                {active ? (
                  <View
                    style={{
                      position: "absolute",
                      left: 0,
                      bottom: 0,
                      width: scaleSize(32),
                      height: scaleSize(2),
                      backgroundColor: "#1C1C1E",
                    }}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          disabled={!selectedElement || fineEditorConfirming}
          onPress={() => {
            const currentSelectedElement = selectedElementRef.current;
            if (currentSelectedElement) {
              handleDeleteEditorElement(currentSelectedElement.id);
            }
          }}
          style={{
            position: "absolute",
            left: scaleSize(20),
            top: scaleSize(88),
            width: scaleSize(50),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: "#1C1C1E",
            alignItems: "center",
            justifyContent: "center",
            opacity: selectedElement && !fineEditorConfirming ? 1 : 0.32,
          }}
        >
          <DiyFineEditorDeleteIcon size={scaleSize(24)} />
        </Pressable>
        <Pressable
          disabled={!hasEditorLayers || fineEditorConfirming}
          onPress={() => void handleConfirmFineEditor()}
          style={{
            position: "absolute",
            right: scaleSize(20),
            top: scaleSize(88),
            width: scaleSize(50),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: "#1C1C1E",
            alignItems: "center",
            justifyContent: "center",
            opacity: hasEditorLayers && !fineEditorConfirming ? 1 : 0.32,
          }}
        >
          {fineEditorConfirming ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <DiyFineEditorConfirmIcon size={scaleSize(25)} />
          )}
        </Pressable>
      </View>

      {/* 描边样式只在精调页展示；BottomSheet 受 imageOutlineDraft 控制，关闭不会写入草稿。 */}
      <BottomSheetModal
        visible={Boolean(imageOutlineDraft)}
        onClose={handleCloseImageOutline}
        closeOnOverlayPress={false}
        overlayOpacity={0.48}
        sheetStyle={{
          minHeight: scaleSize(244),
          borderTopLeftRadius: scaleSize(18),
          borderTopRightRadius: scaleSize(18),
          backgroundColor: "#FFFFFF",
        }}
      >
        {imageOutlineDraft ? (
          <View
            style={{
              paddingTop: scaleSize(24),
              paddingHorizontal: scaleSize(16),
              paddingBottom: Math.max(insets.bottom, scaleSize(20)),
            }}
          >
            {outlineColorPickerDraft ? (
              // 二级取色器：确认后仅更新 imageOutlineDraft，仍需回到主面板确认才持久化。
              <View style={{ minHeight: scaleSize(192), justifyContent: "space-between" }}>
                <View>
                  <View
                    accessibilityRole="adjustable"
                    accessibilityLabel="描边颜色明度和饱和度"
                    onLayout={handleOutlineColorPickerLayout}
                    onMoveShouldSetResponder={() => true}
                    onStartShouldSetResponder={() => true}
                    onResponderGrant={handleOutlineColorPickerPress}
                    onResponderMove={handleOutlineColorPickerPress}
                    style={{ height: scaleSize(96), overflow: "hidden", borderRadius: scaleSize(12) }}
                  >
                    {(() => {
                      const pickerColor = hexToHsv(outlineColorPickerDraft);
                      const pointerLeft = pickerColor.saturation * (outlineColorPickerLayout?.width ?? 0);
                      const pointerTop = (1 - pickerColor.value) * (outlineColorPickerLayout?.height ?? 0);

                      return (
                        <>
                          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
                            <Defs>
                              <LinearGradient id="outline-color-picker-white" x1="0" x2="1" y1="0" y2="0">
                                <Stop offset="0" stopColor="#FFFFFF" />
                                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                              </LinearGradient>
                              <LinearGradient id="outline-color-picker-black" x1="0" x2="0" y1="0" y2="1">
                                <Stop offset="0" stopColor="#000000" stopOpacity="0" />
                                <Stop offset="1" stopColor="#000000" />
                              </LinearGradient>
                            </Defs>
                            <Rect width="100" height="100" fill={hsvToHex({ ...pickerColor, saturation: 1, value: 1 })} />
                            <Rect width="100" height="100" fill="url(#outline-color-picker-white)" />
                            <Rect width="100" height="100" fill="url(#outline-color-picker-black)" />
                          </Svg>
                          <View
                            pointerEvents="none"
                            style={{
                              position: "absolute",
                              left: pointerLeft - scaleSize(7),
                              top: pointerTop - scaleSize(7),
                              width: scaleSize(14),
                              height: scaleSize(14),
                              borderRadius: scaleSize(7),
                              borderColor: "#FFFFFF",
                              borderWidth: scaleSize(2),
                              shadowColor: "#000000",
                              shadowOpacity: 0.24,
                              shadowRadius: scaleSize(2),
                            }}
                          />
                        </>
                      );
                    })()}
                  </View>
                  <View
                    accessibilityRole="adjustable"
                    accessibilityLabel="描边色相"
                    onLayout={handleOutlineHueSliderLayout}
                    onMoveShouldSetResponder={() => true}
                    onStartShouldSetResponder={() => true}
                    onResponderGrant={handleOutlineHueSliderPress}
                    onResponderMove={handleOutlineHueSliderPress}
                    style={{ height: scaleSize(28), justifyContent: "center", marginTop: scaleSize(8) }}
                  >
                    {(() => {
                      const hue = hexToHsv(outlineColorPickerDraft).hue;
                      const pointerLeft = (hue / 360) * (outlineHueSliderLayout?.width ?? 0);

                      return (
                        <>
                          <Svg width="100%" height={scaleSize(2)}>
                            <Defs>
                              <LinearGradient id="outline-hue-slider" x1="0" x2="1" y1="0" y2="0">
                                <Stop offset="0" stopColor="#FF0000" />
                                <Stop offset="0.17" stopColor="#FFFF00" />
                                <Stop offset="0.33" stopColor="#00FF00" />
                                <Stop offset="0.5" stopColor="#00FFFF" />
                                <Stop offset="0.67" stopColor="#0000FF" />
                                <Stop offset="0.83" stopColor="#FF00FF" />
                                <Stop offset="1" stopColor="#FF0000" />
                              </LinearGradient>
                            </Defs>
                            <Rect width="100%" height={scaleSize(2)} fill="url(#outline-hue-slider)" />
                          </Svg>
                          <View
                            pointerEvents="none"
                            style={{
                              position: "absolute",
                              left: pointerLeft - scaleSize(7),
                              top: scaleSize(7),
                              width: scaleSize(14),
                              height: scaleSize(14),
                              borderRadius: scaleSize(7),
                              borderColor: "#1C1C1E",
                              borderWidth: scaleSize(1.5),
                              backgroundColor: "#FFFFFF",
                            }}
                          />
                        </>
                      );
                    })()}
                  </View>
                </View>

                <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: scaleSize(4) }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="取消取色"
                    hitSlop={10}
                    onPress={() => setOutlineColorPickerDraft(null)}
                    style={{ width: scaleSize(42), height: scaleSize(42), alignItems: "center", justifyContent: "center" }}
                  >
                    <DiyEditorSheetCloseIcon size={scaleSize(30)} color="#111111" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="确认取色"
                    hitSlop={10}
                    onPress={handleConfirmOutlineColorPicker}
                    style={{ width: scaleSize(42), height: scaleSize(42), alignItems: "center", justifyContent: "center" }}
                  >
                    <DiyFineEditorConfirmIcon size={scaleSize(30)} color="#222222" />
                  </Pressable>
                </View>
              </View>
            ) : (
              // 主面板：预设/自定义色和粗细都会实时驱动 outlinePreview。
              <View style={{ minHeight: scaleSize(226), justifyContent: "space-between" }}>
                <View>
                  <View style={{ flexDirection: "row", alignItems: "center", marginTop:scaleSize(38) }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="打开描边取色器"
                      hitSlop={8}
                      onPress={handleOpenOutlineColorPicker}
                      style={{
                        width: scaleSize(22),
                        height: scaleSize(22),
                        borderRadius: scaleSize(11),
                        borderWidth: 1,
                        borderColor: "#0000001A",
                        overflow: "hidden",
                      }}
                    >
                      <Image source={require("@/assets/images/ui/diy-editor/color-picker.png")} style={{ width: 22, height: 22, }} />
                    </Pressable>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ flex: 1, marginLeft: scaleSize(12) }}
                      contentContainerStyle={{
                        alignItems: "center",
                        gap: scaleSize(12),
                        paddingRight: scaleSize(2),
                      }}
                    >
                      {outlineColorItems.map((item) => {
                        const active = item.key === selectedOutlineColorItemKey;
                        const label = item.key === "custom" ? "描边自定义颜色" : "描边预置颜色";

                        return (
                          <Pressable
                            key={item.key}
                            accessibilityRole="button"
                            accessibilityLabel={`${label} ${item.color}`}
                            accessibilityState={{ selected: active }}
                            hitSlop={8}
                            onPress={() => {
                              setImageOutlineDraft((current) =>
                                current
                                  ? {
                                      ...current,
                                      color: item.color,
                                      colorSource: item.key === "custom" ? "custom" : "preset",
                                    }
                                  : current,
                              );
                              setSelectedOutlineColorItemKey(item.key);
                            }}
                            style={{
                              width: scaleSize(22),
                              height: scaleSize(22),
                              borderRadius: scaleSize(11),
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: item.color,
                              borderWidth: 1,
                              borderColor: "#0000001A",
                            }}
                          >
                            {active ? (
                              <DiyFineEditorConfirmIcon
                                size={scaleSize(16)}
                                color={getOutlineCheckmarkColor(item.color)}
                              />
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", marginTop: scaleSize(40) }}>
                    <Text style={{ color: "#000", fontSize: scaleSize(12), marginRight: scaleSize(20) }}>粗细</Text>
                    <View
                      ref={outlineWidthSliderRef}
                      accessibilityRole="adjustable"
                      accessibilityLabel="拖动调整描边粗细"
                      onLayout={handleOutlineWidthSliderLayout}
                      onMoveShouldSetResponder={() => true}
                      onResponderGrant={handleOutlineWidthSliderMove}
                      onResponderMove={handleOutlineWidthSliderMove}
                      style={{ flex: 1, height: scaleSize(30), justifyContent: "center" }}
                    >
                      <View style={{ position: "absolute", left: scaleSize(8), right: scaleSize(8), height: 1, backgroundColor: "#D8D8D8" }} />
                      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                        {DIY_IMAGE_OUTLINE_WIDTH_PRESETS.map((width) => {
                          const active = width === imageOutlineDraft.width;
                          const dotSize = OUTLINE_WIDTH_DOT_SIZES[
                            DIY_IMAGE_OUTLINE_WIDTH_PRESETS.indexOf(width)
                          ];

                          return (
                            <Pressable
                              key={width}
                              accessibilityRole="button"
                              accessibilityLabel={`描边粗细 ${width} 像素`}
                              accessibilityState={{ selected: active }}
                              hitSlop={8}
                              onPress={() =>
                                setImageOutlineDraft((current) =>
                                  current ? { ...current, width } : current,
                                )
                              }
                              style={{
                                width: scaleSize(18),
                                height: scaleSize(18),
                                borderRadius: scaleSize(9),
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <View
                                pointerEvents="none"
                                style={
                                  active
                                    ? {
                                        width: scaleSize(16),
                                        height: scaleSize(16),
                                        borderRadius: scaleSize(8),
                                        borderWidth: scaleSize(2),
                                        borderColor: "#222222",
                                        backgroundColor: "#FFFFFF",
                                      }
                                    : {
                                        width: scaleSize(dotSize),
                                        height: scaleSize(dotSize),
                                        borderRadius: scaleSize(dotSize / 2),
                                        backgroundColor: "#D8D8D8",
                                      }
                                }
                              />
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                </View>

                <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: scaleSize(4) }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="取消描边编辑"
                    hitSlop={10}
                    onPress={handleCloseImageOutline}
                    style={{ width: scaleSize(42), height: scaleSize(42), alignItems: "center", justifyContent: "center" }}
                  >
                    <DiyEditorSheetCloseIcon size={scaleSize(30)} color="#111111" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="确认描边编辑"
                    hitSlop={10}
                    onPress={handleConfirmImageOutline}
                    style={{ width: scaleSize(42), height: scaleSize(42), alignItems: "center", justifyContent: "center" }}
                  >
                    <DiyFineEditorConfirmIcon size={scaleSize(30)} color="#222222" />
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        ) : null}
      </BottomSheetModal>

      <DiyImagePanel
        visible={uiState.activeTool === "image"}
        onClose={closeTool}
        onAfterClose={handleAfterCloseImagePanel}
        onSelectFromCamera={() => handleSelectImageSource("camera")}
        onSelectFromAlbum={() => handleSelectImageSource("library")}
      />

      <DiyCutoutPanel
        visible={cutoutPanelVisible}
        mode={cutoutPanelMode}
        onClose={handleCloseCutoutPanel}
        onAfterClose={handleAfterCloseCutoutPanel}
        libraryAssets={cutoutLibraryAssets}
        assetUriMap={assetUriMap}
        onPressAdd={handleOpenCutoutGuide}
        onAcknowledgeGuide={handleAcknowledgeCutoutGuide}
        onDeleteCutout={handleDeleteCutoutAsset}
        onSelectCutout={(assetId) => {
          void addCutoutToCanvas(assetId);
        }}
      />

      <DiyTextPanel
        visible={uiState.activeTool === "text"}
        onClose={closeTool}
        value={textDraft}
        onChangeText={setTextDraft}
        onSubmit={handleSubmitText}
        editingExisting={selectedElement?.type === "text"}
      />

      <DiyStickerPanel
        visible={uiState.activeTool === "sticker"}
        onClose={closeTool}
        presets={stickerPresets}
        onSelectSticker={addStickerElement}
      />

      <DiyLayersPanel
        visible={uiState.activeTool === "layers"}
        onClose={closeTool}
        layers={orderedLayerElements}
        selectedElementId={selectedElement?.id}
        assetUriMap={assetUriMap}
        onSelectLayer={(elementId) => selectElement(elementId)}
        onBringLayerToFront={(elementId) =>
          moveLayerToEdgeById(elementId, "front")
        }
        onSendLayerToBack={(elementId) =>
          moveLayerToEdgeById(elementId, "back")
        }
        onDeleteLayer={(elementId) => {
          if (selectedElementRef.current?.id === elementId) {
            handleDeleteEditorElement(elementId);
          }
        }}
      />

      <DiyCutoutResultSheet
        visible={Boolean(pendingCutoutAsset)}
        previewUri={pendingCutoutPreviewUri}
        onClose={handleBlockedPendingCutoutClose}
        onCancel={handleCancelPendingCutout}
        onConfirm={handleConfirmPendingCutout}
        closeOnOverlayPress={false}
      />

      <DiySelectedImageCutoutDialog
        state={selectedImageCutoutState}
        onDone={() => setSelectedImageCutoutState(null)}
        onConfirm={() => void handleConfirmSelectedImageCutout()}
      />

      <DiyMissingForegroundDialog
        visible={missingForegroundConfirmVisible}
        submitting={submitting}
        onCancel={() => setMissingForegroundConfirmVisible(false)}
        onConfirm={() => void handleSubmit()}
      />

      <DiyLeaveConfirmSheet
        visible={leaveConfirmVisible}
        saving={leaving}
        onClose={() => {
          if (!leaving) {
            setLeaveConfirmVisible(false);
          }
        }}
        onContinueEdit={() => {
          if (!leaving) {
            setLeaveConfirmVisible(false);
          }
        }}
        onSaveAndLeave={handleConfirmLeave}
      />
    </View>
  );
}
