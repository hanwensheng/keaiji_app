import { useDiyExport, waitForNextFrame, waitBeforeExportRetry, SAVE_EXPORT_MAX_ATTEMPTS, SAVED_EXPORT_CAPTURE_RESULT } from './use-diy-export';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, BackHandler, InteractionManager, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { case3dElapsedMs, case3dTrace, debugLog } from "@/api";
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH, DIY_ELEMENT_LIMIT_MESSAGE } from "@/features/diy-editor/constants";
import { buildDiyPreviewTextures, createPreviewSession } from "@/features/diy-editor/preview-session";
import { useDiyEditor } from "@/features/diy-editor/use-diy-editor";
import type { DiyDraft, DiyElement, DiyToolKey } from "@/features/diy-editor/types";
import { hasRequiredDiyPreviewBackground, shouldShowDiyRingLayer } from "@/features/diy-editor/utils";
import { useDesignScale } from "@/hooks/use-design-scale";
import { pickFirstParam } from "@/utils/route-params";
import { type DiyEditorRulerMode } from "@/components/diy-editor/diy-editor-ruler";
import { showGlobalToast } from "@/components/ui/toast-service";
import { useAccountProfile } from "@/features/account";
import { useCurrentRouteReturnTo } from "@/hooks/use-current-route-return-to";
import { useSelectedImageCutout } from "./cutout/use-selected-image-cutout";
import { useImageOutlineEditor } from "./outline/use-image-outline-editor";
import { useTextEditor } from "./text/use-text-editor";
import { useWorkspaceFonts } from './text/use-workspace-fonts';

import { useTransformEditor } from './transform/use-transform-editor';
import { useLayerEditor } from './layers/use-layer-editor';
import type { DiyEditorWorkspaceProps, DiyEditorOverviewProps } from './index.type';

const HIDDEN_DIY_TOOL_KEYS = new Set<DiyToolKey>(["cutout", "sticker"]);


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

const DIY_CANVAS_DISPLAY_SCALE = 1.06;
export const DIY_CANVAS_FRAME_TOP = 24;
const DIY_EDITOR_CONTENT_HEIGHT = 594;
export const DIY_OPACITY_SLIDER_LEFT = 6;
const DIY_OPACITY_SLIDER_GROUP_HEIGHT = 272;
const MANUAL_SAVE_MIN_LOADING_MS = 1000;
const FINE_EDITOR_DUPLICATE_ICON = require("@/assets/images/ui/diy-editor/figma/duplicate.png");
const FINE_EDITOR_FLIP_HORIZONTAL_ICON = require("@/assets/images/ui/diy-editor/figma/horizontal.png");
const FINE_EDITOR_FLIP_VERTICAL_ICON = require("@/assets/images/ui/diy-editor/figma/vertical.png");
export const FINE_EDITOR_IMAGE_ICON = require("@/assets/images/ui/diy-editor/image.png");
export const FINE_EDITOR_LAYERS_ICON = require("@/assets/images/ui/diy-editor/layers.png");

