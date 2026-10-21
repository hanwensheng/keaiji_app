/** 产品操作：效果/材质/颜色回填与清空；领域命令立即更新意图，共用保存队列持久化。 */
import {
  useCallback,
} from 'react';
import {
  updateDraftProductSelection,
} from '../draft';
import { applyDraftProductSelection, clearDraftDesignContent } from '../draft/product';
import { cloneDraft, buildDraftSummary, createNowIsoString } from '../document/queries';
import type { useEditorSaveLifecycle } from './save-lifecycle';
import type {
  useEditorState,
} from './use-editor-state';

export function useEditorProduct(context: Pick<ReturnType<typeof useEditorState>,

  'draftRef'
  | 'commitDraftState'
  | 'selectedElementIdRef'
  | 'setUiState'> & Pick<ReturnType<typeof useEditorSaveLifecycle>, 'persistCurrentDraft'>) {
  const {
    draftRef,
    commitDraftState,
    selectedElementIdRef,
    setUiState,
    persistCurrentDraft,
  } = context;

  /**
   * 将当前效果/材质信息补记到草稿里。
   */
  const syncProductSelection = useCallback(
    async (patch: Parameters<typeof updateDraftProductSelection>[1]) => {
      if (!draftRef.current) {
        return null;
      }

      const next = cloneDraft(draftRef.current);
      applyDraftProductSelection(next, { ...patch,
        ...(patch.colorVariants ? { colorVariants: patch.colorVariants.map(variant => ({ ...variant })) } : {}),
      });
      next.updatedAt = createNowIsoString();
      next.summary = buildDraftSummary(next);
      // 先应用调用时的用户意图；后续编辑共用保存队列，不回填旧整份文档。
      commitDraftState(next);
      return persistCurrentDraft();
    },
    [commitDraftState, draftRef, persistCurrentDraft]
  );

  /**
   * 切换机型颜色变体(modelImgList)。
   * 整套替换底图/镜头图/3D 模型，用户图层保持不动；
   * 变更经由产品领域命令自动失效旧的预览与成图。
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

    const next = clearDraftDesignContent(cloneDraft(draftRef.current));
    next.updatedAt = createNowIsoString();
    next.summary = buildDraftSummary(next);
    commitDraftState(next);
    selectedElementIdRef.current = undefined;
    setUiState({ activeTool: null, previewVisible: false, selectedElementId: undefined });
    return persistCurrentDraft();
  }, [commitDraftState, draftRef, selectedElementIdRef, setUiState, persistCurrentDraft]);

  return {
    syncProductSelection,
    switchColorVariant,
    resetEditorContent,
  };
}
