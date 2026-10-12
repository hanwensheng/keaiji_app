/** 产品操作：效果/材质/颜色回填与清空；领域仓储决定成图失效，成功才更新编辑状态。 */
import {
  useCallback,
} from 'react';
import {
  updateDraftProductSelection,
  clearDraftDesign,
} from '../draft';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorHistory,
} from './use-editor-history';

export function useEditorProduct(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorHistory>,

  'draftRef'
  | 'commitDraftState'
  | 'selectedElementIdRef'
  | 'setUiState'
  | 'setHistoryPast'
  | 'setHistoryFuture'>) {
  const {
    draftRef,
    commitDraftState,
    selectedElementIdRef,
    setUiState,
    setHistoryPast,
    setHistoryFuture,
  } = context;

  /**
   * 将当前效果/材质信息补记到草稿里。
   */
  const syncProductSelection = useCallback(
    async (patch: Parameters<typeof updateDraftProductSelection>[1]) => {
      if (!draftRef.current) {
        return null;
      }

      const savedDraft = await updateDraftProductSelection(draftRef.current.draftId, patch);

      if (savedDraft) {
        commitDraftState(savedDraft);
      }

      return savedDraft;
    },
    [commitDraftState, draftRef]
  );

  /**
   * 切换机型颜色变体(modelImgList)。
   * 整套替换底图/镜头图/3D 模型，用户图层保持不动；
   * 变更经由 updateDraftProductSelection 自动失效旧的预览与成图。
   */
  const switchColorVariant = useCallback(
    async (variantId: string) => {
      const currentDraft = draftRef.current;

      if (!currentDraft) {
        return null;
      }

      const variant = currentDraft.product.colorVariants?.find((item) => item.id === variantId);

      if (!variant) {
        return null;
      }

      return syncProductSelection({
        activeColorVariantId: variant.id,
        ...(variant.baseImageUri
          ? { caseBaseImageUri: variant.baseImageUri, caseBackImageUri: variant.baseImageUri }
          : {}),
        ...(variant.maskImageUri ? { caseMaskImageUri: variant.maskImageUri } : {}),
        ...(variant.modelGlbUri ? { caseModelGlbUri: variant.modelGlbUri } : {}),
      });
    },
    [syncProductSelection, draftRef]
  );

  /**
   * 清空整个 DIY 编辑内容。
   */
  const resetEditorContent = useCallback(async () => {
    if (!draftRef.current) {
      return null;
    }

    const savedDraft = await clearDraftDesign(draftRef.current.draftId);

    if (savedDraft) {
      commitDraftState(savedDraft);
      selectedElementIdRef.current = undefined;
      setUiState({
        activeTool: null,
        previewVisible: false,
        selectedElementId: undefined,
      });
      setHistoryPast([]);
      setHistoryFuture([]);
    }

    return savedDraft;
  }, [commitDraftState, draftRef, selectedElementIdRef, setUiState, setHistoryPast, setHistoryFuture]);

  return {
    syncProductSelection,
    switchColorVariant,
    resetEditorContent,
  };
}
