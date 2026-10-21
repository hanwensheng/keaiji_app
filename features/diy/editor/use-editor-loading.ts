/** 加载/恢复生命周期：解析会话、回填裁剪结果；旧初始化任务在 cleanup 后不写回。 */
import {
  useRef,
  useEffect,
  useCallback,
} from 'react';
import {
  resolveDiyDraftSession,
  loadDiyDraft,
} from '../draft';
import {
  createDraftEditSignature,
} from './state';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  UseDiyEditorParams,
} from './types';

export function useEditorLoading(context: Pick<ReturnType<typeof useEditorState>,

  'setIsLoading'
  | 'setErrorMessage'
  | 'commitDraftState'
  | 'initialEditSignatureRef'
  | 'setTextDraft'
  | 'hasHydratedRef'
  | 'draftRef'
  | 'selectedElementIdRef'
  | 'setUiState'> & UseDiyEditorParams) {
  const {
    setIsLoading,
    setErrorMessage,
    commitDraftState,
    initialEditSignatureRef,
    setTextDraft,
    hasHydratedRef,
    draftRef,
    selectedElementIdRef,
    setUiState,
    modelName,
    brandName,
    draftId,
  } = context;

  // 页面焦点快速切换可能并发触发 reload；只允许最后一次读取结果回填，避免旧快照覆盖新草稿。
  const reloadTokenRef = useRef(0);
  const mountedRef = useRef(false);

  /**
   * 首次加载或创建本地草稿。
   */
  useEffect(() => {
    let isMounted = true;
    mountedRef.current = true;
    reloadTokenRef.current += 1;

    async function bootstrapDraft() {
      try {
        setIsLoading(true);
        const nextDraft = await resolveDiyDraftSession({
          draftId,
          modelName,
          brandName,
          createIfMissing: Boolean(modelName),
        });

        if (!isMounted) {
          return;
        }

        if (!nextDraft) {
          setErrorMessage('未找到可编辑草稿，请先完成手机型号选择。');
          return;
        }

        commitDraftState(nextDraft);
        initialEditSignatureRef.current = {
          draftId: nextDraft.draftId,
          signature: createDraftEditSignature(nextDraft),
        };
        setTextDraft('');
        hasHydratedRef.current = true;
      } catch (error) {
        if (!isMounted) {
          return;
        }

        setErrorMessage('DIY 草稿初始化失败，请稍后重试。');
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void bootstrapDraft();

    return () => {
      isMounted = false;
      mountedRef.current = false;
      reloadTokenRef.current += 1;
    };
  }, [brandName, commitDraftState, draftId, modelName, setIsLoading, setErrorMessage, initialEditSignatureRef, setTextDraft, hasHydratedRef, draftRef]);

  /**
   * 在页面重新获得焦点时刷新草稿。
   * 该能力用于承接“裁剪页写入草稿 -> 返回编辑器”的最新数据回填。
   */
  const reloadDraft = useCallback(async () => {
    const reloadToken = ++reloadTokenRef.current;
    const previousDraft = draftRef.current;
    const targetDraftId = previousDraft?.draftId ?? draftId;

    if (!targetDraftId || !mountedRef.current) {
      return null;
    }

    const latestDraft = await loadDiyDraft(targetDraftId);

    // 读取期间本地编辑/保存回填/换草稿都会替换同步 ref。
    // 此时旧磁盘结果不能覆盖更新后的会话；卸载与重载也使旧请求失效。
    if (!latestDraft || !mountedRef.current || reloadToken !== reloadTokenRef.current ||
      draftRef.current !== previousDraft) {
      return null;
    }

    const previousElementIds = new Set(
      [
        ...(previousDraft?.scenes.background.elements ?? []),
        ...(previousDraft?.scenes.foreground.elements ?? []),
      ].map((element) => element.id)
    );
    const insertedElementId = [
      ...latestDraft.scenes.background.elements,
      ...latestDraft.scenes.foreground.elements,
    ].find((element) => !previousElementIds.has(element.id))?.id;
    commitDraftState(latestDraft);
    if (insertedElementId) {
      selectedElementIdRef.current = insertedElementId;
    } else if (
      selectedElementIdRef.current &&
      ![
        ...latestDraft.scenes.background.elements,
        ...latestDraft.scenes.foreground.elements,
      ].some((item) => item.id === selectedElementIdRef.current)
    ) {
      selectedElementIdRef.current = undefined;
    }
    setUiState((current) => {
      if (insertedElementId) {
        return {
          ...current,
          activeTool: null,
          selectedElementId: insertedElementId,
        };
      }

      if (!current.selectedElementId) {
        return current;
      }

      const hasSelectedElement = [
        ...latestDraft.scenes.background.elements,
        ...latestDraft.scenes.foreground.elements,
      ].some((item) => item.id === current.selectedElementId);

      return hasSelectedElement
        ? current
        : {
            ...current,
            selectedElementId: undefined,
          };
    });
    return latestDraft;
  }, [commitDraftState, draftId, draftRef, selectedElementIdRef, setUiState]);

  return {
    reloadDraft,
  };
}