/** 保留原工作区 Hook 顺序、交互锁和导出队列；后续按功能逐项拆分。 */
export function useDiyWorkspaceLogic({ mode }: DiyEditorWorkspaceProps) {
  const router = useRouter();
  const { width: screenWidth, scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();

  const { profile } = useAccountProfile();
  const currentReturnTo = useCurrentRouteReturnTo();

  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const canvasRef = useRef<View>(null);
  const selectedElementRef = useRef<DiyElement | undefined>(undefined);
  const lastSelectedElementIdRef = useRef<string | undefined>(undefined);
  const fineEditorAutoSelectKeyRef = useRef<string | null>(null);
  const previewRequestTokenRef = useRef(0);
  const previewOpeningRef = useRef(false);
  const manualSaveInFlightRef = useRef(false);
  const nativePickerActiveRef = useRef(false);
  const backgroundCheckpointPendingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [, setManualSaveLoading] = useState(false);
  const [leaveConfirmVisible, setLeaveConfirmVisible] = useState(false);
  const [missingForegroundConfirmVisible, setMissingForegroundConfirmVisible] =
    useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<
    "overview" | "fine-editor"
  >("overview");
  const [fineEditorConfirming, setFineEditorConfirming] = useState(false);
  const [rulerMode, setRulerMode] = useState<DiyEditorRulerMode>("scale");
  const [activeFineEditorTool, setActiveFineEditorTool] = useState<
    "scale" | "rotate" | "cutout" | "outline" | "text"
  >("scale");
  const [editorViewportHeight, setEditorViewportHeight] = useState(0);
  const [editingTextElementId, setEditingTextElementId] = useState<string>();
  const [textInputRequestVersion, setTextInputRequestVersion] = useState(0);
  const modelName = pickFirstParam(params.model)?.trim() || undefined;
  const brandName = pickFirstParam(params.brand)?.trim() || undefined;
  const routeDraftId = pickFirstParam(params.draftId) || undefined;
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
    selectedElement,
    activeTransformOverride,
    activeScene,
    getCurrentDraft,
    orderedLayerElements,
    selectScene,
    openTool,
    closeTool,
    selectElement,
    updateSceneOpacity,
    addImageFromPicker,
    cutoutSelectedImage,
    confirmSelectedImageCutout,
    addTextElement,
    updateSelectedTextContent,
    expandSelectedTextWidth,
    updateSelectedTextStyle,
    updateSelectedImageOutline,
    beginElementGesture: domainBeginElementGesture,
    updateSelectedTransform: domainUpdateSelectedTransform,
    finishElementGesture: domainFinishElementGesture,
    duplicateSelectedElement: domainDuplicateSelectedElement,
    isAtElementLimit,
    flipSelectedElement: domainFlipSelectedElement,
    moveSelectedLayerToEdge: domainMoveSelectedLayerToEdge,
    moveLayerToEdgeById,
    deleteElementById,
    toggleFillImage,
    saveNow,
    submitDraft,
    reloadDraft,
    switchColorVariant,
  } = useDiyEditor({
    draftId: routeDraftId,
    modelName,
    brandName,
  });
  // 同一个导出 Hook 服务保存、预览和提交，保持原串行队列和同步快照来源。
  const { exportCanvasRef, exportTextureAtlasRef, exportCanvasReadyRef, submitExportCancelledRef,
    exportLayerMode, exportCanvasMounted, exportDraftSnapshot, exportCanvasSize,
    captureOrderPrintImages, captureOrderPrintImagesForSubmit } = useDiyExport({ getCurrentDraft, isDualMode });
  const shouldShowFineEditorRingLayer = Boolean(
    draft?.product.caseRingImageUri &&
      draft.product.materialVariantKey?.toLowerCase() === "mag-safe",
  );
  const pendingImagePickerSourceRef = useRef<"library" | "camera" | null>(null);
  const imagePickerLaunchTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const assetUriMap = useMemo(() => {
    return Object.fromEntries(
      (draft?.assets ?? []).map((item) => [item.id, item.uri]),
    );
  }, [draft?.assets]);
  const selectedTextElement =
    selectedElement?.type === "text" ? selectedElement : undefined;
  const editingTextElement =
    selectedTextElement?.id === editingTextElementId
      ? selectedTextElement
      : undefined;
  const selectedImageElement =
    selectedElement?.type === "image" || selectedElement?.type === "cutout"
      ? selectedElement
      : undefined;
  const imageOutlineEditor = useImageOutlineEditor({
    selectedImageElement,
    disabled: fineEditorConfirming || isCuttingOut,
    updateSelectedImageOutline,
  });
  const textEditor = useTextEditor({
    selectedTextElement,
    disabled: fineEditorConfirming || isCuttingOut,
    updateSelectedTextStyle,
  });
  const selectedImageCutout = useSelectedImageCutout({
    selectedElement,
    assetUriMap,
    fineEditorConfirming,
    isCuttingOut,
    cutoutSelectedImage,
    confirmSelectedImageCutout,
    setErrorMessage,
  });
  const { outlinePreview } = imageOutlineEditor;
  const { textColorPreview, textStylePreview } = textEditor;
  useWorkspaceFonts(draft);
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
  const {
    handlePressElement, handleDeleteEditorElement, handleDeleteSelected,
    handleBringLayerToFront, handleSendLayerToBack, handleDeleteLayer,
    duplicateSelectedElement, moveSelectedLayerToEdge,
  } = useLayerEditor({
    draft, getCurrentDraft, selectElement, closeTool, deleteElementById,
    duplicateSelectedElement: domainDuplicateSelectedElement,
    moveSelectedLayerToEdge: domainMoveSelectedLayerToEdge,
    moveLayerToEdgeById, isDualMode, workspaceMode, setWorkspaceMode, selectedElementRef,
  });
  const {
    selectedTransform, rulerValue, handleRulerChange, handleSelectFineEditorRulerMode,
    handleDoubleTapFillImage, beginElementGesture, updateSelectedTransform,
    finishElementGesture, flipSelectedElement,
  } = useTransformEditor({
    selectedElement, activeTransformOverride, workspaceMode, rulerMode,
    setRulerMode, setActiveFineEditorTool, setEditingTextElementId,
    beginElementGesture: domainBeginElementGesture,
    updateSelectedTransform: domainUpdateSelectedTransform,
    finishElementGesture: domainFinishElementGesture,
    flipSelectedElement: domainFlipSelectedElement, toggleFillImage,
  });
  useEffect(() => {
    selectedElementRef.current = selectedElement;
  }, [selectedElement]);
  useEffect(() => {
    const previousId = lastSelectedElementIdRef.current;
    lastSelectedElementIdRef.current = selectedElement?.id;
    if (selectedElement?.id === previousId) {
      return;
    }

    if (selectedElement?.type === "text") {
      setActiveFineEditorTool("text");
      return;
    }

    if (selectedElement?.type === "image" || selectedElement?.type === "cutout") {
      if (previousId === undefined) {
        // 首次选中进入精修：默认停在缩放。
        setRulerMode("scale");
        setActiveFineEditorTool("scale");
        return;
      }
      // 图层间切换：
      // - 停在描边且目标仍是可描边元素 → 保持描边；
      // - 停在缩放/旋转 → 保持当前选择；
      // - 从文字/抠图等非尺子态切回 → 回到缩放。
      if (
        activeFineEditorTool === "text" ||
        activeFineEditorTool === "cutout"
      ) {
        setRulerMode("scale");
        setActiveFineEditorTool("scale");
      }
    }
  }, [activeFineEditorTool, selectedElement?.id, selectedElement?.type]);
  useEffect(() => {
    if (editingTextElementId && selectedTextElement?.id !== editingTextElementId) {
      setEditingTextElementId(undefined);
    }
  }, [editingTextElementId, selectedTextElement?.id]);
  const handleOpenImageOutline = imageOutlineEditor.open;

  const fineEditorTopBarActions = useMemo(() => {
    // 文字元素 + “文字”tab：固定展示字体/颜色/复制/置顶。
    if (selectedTextElement && activeFineEditorTool === "text") {
      return [
        { key: "font", label: "字体", onPress: textEditor.openFont },
        { key: "color", label: "颜色", onPress: textEditor.openColor },
        { key: "duplicate", label: "复制", icon: FINE_EDITOR_DUPLICATE_ICON, onPress: duplicateSelectedElement },
        { key: "front", label: "置顶", onPress: () => moveSelectedLayerToEdge("front") },
      ];
    }

    // 描边 tab：颜色可重新唤起描边弹窗 / 复制 / 置顶。
    if (activeFineEditorTool === "outline" && selectedImageElement) {
      return [
        { key: "color", label: "颜色", onPress: handleOpenImageOutline },
        { key: "duplicate", label: "复制", icon: FINE_EDITOR_DUPLICATE_ICON, onPress: duplicateSelectedElement },
        { key: "front", label: "置顶", onPress: () => moveSelectedLayerToEdge("front") },
      ];
    }

    // 缩放 tab（或抠图中保持上一状态）：只保留复制/置顶。
    if (rulerMode === "scale") {
      return [
        { key: "duplicate", label: "复制", icon: FINE_EDITOR_DUPLICATE_ICON, onPress: duplicateSelectedElement },
        { key: "front", label: "置顶", onPress: () => moveSelectedLayerToEdge("front") },
      ];
    }

    // 默认旋转 tab：复制/置顶/水平/垂直。
    return [
      { key: "duplicate", label: "复制", icon: FINE_EDITOR_DUPLICATE_ICON, onPress: duplicateSelectedElement },
      { key: "front", label: "置顶", onPress: () => moveSelectedLayerToEdge("front") },
      { key: "horizontal", label: "水平", icon: FINE_EDITOR_FLIP_HORIZONTAL_ICON, onPress: () => flipSelectedElement("horizontal") },
      { key: "vertical", label: "垂直", icon: FINE_EDITOR_FLIP_VERTICAL_ICON, onPress: () => flipSelectedElement("vertical") },
    ];
  }, [
    activeFineEditorTool,
    duplicateSelectedElement,
    flipSelectedElement,
    handleOpenImageOutline,
    moveSelectedLayerToEdge,
    rulerMode,
    selectedImageElement,
    selectedTextElement,
    textEditor.openColor,
    textEditor.openFont,
  ]);

  useEffect(() => {
    // 抠图流程结束：统一回到缩放。
    if (activeFineEditorTool === "cutout" && !selectedImageCutout.state) {
      setRulerMode("scale");
      setActiveFineEditorTool("scale");
    }
  }, [activeFineEditorTool, selectedImageCutout.state]);

  // 描边停留期间若失去可描边对象（取消选中、切到贴纸等，文字元素除外，
  // 文字切到“文字”tab 由上方切图层 effect 管理），自动退回缩放，
  // 避免“高亮描边但无对象可描”的陈旧态。
  useEffect(() => {
    if (
      activeFineEditorTool === "outline" &&
      selectedElement?.type !== "text" &&
      !selectedImageElement
    ) {
      setRulerMode("scale");
      setActiveFineEditorTool("scale");
    }
  }, [activeFineEditorTool, selectedElement?.type, selectedImageElement]);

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
  }, [submitExportCancelledRef]);

  useEffect(() => {
    if (!draft || isDualMode) {
      return;
    }

    if (draft.activeScene !== "foreground") {
      selectScene("foreground");
    }
  }, [draft, isDualMode, selectScene]);

  const closeAllEditorPopups = useCallback(() => {
    closeTool();
  }, [closeTool]);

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
   * 打开预览。
   */
  const handleOpenPreview = useCallback(async () => {
    if (previewOpeningRef.current) {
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
    const previewRequestedAt = Date.now();
    const requestToken = previewRequestTokenRef.current + 1;
    previewRequestTokenRef.current = requestToken;
    InteractionManager.runAfterInteractions(() => {
      case3dTrace("DIY预览", "交互等待完成", {
        platform: Platform.OS,
        waitMs: case3dElapsedMs(previewRequestedAt),
      });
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
                traceSource: "preview",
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
          const shouldShowPreviewRingLayer =
            workspaceMode === "fine-editor"
              ? Boolean(
                  latestDraft?.product.caseRingImageUri &&
                    latestDraft.product.materialVariantKey?.toLowerCase() === "mag-safe",
                )
              : shouldShowDiyRingLayer(latestDraft);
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
            ...(!isDualMode && shouldShowPreviewRingLayer
              ? { foregroundTextureUnderRing: true }
              : {}),
            ringTextureUri:
              shouldShowPreviewRingLayer
                ? latestDraft?.product.caseRingImageUri
                : undefined,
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
    router,
    workspaceMode,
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
              traceSource: "save",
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

    closeAllEditorPopups();

    if (!hasUnsavedChanges) {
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
    router,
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
    router,
    submitDraft,
    submitting,
  ]);

  const handleRequestSubmit = useCallback(() => {
    if (leaving || submitting) {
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
    submitting,
  ]);

  const handlePressSelectedText = useCallback(() => {
    const element = selectedElementRef.current;
    if (
      fineEditorConfirming ||
      isCuttingOut ||
      element?.type !== "text"
    ) {
      return;
    }

    setEditingTextElementId(element.id);
    setTextInputRequestVersion((current) => current + 1);
  }, [fineEditorConfirming, isCuttingOut]);

  const handleTextKeyboardVisibilityChange = useCallback((visible: boolean) => {
    if (visible) {
      setActiveFineEditorTool("text");
    }
  }, []);

  const handleCutoutSelectedImage = selectedImageCutout.start;
  const handleConfirmSelectedImageCutout = selectedImageCutout.confirm;

  /**
   * 切换工具面板，点击同一个工具时收起。
   */
  const handlePressTool = useCallback(
    (tool: DiyToolKey) => {
      if (fineEditorConfirming) {
        return;
      }

      if (tool === "text") {
        if (isAtElementLimit) {
          setErrorMessage(DIY_ELEMENT_LIMIT_MESSAGE);
          return;
        }

        addTextElement(undefined, textEditor.defaultTextStyle);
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

      openTool(tool);
    },
    [
      addTextElement,
      closeTool,
      fineEditorConfirming,
      isAtElementLimit,
      openTool,
      setErrorMessage,
      textEditor.defaultTextStyle,
      uiState.activeTool,
    ],
  );

  /** 总览操作在逻辑层编排，保留原登录门禁、场景切换与选图完成时序。 */
  const overviewActions: Pick<DiyEditorOverviewProps,
    'onSelectScene' | 'onEdit' | 'onUpload' | 'onSwitchColorVariant' | 'onNext'
  > = {
    onSelectScene: (scene) => {
      // 加载态不渲染总览，此处仍守护可空草稿。
      if (!draft) return;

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
    },
    onEdit: () => {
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
    },
    onUpload: (source) => {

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
    },
    onSwitchColorVariant: (variantId) => {
      void switchColorVariant(variantId);
    },
    onNext: () => {
      selectScene("foreground");
      selectElement(undefined);
    },
  };

  return {
    router,
    scaleSize,
    insets,
    canvasRef,
    exportCanvasRef,
    exportTextureAtlasRef,
    selectedElementRef,
    rulerValue,
    handleRulerChange,
    handleDeleteSelected,
    handleBringLayerToFront,
    handleSendLayerToBack,
    handleDeleteLayer,
    exportCanvasReadyRef,
    exportLayerMode,
    exportCanvasMounted,
    exportDraftSnapshot,
    exportCanvasSize,
    submitting,
    leaving,
    previewing,
    leaveConfirmVisible,
    setLeaveConfirmVisible,
    missingForegroundConfirmVisible,
    setMissingForegroundConfirmVisible,
    workspaceMode,
    fineEditorConfirming,
    rulerMode,
    activeFineEditorTool,
    setActiveFineEditorTool,
    setEditorViewportHeight,
    textInputRequestVersion,
    isDualMode,
    scaleEditorSize,
    contentWidth,
    contentHeight,
    canvasDisplayScale,
    canvasRenderWidth,
    canvasRenderHeight,
    canvasFrameLeft,
    canvasFrameTop,
    opacitySliderTop,
    draft,
    isLoading,
    isCuttingOut,
    uiState,
    selectedElement,
    activeTransformOverride,
    activeScene,
    orderedLayerElements,
    closeTool,
    selectElement,
    updateSceneOpacity,
    updateSelectedTextContent,
    expandSelectedTextWidth,
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    moveLayerToEdgeById,
    shouldShowFineEditorRingLayer,
    assetUriMap,
    editingTextElement,
    selectedImageElement,
    imageOutlineEditor,
    textEditor,
    selectedImageCutout,
    outlinePreview,
    textColorPreview,
    textStylePreview,
    hasEditorLayers,
    hasPreviewBackground,
    selectedTransform,
    handleOpenImageOutline,
    fineEditorTopBarActions,
    handleOpenPreview,
    handleConfirmFineEditor,
    handleDeleteEditorElement,
    handleDoubleTapFillImage,
    handleSelectImageSource,
    handleAfterCloseImagePanel,
    handleRequestLeave,
    handleConfirmLeave,
    handleSubmit,
    handleRequestSubmit,
    handlePressElement,
    handlePressSelectedText,
    handleTextKeyboardVisibilityChange,
    handleSelectFineEditorRulerMode,
    handleCutoutSelectedImage,
    handleConfirmSelectedImageCutout,
    handlePressTool,
    overviewActions,
  };
}
