import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  InteractionManager,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { captureRef } from 'react-native-view-shot';
import Svg, { Path } from 'react-native-svg';

import { debugLog, getAccessToken } from '@/api';
import {
  DIY_CANVAS_HEIGHT,
  DIY_CANVAS_WIDTH,
  DIY_DEFAULT_TEXT_COLOR,
  DIY_DEFAULT_TEXT_FONT_SIZE,
  DIY_DEFAULT_TEXT_FONT_PRESET_KEY,
  DIY_ELEMENT_LIMIT_MESSAGE,
  DIY_MAX_TEXT_FONT_SIZE,
  DIY_MIN_TEXT_FONT_SIZE,
  DIY_TEXT_FONT_PRESETS,
  DIY_TEXT_FONT_SIZE_STEP,
} from '@/features/diy-editor/constants';
import { buildDiyPreviewTextures, createPreviewSession } from '@/features/diy-editor/preview-session';
import { useDiyEditor } from '@/features/diy-editor/use-diy-editor';
import type { DiyElement, DiyTextElement, DiyToolKey } from '@/features/diy-editor/types';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useRequireLogin } from '@/hooks/use-require-login';
import { pickFirstParam } from '@/utils/route-params';
import { DiyEditorCanvas } from '@/components/diy-editor/diy-editor-canvas';
import { DiyEditorFooter } from '@/components/diy-editor/diy-editor-footer';
import { DiyEditorHeader } from '@/components/diy-editor/diy-editor-header';
import { DiyEditorSubmitConfirmModal } from '@/components/diy-editor/diy-editor-submit-confirm-modal';
import {
  DiyBackIcon,
  DiyRedoIcon,
  DiySaveIcon,
  DiyUndoIcon,
} from '@/components/diy-editor/diy-editor-icons';
import { DiyEditorOpacitySlider } from '@/components/diy-editor/diy-editor-opacity-slider';
import { DiyEditorSelectionActions } from '@/components/diy-editor/diy-editor-selection-actions';
import { DiyEditorToolbar } from '@/components/diy-editor/diy-editor-toolbar';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { showGlobalToast } from '@/components/ui/toast-service';
import {
  DiyCutoutPanel,
  DiyCutoutResultSheet,
  DiyImagePanel,
  DiyLayersPanel,
  DiyStickerPanel,
  DiyTextPanel,
} from '@/components/diy-editor/panels/diy-editor-panels';

type ExportLayerMode = 'composite' | 'foreground' | 'background';
const HIDDEN_DIY_TOOL_KEYS = new Set<DiyToolKey>(['cutout', 'text', 'sticker']);

function hasVisibleSceneContent(elements: { visible: boolean }[]) {
  return elements.some((item) => item.visible);
}
type ExportCaptureResult = 'tmpfile' | 'data-uri';

type TextStyleDraft = Pick<
  DiyTextElement,
  'color' | 'fontPresetKey' | 'fontFamily' | 'fontWeight' | 'fontSize'
>;

function DiySaveLoadingIndicator({ size }: { size: number }) {
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 760,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    animation.start();
    return () => animation.stop();
  }, [rotation]);

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
      <Svg width={size} height={size} viewBox="0 0 14 14" fill="none">
        <Path d="M7 1.25a5.75 5.75 0 1 0 5.75 5.75" stroke="#222222" strokeWidth={1.5} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

const DEFAULT_TEXT_FONT_PRESET =
  DIY_TEXT_FONT_PRESETS.find((item) => item.key === DIY_DEFAULT_TEXT_FONT_PRESET_KEY) ??
  DIY_TEXT_FONT_PRESETS[0];

const DEFAULT_TEXT_STYLE_DRAFT: TextStyleDraft = {
  color: DIY_DEFAULT_TEXT_COLOR,
  fontPresetKey: DEFAULT_TEXT_FONT_PRESET.key,
  fontFamily: DEFAULT_TEXT_FONT_PRESET.fontFamily,
  fontWeight: DEFAULT_TEXT_FONT_PRESET.fontWeight,
  fontSize: DIY_DEFAULT_TEXT_FONT_SIZE,
};

