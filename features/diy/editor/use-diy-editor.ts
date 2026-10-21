import type { UseDiyEditorParams } from './types';
import { getDiyElementCount } from '../document/queries';
import { useEditorState } from './use-editor-state';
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
 * 只暴露在用的编辑能力；子模块不互相调用或重新创建编辑状态。
 */
export function useDiyEditor(params: UseDiyEditorParams) {
  const state = useEditorState();
  const mutations = useEditorMutations(state);
  const loading = useEditorLoading({ ...state, ...params });
  const save = useEditorSaveLifecycle(state);
  const images = useEditorImages({ ...state, ...mutations, persistCurrentDraft: save.persistCurrentDraft });
  const cutout = useEditorCutout({ ...state, persistCurrentDraft: save.persistCurrentDraft });
  const text = useEditorText({ ...state, ...mutations });
  // 翻转落盘也必须经过领域命令，组合入口向变换 Hook 注入统一写回能力。
  const transform = useEditorTransform({ ...state, ...mutations });
  const layers = useEditorLayers({ ...state, ...mutations });
  const product = useEditorProduct(state);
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
    orderedActiveElements,
    orderedLayerElements,
    openTool,
    closeTool,
    selectElement,
  } = state;
  const { isAtElementLimit, updateSceneOpacity, selectScene: selectSceneCommand } = mutations;
  const { reloadDraft } = loading;
  const { isSaving, saveNow, submitDraft, updateRenderedPreviewUri } = save;
  const { addImageFromPicker } = images;
  const {
    isCuttingOut,
    cutoutSelectedImage,
    confirmSelectedImageCutout,
  } = cutout;
  const {
    addTextElement,
    updateSelectedTextContent,
    expandSelectedTextWidth,
    updateSelectedTextStyle,
    updateSelectedImageOutline,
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
    orderedActiveElements,
    orderedLayerElements,
    selectScene: selectSceneCommand,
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
    saveNow,
    submitDraft,
    updateRenderedPreviewUri,
    reloadDraft,
    syncProductSelection,
    switchColorVariant,
    resetEditorContent,
  };
}
