/** 抠图操作：预览请求与确认写回分离，共用同步请求锁；兼容待确认图库行为不改变现有入口。 */
import {
  useState,
  useRef,
  useCallback,
} from 'react';
import {
  addCutoutAssetToDraft,
  clearPendingCutoutAsset,
  removeDraftAsset,
  requestSelectedImageCutout,
  saveDiyDraft,
  replaceImageWithCutoutResult,
} from '../draft';
import type {
  PreparedSelectedImageCutout,
} from '../draft';
import {
  findDiyElementLocation,
} from './state';
import {
  cloneDraft,
} from '../document/queries';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorMutations,
} from './use-editor-mutations';
import type {
  useEditorHistory,
} from './use-editor-history';

export function useEditorCutout(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorMutations> & ReturnType<typeof useEditorHistory>,

  'draftRef'
  | 'rejectElementAddition'
  | 'setErrorMessage'
  | 'commitDraftState'
  | 'selectedElementIdRef'
  | 'setUiState'
  | 'pushHistorySnapshot'>) {
  const {
    draftRef,
    rejectElementAddition,
    setErrorMessage,
    commitDraftState,
    selectedElementIdRef,
    setUiState,
    pushHistorySnapshot,
  } = context;

  const [isCuttingOut, setIsCuttingOut] = useState(false);

  /** 抠图请求与确认共用同步锁，防止同一帧重复发起；finally 必须释放。 */
  const cuttingOutRef = useRef(false);

  /**
   * 将图库中的抠图结果真正添加到目标编辑场景。
   */
  const addCutoutToCanvas = useCallback(
    async (assetId: string) => {
      const currentDraft = draftRef.current;

      if (!currentDraft) {
        return null;
      }

      if (rejectElementAddition(currentDraft)) {
        return null;
      }

      const savedResult = await addCutoutAssetToDraft({
        draftId: currentDraft.draftId,
        assetId,
      });

      if (!savedResult) {
        setErrorMessage('添加抠图失败，请稍后重试。');
        return null;
      }

      commitDraftState(savedResult.draft);
      selectedElementIdRef.current = savedResult.elementId;
      setUiState((current) => ({
        ...current,
        activeTool: null,
        selectedElementId: savedResult.elementId,
      }));

      return savedResult;
    },
    [commitDraftState, rejectElementAddition, draftRef, setErrorMessage, selectedElementIdRef, setUiState]
  );

  /**
   * 关闭抠图完成确认态，并丢弃这次未确认添加的抠图结果。
   */
  const dismissPendingCutout = useCallback(async () => {
    const currentDraft = draftRef.current;

    if (!currentDraft) {
      return null;
    }

    const savedDraft = await clearPendingCutoutAsset(currentDraft.draftId);

    if (savedDraft) {
      commitDraftState(savedDraft);
    }

    return savedDraft;
  }, [commitDraftState, draftRef]);

  /**
   * 删除抠图库中的单个结果素材，并同步移除画布上的关联元素。
   */
  const removeCutoutAsset = useCallback(
    async (assetId: string) => {
      const currentDraft = draftRef.current;

      if (!currentDraft) {
        return null;
      }

      const savedDraft = await removeDraftAsset({
        draftId: currentDraft.draftId,
        assetId,
      });

      if (!savedDraft) {
        setErrorMessage('删除抠图失败，请稍后重试。');
        return null;
      }

      commitDraftState(savedDraft);
      const selectedElementStillExists = selectedElementIdRef.current
        ? [
            ...savedDraft.scenes.background.elements,
            ...savedDraft.scenes.foreground.elements,
          ].some((item) => item.id === selectedElementIdRef.current)
        : false;
      if (!selectedElementStillExists) {
        selectedElementIdRef.current = undefined;
      }
      setUiState((current) => {
        if (!current.selectedElementId) {
          return current;
        }

        const stillExists = [
          ...savedDraft.scenes.background.elements,
          ...savedDraft.scenes.foreground.elements,
        ].some((item) => item.id === current.selectedElementId);

        return stillExists
          ? current
          : {
              ...current,
              selectedElementId: undefined,
            };
      });

      return savedDraft;
    },
    [commitDraftState, draftRef, setErrorMessage, selectedElementIdRef, setUiState]
  );

  /** 请求当前选中图片的抠图预览，不修改草稿或画布。 */
  const cutoutSelectedImage = useCallback(async () => {
    if (cuttingOutRef.current) {
      return null;
    }

    const currentDraft = draftRef.current;
    const selectedLocation = findDiyElementLocation(currentDraft, selectedElementIdRef.current);

    if (!currentDraft || !selectedLocation || selectedLocation.element.type !== 'image') {
      setErrorMessage('请先选中一张普通图片。');
      return null;
    }

    const selectedImageElement = selectedLocation.element;
    const sourceAsset = currentDraft.assets.find(
      (item) => item.id === selectedImageElement.assetId
    );

    if (!sourceAsset?.uri) {
      setErrorMessage('未找到原始图片，请重新添加后再试。');
      return null;
    }

    cuttingOutRef.current = true;
    setIsCuttingOut(true);

    try {
      const preparedCutout = await requestSelectedImageCutout({
        draftId: currentDraft.draftId,
        elementId: selectedImageElement.id,
      });

      if (!preparedCutout) {
        throw new Error('抠图失败，请稍后重试。');
      }

      return {
        status: 'success' as const,
        sourceUri: sourceAsset.uri,
        resultUri: preparedCutout.remoteUri,
        preparedCutout,
      };
    } catch (error) {
      return {
        status: 'failure' as const,
        sourceUri: sourceAsset.uri,
        message:
          error instanceof Error && error.message.trim()
            ? error.message
            : '抠图失败，请稍后重试。',
      };
    } finally {
      cuttingOutRef.current = false;
      setIsCuttingOut(false);
    }
  }, [draftRef, selectedElementIdRef, setErrorMessage]);

  /** 用户确认预览结果后，才将透明图写入草稿并替换当前图层。 */
  const confirmSelectedImageCutout = useCallback(
    async (preparedCutout: PreparedSelectedImageCutout) => {
      if (cuttingOutRef.current) {
        return null;
      }

      const currentDraft = draftRef.current;
      const sourceAsset = currentDraft?.assets.find(
        (item) => item.id === preparedCutout.sourceAssetId
      );

      if (!currentDraft || !sourceAsset?.uri) {
        return {
          status: 'failure' as const,
          sourceUri: sourceAsset?.uri ?? preparedCutout.remoteUri,
          message: '原始图片已变更，请重新发起抠图。',
        };
      }

      const previousDraft = cloneDraft(currentDraft);
      cuttingOutRef.current = true;
      setIsCuttingOut(true);

      try {
        await saveDiyDraft(currentDraft);
        const savedResult = await replaceImageWithCutoutResult({
          draftId: currentDraft.draftId,
          preparedCutout,
        });

        if (!savedResult) {
          throw new Error('原始图片已变更，请重新发起抠图。');
        }

        pushHistorySnapshot(previousDraft);
        commitDraftState(savedResult.draft);
        return { status: 'success' as const };
      } catch (error) {
        return {
          status: 'failure' as const,
          sourceUri: sourceAsset.uri,
          message:
            error instanceof Error && error.message.trim()
              ? error.message
              : '抠图替换失败，请稍后重试。',
        };
      } finally {
        cuttingOutRef.current = false;
        setIsCuttingOut(false);
      }
    },
    [commitDraftState, pushHistorySnapshot, draftRef]
  );

  return {
    isCuttingOut,
    addCutoutToCanvas,
    cutoutSelectedImage,
    confirmSelectedImageCutout,
    dismissPendingCutout,
    removeCutoutAsset,
  };
}
