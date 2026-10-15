import type { UseDiyEditorParams } from './types';
import { getDiyElementCount } from '../document/queries';
import { useEditorState } from './use-editor-state';
import { useEditorHistory } from './use-editor-history';
import { useEditorMutations } from './use-editor-mutations';
import { useEditorLoading } from './use-editor-loading';
import { useEditorSaveLifecycle } from './save-lifecycle';
import { useEditorImages } from './use-editor-images';
import { useEditorCutout } from './use-editor-cutout';
import { useEditorText } from './use-editor-text';
import { useEditorTransform } from './use-editor-transform';
import { useEditorLayers } from './use-editor-layers';
import { useEditorProduct } from './use-editor-product';

/**
 * 编辑器组合入口：共享一份状态/ref，将加载、保存与各类操作交给对应模块。
 * 保留原返回接口；子模块只接收所需字段，不互相调用或重新创建编辑状态。
 */
export function useDiyEditor(params: UseDiyEditorParams) {
  const state = useEditorState();
  const history = useEditorHistory(state);
  const mutations = useEditorMutations({ ...state, ...history });
  const loading = useEditorLoading({ ...state, ...history, ...params });
  const save = useEditorSaveLifecycle(state);
  const images = useEditorImages({ ...state, ...mutations, ...history });
  const cutout = useEditorCutout({ ...state, ...mutations, ...history });
  const text = useEditorText({ ...state, ...mutations });
  // 翻转落盘也必须经过领域命令，组合入口向变换 Hook 注入统一写回能力。
  const transform = useEditorTransform({ ...state, ...history, ...mutations });
  const layers = useEditorLayers({ ...state, ...mutations });
  const product = useEditorProduct({ ...state, ...history });
  const {
    draft,
    hasUnsavedChanges,
    isLoading,
    errorMessage,
    setErrorMessage,
    uiState,
    setUiState,
    textDraft,
    setTextDraft,
    selectedElement,
    activeTransformOverride,
    selectedElementSceneKey,
    getCurrentDraft,
    activeScene,
    cutoutLibraryAssets,
    pendingCutoutAsset,
    orderedActiveElements,
    orderedLayerElements,
    openTool,
    closeTool,
    selectElement,
  } = state;
  const { historyPast, historyFuture, undo, redo } = history;
  const { isAtElementLimit, updateSceneOpacity, selectScene: selectSceneCommand } = mutations;
  const { reloadDraft } = loading;
  const { isSaving, saveNow, submitDraft, updateRenderedPreviewUri } = save;
  const { addImageFromPicker, addCutoutFromPicker } = images;
  const {
    isCuttingOut,
    addCutoutToCanvas,
    cutoutSelectedImage,
    confirmSelectedImageCutout,
    dismissPendingCutout,
    removeCutoutAsset,
  } = cutout;
  const {
    addTextElement,
    updateSelectedTextContent,
    expandSelectedTextWidth,
    updateSelectedTextStyle,
    updateSelectedImageOutline,
    addStickerElement,
  } = text;
  const {
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    flipSelectedElement,
  } = transform;
  const {
    deleteSelectedElement,
    duplicateSelectedElement,
    moveSelectedLayer,
    moveSelectedLayerToEdge,
    moveLayerToEdgeById,
    toggleSelectedVisible,
    toggleSelectedLocked,
    deleteElementById,
    toggleFillImage,
  } = layers;
  const { syncProductSelection, switchColorVariant, resetEditorContent } = product;

  return {
    draft,
    draftId: draft?.draftId,
    hasUnsavedChanges,
    isLoading,
    isSaving,
    isCuttingOut,
    errorMessage,
    elementCount: draft ? getDiyElementCount(draft) : 0,
    isAtElementLimit,
    setErrorMessage,
    uiState,
    setUiState,
    textDraft,
    setTextDraft,
    selectedElement,
    activeTransformOverride,
    selectedElementSceneKey,
    getCurrentDraft,
    activeScene,
    cutoutLibraryAssets,
    pendingCutoutAsset,
    orderedActiveElements,
    orderedLayerElements,
    canUndo: historyPast.length > 0,
    canRedo: historyFuture.length > 0,
    selectScene: selectSceneCommand,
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
    expandSelectedTextWidth,
    updateSelectedTextStyle,
    updateSelectedImageOutline,
    addStickerElement,
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    deleteSelectedElement,
    duplicateSelectedElement,
    flipSelectedElement,
    moveSelectedLayer,
    moveSelectedLayerToEdge,
    moveLayerToEdgeById,
    toggleSelectedVisible,
    toggleSelectedLocked,
    deleteElementById,
    toggleFillImage,
    undo,
    redo,
    saveNow,
    submitDraft,
    updateRenderedPreviewUri,
    reloadDraft,
    syncProductSelection,
    switchColorVariant,
    resetEditorContent,
  };
}