function clampValue(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

const DIY_CANVAS_DISPLAY_SCALE = 1.06;
const DIY_CANVAS_FRAME_LEFT = 72.5;
const DIY_CANVAS_FRAME_TOP = 24;
const DIY_EDITOR_CONTENT_HEIGHT = 594;
const DIY_OPACITY_SLIDER_LEFT = 6;
const DIY_OPACITY_SLIDER_GROUP_HEIGHT = 272;
const DIY_CONTENT_ACTIONS_BOTTOM = 18;
const EXPORT_LAYER_CAPTURE_DELAY_MS = Platform.OS === 'android' ? 140 : 90;
const EXPORT_CAPTURE_TIMEOUT_MS = 5000;
const SAVED_EXPORT_CAPTURE_RESULT: ExportCaptureResult = Platform.OS === 'web' ? 'data-uri' : 'tmpfile';
const MANUAL_SAVE_MIN_LOADING_MS = 1000;

async function waitForNextFrame(ms = EXPORT_LAYER_CAPTURE_DELAY_MS) {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function captureRefWithTimeout(
  target: Parameters<typeof captureRef>[0],
  options: Parameters<typeof captureRef>[1]
) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      captureRef(target, options),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('DIY export capture timed out')), EXPORT_CAPTURE_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

function DiyEditorSheetCloseIcon({ size, color = '#999999' }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M4 4L12 12M12 4L4 12" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

type DiyEditorWorkspaceProps = {
  mode: 'single' | 'dual';
};

function DiyHelpModal({
  visible,
  isDualMode,
  onClose,
}: {
  visible: boolean;
  isDualMode: boolean;
  onClose: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const lines = isDualMode
    ? [
        '1. 先在背景图里完成底图设计。',
        '2. 点击下一步进入前景图设计。',
        '3. 前景编辑时会叠加背景图参考，透明度默认 70%。',
        '4. 预览和提交都会输出最终合成图。',
      ]
    : [
        '1. 直接在设计界面上传图片、抠图、文字或贴纸。',
        '2. 选中元素后可拖拽、缩放、旋转，也能复制、翻转和调整层级。',
        '3. 点预览查看成图效果，满意后再提交制作。',
      ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        onPress={onClose}
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.28)',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: scaleSize(32),
        }}>
        <Pressable
          style={{
            width: '100%',
            maxWidth: scaleSize(320),
            borderRadius: scaleSize(16),
            backgroundColor: '#FFFFFF',
            paddingTop: scaleSize(22),
            paddingHorizontal: scaleSize(22),
            paddingBottom: scaleSize(18),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(17),
              fontWeight: '600',
              textAlign: 'left',
            }}>
            如何使用
          </Text>
          <View style={{ marginTop: scaleSize(14), gap: scaleSize(8) }}>
            {lines.map((line) => (
              <Text
                key={line}
                style={{
                  color: '#555555',
                  fontSize: scaleSize(14),
                  textAlign: 'left',
                }}>
                {line}
              </Text>
            ))}
          </View>
          <Pressable
            onPress={onClose}
            style={{
              marginTop: scaleSize(20),
              height: scaleSize(42),
              borderRadius: 999,
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(14),
                fontWeight: '600',
              }}>
              我知道了
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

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
      }}>
      <View
        style={{
          minHeight: sheetHeight,
          paddingTop: scaleSize(40),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}>
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={onClose}
          style={{
            position: 'absolute',
            top: scaleSize(10),
            right: scaleSize(6),
            width: scaleSize(44),
            height: scaleSize(44),
            alignItems: 'center',
            justifyContent: 'center',
            opacity: saving ? 0.45 : 1,
            zIndex: 2,
          }}>
          <DiyEditorSheetCloseIcon size={scaleSize(16)} />
        </Pressable>

        <Text
          style={{
            marginHorizontal: scaleSize(20),
            color: '#222222',
            fontSize: scaleSize(20),
            fontStyle: 'normal',
            fontWeight: '500',
            textAlign: 'center',
            includeFontPadding: false,
          }}>
          您是否要返回首页？
        </Text>
        <View
          style={{
            flex: 1,
            width: '100%',
            justifyContent: 'flex-end',
          }}>
          <View
            style={{
              flexDirection: 'row',
              gap: scaleSize(15),
            }}>
            <Pressable
              disabled={saving}
              onPress={onContinueEdit}
              style={{
                flex: 1,
                height: scaleSize(50),
                borderRadius: scaleSize(25),
                borderWidth: 1,
                borderColor: '#222222',
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: saving ? 0.7 : 1,
              }}>
              <Text style={{ color: '#222222', fontSize: scaleSize(14), fontWeight: '500' }}>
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
                backgroundColor: '#222222',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: saving ? 0.7 : 1,
              }}>
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '500' }}>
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
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();
  const bottomSafeSpacing = useBottomSafeSpacing({ minimum: scaleSize(24) });
  const footerTopGap = Math.max(scaleSize(16), 14);
  const requireLogin = useRequireLogin();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
    openCutoutGuide?: string | string[];
  }>();
  const canvasRef = useRef<View>(null);
  const exportCanvasRef = useRef<View>(null);
  const exportTextureAtlasRef = useRef<View>(null);
  const exportLayerModeRef = useRef<ExportLayerMode>('composite');
  const selectedElementRef = useRef<DiyElement | undefined>(undefined);
  const previewRequestTokenRef = useRef(0);
  const previewOpeningRef = useRef(false);
  const previewExportingRef = useRef(false);
  const manualSaveInFlightRef = useRef(false);
  const submitAfterSheetCloseRef = useRef(false);
  const [exportLayerMode, setExportLayerMode] = useState<ExportLayerMode>('composite');
  const [exportCanvasMounted, setExportCanvasMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [manualSaveLoading, setManualSaveLoading] = useState(false);
  const [cutoutPanelVisible, setCutoutPanelVisible] = useState(false);
  const [cutoutPanelMode, setCutoutPanelMode] = useState<'library' | 'guide'>('library');
  const [helpVisible, setHelpVisible] = useState(false);
  const [leaveConfirmVisible, setLeaveConfirmVisible] = useState(false);
  const [submitConfirmVisible, setSubmitConfirmVisible] = useState(false);
  const [textStyleDraft, setTextStyleDraft] = useState<TextStyleDraft>(DEFAULT_TEXT_STYLE_DRAFT);
  const [editorViewportHeight, setEditorViewportHeight] = useState(0);
  const modelName = pickFirstParam(params.model)?.trim() || undefined;
  const brandName = pickFirstParam(params.brand)?.trim() || undefined;
  const routeDraftId = pickFirstParam(params.draftId) || undefined;
  const shouldOpenCutoutGuideFromRoute = pickFirstParam(params.openCutoutGuide) === '1';
  const shouldReturnHomeFromLoginFlow = shouldOpenCutoutGuideFromRoute && Boolean(getAccessToken());
  const isDualMode = mode === 'dual';
  const baseContentHeight = scaleSize(DIY_EDITOR_CONTENT_HEIGHT);
  const editorContentScale =
    editorViewportHeight > 0 ? Math.min(1, editorViewportHeight / baseContentHeight) : 1;
  const scaleEditorSize = useCallback(
    (value: number) => scaleSize(value) * editorContentScale,
    [editorContentScale, scaleSize]
  );
  const contentWidth = scaleEditorSize(375);
  const contentHeight = baseContentHeight * editorContentScale;
  const canvasDisplayScale = DIY_CANVAS_DISPLAY_SCALE * editorContentScale;
  const opacitySliderHeight = scaleEditorSize(DIY_OPACITY_SLIDER_GROUP_HEIGHT);
  const canvasRenderWidth = scaleSize(DIY_CANVAS_WIDTH) * canvasDisplayScale;
  const canvasRenderHeight = scaleSize(DIY_CANVAS_HEIGHT) * canvasDisplayScale;
  const canvasFrameLeft = scaleEditorSize(DIY_CANVAS_FRAME_LEFT);
  const canvasFrameTop = scaleEditorSize(DIY_CANVAS_FRAME_TOP);
  const opacitySliderTop =
    canvasFrameTop + (canvasRenderHeight - opacitySliderHeight) / 2;

  const {
    draft,
    isLoading,
    isSaving,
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
    canUndo,
    canRedo,
    selectScene,
    openTool,
    closeTool,
    selectElement,
    updateSceneOpacity,
    addImageFromPicker,
    addCutoutFromPicker,
    addCutoutToCanvas,
    dismissPendingCutout,
    removeCutoutAsset,
    addTextElement,
    updateSelectedTextContent,
    updateSelectedTextStyle,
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
    undo,
    redo,
    saveNow,
    submitDraft,
    reloadDraft,
  } = useDiyEditor({
    draftId: routeDraftId,
    modelName,
    brandName,
  });
  const cutoutPickerLaunchLockedRef = useRef(false);
  const pendingCutoutPickerLaunchRef = useRef(false);
  const cutoutPickerLaunchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consumedCutoutGuideReturnRef = useRef<string | null>(null);

  const assetUriMap = useMemo(() => {
    return Object.fromEntries((draft?.assets ?? []).map((item) => [item.id, item.uri]));
  }, [draft?.assets]);
  const pendingCutoutPreviewUri = pendingCutoutAsset
    ? assetUriMap[pendingCutoutAsset.id] ?? pendingCutoutAsset.remoteUri ?? pendingCutoutAsset.uri
    : undefined;
  const selectedTextElement = selectedElement?.type === 'text' ? selectedElement : undefined;
  const currentDraftId = draft?.draftId ?? routeDraftId;
  const hasEditableContent = useMemo(
    () =>
      Boolean(
        draft &&
          [
            ...draft.scenes.background.elements,
            ...draft.scenes.foreground.elements,
          ].some((element) => element.visible)
      ),
    [draft]
  );
  const isSaveButtonLoading = isSaving || manualSaveLoading;
  const isSaveButtonDisabled = !hasEditableContent || isSaveButtonLoading;

  useEffect(() => {
    selectedElementRef.current = selectedElement;
  }, [selectedElement]);

  useEffect(() => {
    exportLayerModeRef.current = exportLayerMode;
  }, [exportLayerMode]);

  useEffect(() => {
    if (!draft || isDualMode) {
      return;
    }

    if (draft.activeScene !== 'foreground') {
      selectScene('foreground');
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
    setCutoutPanelMode('library');
    setCutoutPanelVisible(false);
    setHelpVisible(false);
    closeTool();
  }, [closeTool]);

  /**
   * 抠图工具面板使用单一 sheet，在“图库 / 说明”之间切换内容，
   * 避免两个 ActionSheet 连续切换导致 Android 卡死。
   */
  useEffect(() => {
    if (uiState.activeTool === 'cutout') {
      setCutoutPanelVisible(true);
      return;
    }

    setCutoutPanelVisible(false);
  }, [uiState.activeTool]);

  /**
   * 返回编辑器页时刷新草稿。
   * 主要用于承接裁剪页完成后的新增图片回填。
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
    }, [closeAllEditorPopups])
  );

  useFocusEffect(
    useCallback(() => {
      if (!draft?.draftId) {
        return undefined;
      }

      void reloadDraft();
      return undefined;
    }, [draft?.draftId, reloadDraft])
  );

  useFocusEffect(
    useCallback(() => {
      if (!shouldOpenCutoutGuideFromRoute || !getAccessToken() || !draft?.draftId) {
        return undefined;
      }

      if (HIDDEN_DIY_TOOL_KEYS.has('cutout')) {
        return undefined;
      }

      if (consumedCutoutGuideReturnRef.current === draft.draftId) {
        return undefined;
      }

      consumedCutoutGuideReturnRef.current = draft.draftId;
      setCutoutPanelMode('guide');
      openTool('cutout');
      return undefined;
    }, [draft?.draftId, openTool, shouldOpenCutoutGuideFromRoute])
  );

  /**
   * 错误统一用原生弹窗提示，避免静默失败。
   */
  useEffect(() => {
    if (!errorMessage) {
      return;
    }

    Alert.alert('提示', errorMessage, [
      {
        text: '知道了',
        onPress: () => setErrorMessage(null),
      },
    ]);
  }, [errorMessage, setErrorMessage]);

  /**
   * 当选中文字并打开文字面板时，自动回填文案。
   */
  useEffect(() => {
    if (uiState.activeTool === 'text' && selectedElement?.type === 'text') {
      setTextDraft(selectedElement.text);
    }
  }, [selectedElement, setTextDraft, uiState.activeTool]);

  useEffect(() => {
    if (uiState.activeTool === 'text' && selectedTextElement) {
      setTextStyleDraft({
        color: selectedTextElement.color,
        fontPresetKey: selectedTextElement.fontPresetKey ?? DEFAULT_TEXT_STYLE_DRAFT.fontPresetKey,
        fontFamily: selectedTextElement.fontFamily ?? DEFAULT_TEXT_STYLE_DRAFT.fontFamily,
        fontWeight: selectedTextElement.fontWeight,
        fontSize: selectedTextElement.fontSize,
      });
    }
  }, [selectedTextElement, uiState.activeTool]);

  const captureCanvasForExport = useCallback(
    async (mode: ExportLayerMode, result: ExportCaptureResult = 'tmpfile') => {
      setExportLayerMode(mode);
      setExportCanvasMounted(true);

      try {
        let captureTargetRef: View | null = null;

        for (let attempt = 0; attempt < 4; attempt += 1) {
          await waitForNextFrame();
          captureTargetRef =
            result === 'data-uri' && mode !== 'composite'
              ? exportTextureAtlasRef.current
              : exportCanvasRef.current;

          if (exportLayerModeRef.current === mode && captureTargetRef) {
            break;
          }
        }

        if (!captureTargetRef) {
          return undefined;
        }

        return await captureRefWithTimeout(captureTargetRef, {
          format: 'png',
          quality: 1,
          result,
        });
      } finally {
        setExportCanvasMounted(false);
      }
    },
    []
  );

  const captureOrderPrintImages = useCallback(async (options?: { textureResult?: ExportCaptureResult }) => {
    const textureResult = options?.textureResult ?? 'tmpfile';

    try {
      await waitForNextFrame(80);
      const compositeUri = await captureCanvasForExport('composite');

      if (!isDualMode) {
        const foregroundUri = await captureCanvasForExport('foreground', textureResult);

        if (!compositeUri || !foregroundUri) {
          throw new Error('single-layer export is incomplete');
        }

        return {
          renderedPreviewUri: compositeUri,
          printImg1Uri: foregroundUri,
          printImg2Uri: undefined,
        };
      }

      const backgroundUri = await captureCanvasForExport('background', textureResult);
      const foregroundUri = await captureCanvasForExport('foreground', textureResult);

      if (!compositeUri || !backgroundUri || !foregroundUri) {
        throw new Error('dual-layer export is incomplete');
      }

      return {
        renderedPreviewUri: compositeUri,
        printImg1Uri: backgroundUri,
        printImg2Uri: foregroundUri,
      };
    } finally {
      setExportLayerMode('composite');
    }
  }, [captureCanvasForExport, isDualMode]);

  const persistPreviewImagesAfterEdit = useCallback(async () => {
    const currentDraft = getCurrentDraft() ?? draft;

    if (
      previewExportingRef.current ||
      !currentDraft ||
      (!hasVisibleSceneContent(currentDraft.scenes.background.elements) &&
        !hasVisibleSceneContent(currentDraft.scenes.foreground.elements))
    ) {
      return;
    }

    const hasRequiredPrintImages =
      Boolean(currentDraft.printImg1Uri) &&
      (!isDualMode || Boolean(currentDraft.printImg2Uri));

    if (currentDraft.renderedPreviewUri && hasRequiredPrintImages) {
      return;
    }

    previewExportingRef.current = true;

    try {
      const exportImages = await captureOrderPrintImages({
        textureResult: SAVED_EXPORT_CAPTURE_RESULT,
      });
      await saveNow({
        ...exportImages,
        showSavingIndicator: false,
      });
    } catch (error) {
      debugLog(
        'diy-editor',
        'automatic preview persistence failed',
        { message: error instanceof Error ? error.message : String(error) },
        'warn'
      );
    } finally {
      previewExportingRef.current = false;
    }
  }, [captureOrderPrintImages, draft, getCurrentDraft, isDualMode, saveNow]);

  // 图片/图层变更会清除旧导出图；静置后立即补回持久化图，保证杀进程仍能恢复首页缩略图和 3D 双层贴图。
  useEffect(() => {
    if (!draft?.summary.hasEditorContent || previewing || submitting || leaving) {
      return;
    }

    const hasRequiredPrintImages =
      Boolean(draft.printImg1Uri) &&
      (!isDualMode || Boolean(draft.printImg2Uri));

    if (draft.renderedPreviewUri && hasRequiredPrintImages) {
      return;
    }

    const timeoutId = setTimeout(() => {
      void persistPreviewImagesAfterEdit();
    }, 650);

    return () => clearTimeout(timeoutId);
  }, [
    draft?.draftId,
    draft?.renderedPreviewUri,
    draft?.printImg1Uri,
    draft?.printImg2Uri,
    draft?.summary.hasEditorContent,
    draft?.updatedAt,
    isDualMode,
    leaving,
    persistPreviewImagesAfterEdit,
    previewing,
    submitting,
  ]);

  /**
   * 打开预览。
   */
  const handleOpenPreview = useCallback(async () => {
    if (previewOpeningRef.current) {
      return;
    }

    if (pendingCutoutAsset) {
      showGlobalToast('请先确认或取消当前抠图结果');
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
          const exportImages = await captureOrderPrintImages({ textureResult: 'tmpfile' });
          const uri = exportImages?.renderedPreviewUri;

          if (!uri || previewRequestTokenRef.current !== requestToken) {
            return;
          }

          const latestDraft = getCurrentDraft() ?? draft;
          const hasForegroundContent = latestDraft
            ? hasVisibleSceneContent(latestDraft.scenes.foreground.elements)
            : false;
          const previewTextures = buildDiyPreviewTextures({
            craftMode: isDualMode ? 'dual' : 'single',
            printImg1Uri: exportImages?.printImg1Uri,
            printImg2Uri: exportImages?.printImg2Uri,
            hasForegroundContent,
          });
          const sessionId = createPreviewSession({
            source: 'editor',
            title: '预览',
            imageUri: uri,
            modelUrl: latestDraft?.product.caseModelGlbUri,
            modelName: latestDraft?.product.modelName,
            brandName: latestDraft?.product.brandName,
            brandLogoUri: latestDraft?.product.brandLogoUri,
            effectLabel: latestDraft?.product.effectLabel,
            materialLabel: latestDraft?.product.materialLabel,
            baseTextureUri: latestDraft?.product.caseBackImageUri ?? latestDraft?.product.caseBaseImageUri,
            caseMaterialTextureUri: latestDraft?.product.caseMaterialImageUri,
            maskTextureUri: latestDraft?.product.caseMaskImageUri,
            ...previewTextures,
            texturesReady: true,
            allowZRotation: false,
          });
          router.push({
            pathname: '/design-preview',
            params: { sessionId },
          });
          didNavigate = true;
          previewOpeningRef.current = false;
          setPreviewing(false);
        } catch {
          showGlobalToast('预览生成失败，请稍后重试');
        } finally {
          if (!didNavigate) {
            previewOpeningRef.current = false;
            setPreviewing(false);
          }
        }
      })();
    });
  }, [captureOrderPrintImages, closeAllEditorPopups, draft, getCurrentDraft, isDualMode, pendingCutoutAsset, router]);

  const canAdvanceToForeground = !isDualMode || (draft ? hasVisibleSceneContent(draft.scenes.background.elements) : false);

  /**
   * 立即保存。
   */
  const handleSave = useCallback(async (options?: { showLoading?: boolean }) => {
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
      const exportImages = await captureOrderPrintImages({ textureResult: SAVED_EXPORT_CAPTURE_RESULT });
      await saveNow({
        ...exportImages,
      });
    } catch {
      // 保存失败已由编辑器状态承接，避免频繁点击时弹出原生提示。
    } finally {
      if (showLoading) {
        const remainingLoadingMs = MANUAL_SAVE_MIN_LOADING_MS - (Date.now() - startedAt);

        if (remainingLoadingMs > 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, remainingLoadingMs));
        }

        manualSaveInFlightRef.current = false;
        setManualSaveLoading(false);
      }
    }
  }, [captureOrderPrintImages, saveNow]);

  const handleRequestLeave = useCallback(() => {
    if (leaving || submitting) {
      return;
    }

    if (pendingCutoutAsset) {
      showGlobalToast('请先确认或取消当前抠图结果');
      return;
    }

    closeAllEditorPopups();

    if (!hasUnsavedChanges) {
      if (shouldReturnHomeFromLoginFlow) {
        router.replace('/home');
        return;
      }

      if (router.canGoBack()) {
        router.back();
        return;
      }

      router.replace('/home');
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
        await handleSave({ showLoading: false });
      }
    } catch {
      setLeaving(false);
      return;
    }

    if (shouldReturnHomeFromLoginFlow) {
      router.replace('/home');
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  }, [handleSave, hasEditableContent, leaving, router, shouldReturnHomeFromLoginFlow]);

  /**
   * 打开使用说明。
   */
  const handleOpenHelp = useCallback(() => {
    if (pendingCutoutAsset) {
      showGlobalToast('请先确认或取消当前抠图结果');
      return;
    }

    closeTool();
    setHelpVisible(true);
  }, [closeTool, pendingCutoutAsset]);

  /**
   * 提交制作并回到手机工艺页。
   */
  const handleSubmit = useCallback(async () => {
    if (submitting) {
      return;
    }

    if (pendingCutoutAsset) {
      showGlobalToast('请先确认或取消当前抠图结果');
      return;
    }

    let submitStage = 'prepare';

    try {
      setSubmitConfirmVisible(false);
      closeAllEditorPopups();
      setSubmitting(true);
      await waitForNextFrame();
      submitStage = 'capture';
      const exportImages = await captureOrderPrintImages();
      submitStage = 'save';
      const savedDraft = await submitDraft({
        ...exportImages,
      });

      if (!savedDraft) {
        throw new Error('submit draft failed');
      }
      if (shouldOpenCutoutGuideFromRoute && savedDraft.draftId) {
        router.replace({
          pathname: '/home',
          params: { draftId: savedDraft.draftId },
        });
        return;
      }
      if (router.canGoBack()) {
        router.back();
        return;
      }

      router.replace('/home');
    } catch (error) {
      debugLog(
        'diy-editor',
        'submit failed',
        {
          stage: submitStage,
          mode,
          message: error instanceof Error ? error.message : String(error),
        },
        'error'
      );
      Alert.alert('生成失败', '当前成图生成失败，请稍后重试。');
    } finally {
      setSubmitting(false);
    }
  }, [captureOrderPrintImages, closeAllEditorPopups, mode, pendingCutoutAsset, router, shouldOpenCutoutGuideFromRoute, submitDraft, submitting]);

  const handleOpenSubmitConfirm = useCallback(() => {
    if (leaving || submitting) {
      return;
    }

    if (pendingCutoutAsset) {
      showGlobalToast('请先确认或取消当前抠图结果');
      return;
    }

    if (!hasEditableContent) {
      showGlobalToast('请先添加设计图，再提交制作');
      return;
    }

    closeAllEditorPopups();
    setSubmitConfirmVisible(true);
  }, [closeAllEditorPopups, hasEditableContent, leaving, pendingCutoutAsset, submitting]);

  /**
   * 点击画布元素时自动切换到对应场景。
   */
  const handlePressElement = useCallback(
    (element: DiyElement) => {
      if (!isDualMode && element.scene !== 'foreground') {
        return;
      }

      if (isDualMode && draft?.activeScene !== element.scene) {
        return;
      }

      selectElement(element.id);
    },
    [draft?.activeScene, isDualMode, selectElement]
  );

  /**
   * 双击已选中的文字后，直接打开文字编辑输入。
   */
  const handleOpenSelectedTextEditor = useCallback(() => {
    if (!selectedTextElement) {
      return;
    }

    if (HIDDEN_DIY_TOOL_KEYS.has('text')) {
      return;
    }

    setTextDraft(selectedTextElement.text);
    openTool('text');
  }, [openTool, selectedTextElement, setTextDraft]);

  const buildCutoutGuideReturnTo = useCallback(() => {
    const returnToParams = new URLSearchParams();
    if (currentDraftId) {
      returnToParams.set('draftId', currentDraftId);
    } else {
      if (modelName) {
        returnToParams.set('model', modelName);
      }
      if (brandName) {
        returnToParams.set('brand', brandName);
      }
    }
    returnToParams.set('openCutoutGuide', '1');
    return `/diy-editor?${returnToParams.toString()}`;
  }, [brandName, currentDraftId, modelName]);

  /**
   * 切换工具面板，点击同一个工具时收起。
   */
  const handlePressTool = useCallback(
    (tool: DiyToolKey) => {
      if (HIDDEN_DIY_TOOL_KEYS.has(tool)) {
        closeTool();
        return;
      }

      if (uiState.activeTool === tool) {
        closeTool();
        return;
      }

      if (tool !== 'layers' && isAtElementLimit) {
        setErrorMessage(DIY_ELEMENT_LIMIT_MESSAGE);
        closeTool();
        return;
      }

      if (tool === 'cutout' && !requireLogin(buildCutoutGuideReturnTo())) {
        closeAllEditorPopups();
        return;
      }

      if (tool === 'cutout') {
        setCutoutPanelMode(cutoutLibraryAssets.length > 0 ? 'library' : 'guide');
      }

      openTool(tool);
    },
    [
      buildCutoutGuideReturnTo,
      closeAllEditorPopups,
      closeTool,
      cutoutLibraryAssets.length,
      isAtElementLimit,
      openTool,
      requireLogin,
      setErrorMessage,
      uiState.activeTool,
    ]
  );

  /**
   * 选择文字字体预设。
   */
  const handleSelectTextFontPreset = useCallback(
    (fontPresetKey: TextStyleDraft['fontPresetKey']) => {
      const preset = DIY_TEXT_FONT_PRESETS.find((item) => item.key === fontPresetKey);

      if (!preset) {
        return;
      }

      const nextStyle = {
        fontPresetKey: preset.key,
        fontFamily: preset.fontFamily,
        fontWeight: preset.fontWeight,
      };

      setTextStyleDraft((current) => ({
        ...current,
        ...nextStyle,
      }));

      if (selectedTextElement) {
        updateSelectedTextStyle(nextStyle);
      }
    },
    [selectedTextElement, updateSelectedTextStyle]
  );

  /**
   * 调整当前选中文字字号。
   */
  const handleAdjustTextFontSize = useCallback(
    (delta: number) => {
      const currentFontSize = selectedTextElement?.fontSize ?? textStyleDraft.fontSize;
      const nextFontSize = clampValue(
        currentFontSize + delta,
        DIY_MIN_TEXT_FONT_SIZE,
        DIY_MAX_TEXT_FONT_SIZE
      );

      setTextStyleDraft((current) => ({
        ...current,
        fontSize: nextFontSize,
      }));

      if (selectedTextElement) {
        updateSelectedTextStyle({ fontSize: nextFontSize });
      }
    },
    [selectedTextElement, textStyleDraft.fontSize, updateSelectedTextStyle]
  );

  /**
   * 选择文字颜色。
   */
  const handleSelectTextColor = useCallback(
    (color: string) => {
      setTextStyleDraft((current) => ({
        ...current,
        color,
      }));

      if (selectedTextElement) {
        updateSelectedTextStyle({ color });
      }
    },
    [selectedTextElement, updateSelectedTextStyle]
  );

  /**
   * 文字面板提交。
   */
  const handleSubmitText = useCallback(() => {
    const nextText = textDraft.trim();

    if (!nextText) {
      Alert.alert('请输入文字', '文字内容不能为空。');
      return;
    }

    if (selectedTextElement) {
      updateSelectedTextContent(nextText);
      closeTool();
      return;
    }

    addTextElement(nextText, textStyleDraft);
  }, [addTextElement, closeTool, selectedTextElement, textDraft, textStyleDraft, updateSelectedTextContent]);

  /**
   * 抠图工具点击上传时，先切到说明视图。
   */
  const handleOpenCutoutGuide = useCallback(() => {
    const isLoggedIn = requireLogin(buildCutoutGuideReturnTo());

    if (!isLoggedIn) {
      closeAllEditorPopups();
      return;
    }

    setCutoutPanelMode('guide');
  }, [buildCutoutGuideReturnTo, closeAllEditorPopups, requireLogin]);

  /**
   * 关闭抠图面板。
   */
  const handleCloseCutoutPanel = useCallback(() => {
    setCutoutPanelMode('library');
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
    showGlobalToast('请先确认或取消当前抠图结果');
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
    setCutoutPanelMode('library');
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
        void addCutoutFromPicker().finally(() => {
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
    [removeCutoutAsset]
  );

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: scaleSize(14) }}>正在加载 DIY 编辑器...</Text>
      </View>
    );
  }

  if (!draft || !activeScene) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F2F2F2' }}>
        <View
          style={{
            paddingTop: insets.top,
            height: insets.top + scaleSize(52),
            justifyContent: 'center',
          }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={12}
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/home');
              }
            }}
            style={{
              marginLeft: scaleSize(14),
              width: scaleSize(36),
              height: scaleSize(36),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyBackIcon size={scaleSize(22)} color="#222222" />
          </Pressable>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: scaleSize(32) }}>
          <Text style={{ color: '#222222', fontSize: scaleSize(15), textAlign: 'center' }}>
            当前设计加载失败，请返回首页重新进入
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#F2F2F2' }}>
      {isDualMode ? (
        <DiyEditorHeader
          activeScene={draft.activeScene}
          onBack={handleRequestLeave}
          onHelp={handleOpenHelp}
          onSelectScene={(scene) => {
            if (scene === 'foreground' && !draft.summary.hasBackgroundContent) {
              Alert.alert('请先完成背景图设计', '先完成背景图设计，再进入前景图。');
              return;
            }

            selectScene(scene);
            closeTool();
          }}
        />
      ) : (
        <View
          style={{
            paddingTop: insets.top,
            height: insets.top + scaleSize(52),
            justifyContent: 'center',
            position: 'relative',
          }}>
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={handleRequestLeave}
            style={{
              position: 'absolute',
              left: scaleSize(14),
              top: insets.top + scaleSize(14),
              width: scaleSize(24),
              height: scaleSize(24),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyBackIcon size={scaleSize(24)} />
          </Pressable>
          <Text
            style={{
              marginLeft: scaleSize(38),
              color: '#15171E',
              fontSize: scaleSize(16),
              fontWeight: '500',
            }}>
            上传图片DIY
          </Text>
          {/* <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={handleOpenHelp}
            style={{
              position: 'absolute',
              right: scaleSize(14),
              top: insets.top + scaleSize(17),
              width: scaleSize(18),
              height: scaleSize(18),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyHelpCircleIcon size={scaleSize(18)} color="#666666" />
          </Pressable> */}
        </View>
      )}

      <View
        onLayout={(event) => {
          setEditorViewportHeight(event.nativeEvent.layout.height);
        }}
        style={{
          flex: 1,
          width: contentWidth,
          alignSelf: 'center',
          position: 'relative',
          justifyContent: 'center',
          overflow: 'hidden',
        }}>
        <View
          style={{
            height: contentHeight,
            width: '100%',
            position: 'relative',
          }}>
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              width: canvasFrameLeft,
              backgroundColor: 'transparent',
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: 'absolute',
              left: canvasFrameLeft + canvasRenderWidth,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'transparent',
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: 'absolute',
              left: canvasFrameLeft,
              top: 0,
              width: canvasRenderWidth,
              height: canvasFrameTop,
              backgroundColor: 'transparent',
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: 'absolute',
              left: canvasFrameLeft,
              top: canvasFrameTop + canvasRenderHeight,
              width: canvasRenderWidth,
              bottom: 0,
              backgroundColor: 'transparent',
            }}
          />
          {/*
           * 透明度滑块固定挂载，仅在前景态可见。
           * 避免切换场景时 mount/unmount 触发兄弟节点 reflow，导致画布闪一下。
           */}
          {isDualMode ? (
            <View
              pointerEvents={draft.activeScene === 'foreground' ? 'auto' : 'none'}
              style={{
                position: 'absolute',
                left: scaleEditorSize(DIY_OPACITY_SLIDER_LEFT),
                top: opacitySliderTop,
                zIndex: 1,
                opacity: draft.activeScene === 'foreground' ? 1 : 0,
              }}>
              <DiyEditorOpacitySlider
                label="背景图透明度"
                value={draft.scenes.foreground.backgroundOpacity}
                onChange={(value) => updateSceneOpacity('foreground', value)}
              />
            </View>
          ) : null}

          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              inset: 0,
            }}>
            <DiyEditorCanvas
              ref={canvasRef}
              backgroundScene={draft.scenes.background}
              foregroundScene={draft.scenes.foreground}
              selectedElement={selectedElement}
              activeTransformOverride={activeTransformOverride}
              assetUriMap={assetUriMap}
              onPressElement={handlePressElement}
              onPressEmpty={() => selectElement(undefined)}
              onBeginGesture={beginElementGesture}
              onUpdateTransform={updateSelectedTransform}
              onFinishGesture={finishElementGesture}
              onDeleteSelected={() => {
                if (selectedElement) {
                  deleteElementById(selectedElement.id);
                }
              }}
              onDoubleTapSelectedText={handleOpenSelectedTextEditor}
              viewportScale={1}
              displayScale={canvasDisplayScale}
              interactionWidth={contentWidth}
              interactionHeight={contentHeight}
              canvasOffsetX={canvasFrameLeft}
              canvasOffsetY={canvasFrameTop}
              interactiveSceneKey={draft.activeScene}
              showBackgroundLayer={isDualMode}
              showForegroundLayer={!isDualMode || draft.activeScene === 'foreground'}
              backgroundLayerOpacity={
                isDualMode && draft.activeScene === 'foreground'
                  ? draft.scenes.foreground.backgroundOpacity
                  : 1
              }
              showCaseOverlay
              caseBaseImageUri={draft.product.caseBaseImageUri}
              caseBackImageUri={draft.product.caseBackImageUri}
              caseMaskImageUri={draft.product.caseMaskImageUri}
              transparentBackground={false}
              showOverflowPreview
            />
          </View>

          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: scaleEditorSize(DIY_CONTENT_ACTIONS_BOTTOM),
              flexDirection: 'row',
              justifyContent: 'center',
              gap: scaleEditorSize(12),
            }}>
            <Pressable
              disabled={!canUndo}
              onPress={undo}
              style={{
                width: scaleEditorSize(32),
                height: scaleEditorSize(32),
                borderRadius: scaleEditorSize(16),
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#15171E',
                shadowOpacity: 0.08,
                shadowRadius: scaleEditorSize(12),
                shadowOffset: { width: 0, height: scaleEditorSize(6) },
                elevation: 3,
              }}>
              <DiyUndoIcon size={scaleEditorSize(18)} color={canUndo ? '#222222' : '#BFBFBF'} />
            </Pressable>

            <Pressable
              disabled={!canRedo}
              onPress={redo}
              style={{
                width: scaleEditorSize(32),
                height: scaleEditorSize(32),
                borderRadius: scaleEditorSize(16),
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#15171E',
                shadowOpacity: 0.08,
                shadowRadius: scaleEditorSize(12),
                shadowOffset: { width: 0, height: scaleEditorSize(6) },
                elevation: 3,
              }}>
              <DiyRedoIcon size={scaleEditorSize(18)} color={canRedo ? '#222222' : '#BFBFBF'} />
            </Pressable>

            <Pressable
              disabled={isSaveButtonDisabled}
              onPress={() => void handleSave()}
              style={{
                width: scaleEditorSize(70),
                height: scaleEditorSize(32),
                borderRadius: scaleEditorSize(16),
                backgroundColor: hasEditableContent ? '#FFFFFF' : '#E2E2E2',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: scaleEditorSize(4),
                shadowColor: '#15171E',
                shadowOpacity: 0.08,
                shadowRadius: scaleEditorSize(12),
                shadowOffset: { width: 0, height: scaleEditorSize(6) },
                elevation: 3,
                opacity: isSaveButtonDisabled ? 0.65 : 1,
              }}>
              {isSaveButtonLoading ? (
                <DiySaveLoadingIndicator size={scaleEditorSize(14)} />
              ) : (
                <>
                  <DiySaveIcon size={scaleEditorSize(16)} color={hasEditableContent ? '#222222' : '#A8A8A8'} />
                  <Text
                    style={{
                      color: hasEditableContent ? '#222222' : '#A8A8A8',
                      fontSize: scaleEditorSize(14),
                      fontWeight: '400',
                    }}>
                    保存
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </View>

      {exportCanvasMounted ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: -canvasRenderHeight - scaleSize(240),
            top: insets.top + scaleEditorSize(DIY_CANVAS_FRAME_TOP),
          }}>
          <View
            ref={exportTextureAtlasRef}
            collapsable={false}
            renderToHardwareTextureAndroid
            needsOffscreenAlphaCompositing
            style={{
              width: canvasRenderHeight,
              height: canvasRenderHeight,
              backgroundColor: 'rgba(0,0,0,0)',
              overflow: 'hidden',
              alignItems: 'flex-start',
              justifyContent: 'flex-start',
            }}>
            <DiyEditorCanvas
              ref={exportCanvasRef}
              backgroundScene={draft.scenes.background}
              foregroundScene={draft.scenes.foreground}
              selectedElement={undefined}
              assetUriMap={assetUriMap}
              onPressElement={() => {}}
              onPressEmpty={() => {}}
              onBeginGesture={() => {}}
              onUpdateTransform={() => {}}
              onFinishGesture={() => {}}
              viewportScale={1}
              displayScale={canvasDisplayScale}
              interactiveSceneKey={undefined}
              showBackgroundLayer={
                exportLayerMode === 'background' ||
                (exportLayerMode === 'composite' && isDualMode)
              }
              showForegroundLayer={
                exportLayerMode === 'foreground' ||
                (exportLayerMode === 'composite' && (!isDualMode || draft.activeScene === 'foreground'))
              }
              backgroundLayerOpacity={1}
              showCaseOverlay={exportLayerMode === 'composite'}
              caseBaseImageUri={draft.product.caseBaseImageUri}
              caseBackImageUri={draft.product.caseBackImageUri}
              caseMaskImageUri={draft.product.caseMaskImageUri}
              transparentBackground={exportLayerMode !== 'composite'}
              ignoreElementOpacity
            />
          </View>
        </View>
      ) : null}

      <View style={{ minHeight: scaleSize(72) }}>
        <View
          pointerEvents={selectedElement ? 'none' : 'auto'}
          accessibilityElementsHidden={Boolean(selectedElement)}
          importantForAccessibility={selectedElement ? 'no-hide-descendants' : 'auto'}
          style={{ opacity: selectedElement ? 0 : 1 }}>
          <DiyEditorToolbar activeTool={uiState.activeTool} onPressTool={handlePressTool} />
        </View>

        <View
          pointerEvents={selectedElement ? 'auto' : 'none'}
          accessibilityElementsHidden={!selectedElement}
          importantForAccessibility={selectedElement ? 'auto' : 'no-hide-descendants'}
          style={{
            position: 'absolute',
            inset: 0,
            opacity: selectedElement ? 1 : 0,
          }}>
          <DiyEditorSelectionActions
            selectedElement={selectedElement}
            selectedTextFontPresetKey={selectedTextElement?.fontPresetKey ?? textStyleDraft.fontPresetKey}
            selectedTextColor={selectedTextElement?.color ?? textStyleDraft.color}
            selectedTextFontSize={selectedTextElement?.fontSize ?? textStyleDraft.fontSize}
            onBack={() => selectElement(undefined)}
            onDuplicate={duplicateSelectedElement}
            onFlipHorizontal={() => flipSelectedElement('horizontal')}
            onFlipVertical={() => flipSelectedElement('vertical')}
            onBringToFront={() => moveSelectedLayerToEdge('front')}
            onSendToBack={() => moveSelectedLayerToEdge('back')}
            onSelectTextFontPreset={handleSelectTextFontPreset}
            onSelectTextColor={handleSelectTextColor}
            onDecreaseTextFontSize={() => handleAdjustTextFontSize(-DIY_TEXT_FONT_SIZE_STEP)}
            onIncreaseTextFontSize={() => handleAdjustTextFontSize(DIY_TEXT_FONT_SIZE_STEP)}
          />
        </View>
      </View>
      {isDualMode && draft.activeScene === 'background' ? (
        <View
          style={{
            backgroundColor: '#F2F2F2',
            // 与 DiyEditorFooter 保持完全一致的容器尺寸，避免切场景时底栏高度跳变。
            minHeight: scaleSize(68) + footerTopGap + bottomSafeSpacing,
            paddingTop: footerTopGap,
            paddingBottom: bottomSafeSpacing,
          }}>
          <Pressable
            disabled={!canAdvanceToForeground}
            onPress={() => {
              if (!canAdvanceToForeground) {
                Alert.alert('请先完成背景图设计', '先添加背景图内容后再进入下一步。');
                return;
              }

              selectScene('foreground');
              closeTool();
              selectElement(undefined);
            }}
            style={{
              width: scaleSize(335),
              height: scaleSize(50),
              borderRadius: scaleSize(25),
              backgroundColor: canAdvanceToForeground ? '#222222' : '#C8C8C8',
              alignSelf: 'center',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#FFFFFF', fontSize: scaleSize(16), fontWeight: '500' }}>下一步</Text>
          </Pressable>
        </View>
      ) : (
        <DiyEditorFooter
          onPreview={handleOpenPreview}
          onSubmit={handleOpenSubmitConfirm}
          previewing={previewing}
          submitting={submitting}
          submitDisabled={!hasEditableContent}
        />
      )}

      <DiyImagePanel
        visible={uiState.activeTool === 'image'}
        onClose={closeTool}
        onSelectFromAlbum={addImageFromPicker}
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
        visible={uiState.activeTool === 'text'}
        onClose={closeTool}
        value={textDraft}
        onChangeText={setTextDraft}
        onSubmit={handleSubmitText}
        editingExisting={selectedElement?.type === 'text'}
      />

      <DiyStickerPanel
        visible={uiState.activeTool === 'sticker'}
        onClose={closeTool}
        presets={stickerPresets}
        onSelectSticker={addStickerElement}
      />

      <DiyLayersPanel
        visible={uiState.activeTool === 'layers'}
        onClose={closeTool}
        layers={orderedLayerElements}
        selectedElementId={selectedElement?.id}
        assetUriMap={assetUriMap}
        onSelectLayer={(elementId) => selectElement(elementId)}
        onBringLayerToFront={(elementId) => moveLayerToEdgeById(elementId, 'front')}
        onSendLayerToBack={(elementId) => moveLayerToEdgeById(elementId, 'back')}
        onDeleteLayer={(elementId) => {
          if (selectedElement?.id === elementId) {
            deleteElementById(elementId);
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

      <DiyHelpModal
        visible={helpVisible}
        isDualMode={isDualMode}
        onClose={() => setHelpVisible(false)}
      />

      <DiyEditorSubmitConfirmModal
        visible={submitConfirmVisible}
        submitting={submitting}
        onCancel={() => {
          submitAfterSheetCloseRef.current = false;
          setSubmitConfirmVisible(false);
        }}
        onConfirm={() => {
          submitAfterSheetCloseRef.current = true;
          setSubmitConfirmVisible(false);
        }}
        onAfterClose={() => {
          if (!submitAfterSheetCloseRef.current) {
            return;
          }

          submitAfterSheetCloseRef.current = false;
          void handleSubmit();
        }}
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
