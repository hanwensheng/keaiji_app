/** 加载/恢复生命周期：解析会话、回填裁剪结果、合并远端素材；旧初始化任务在 cleanup 后不写回。 */
import {
  useRef,
  useEffect,
  useCallback,
} from 'react';
import {
  resolveDiyDraftSession,
  syncRemoteCutoutLibrary,
  loadDiyDraft,
} from '../draft';
import {
  createDraftEditSignature,
  createDraftQuickSignature,
} from './state';
import {
  cloneDraft,
  createNowIsoString,
  buildDraftSummary,
} from '../document/queries';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorHistory,
} from './use-editor-history';
import type {
  UseDiyEditorParams,
} from './types';

export function useEditorLoading(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorHistory>,

  'setIsLoading'
  | 'setErrorMessage'
  | 'commitDraftState'
  | 'initialEditSignatureRef'
  | 'setTextDraft'
  | 'clearHistory'
  | 'clearFuture'
  | 'hasHydratedRef'
  | 'draftRef'
  | 'pushHistorySnapshot'
  | 'selectedElementIdRef'
  | 'setUiState'> & UseDiyEditorParams) {
  const {
    setIsLoading,
    setErrorMessage,
    commitDraftState,
    initialEditSignatureRef,
    setTextDraft,
    clearHistory,
    clearFuture,
    hasHydratedRef,
    draftRef,
    pushHistorySnapshot,
    selectedElementIdRef,
    setUiState,
    modelName,
    brandName,
    draftId,
  } = context;

  /** 同一草稿只发起一次兼容图库同步；异步合并以当前草稿为准，不覆盖新编辑。 */
  const remoteCutoutSyncDraftIdRef = useRef<string | null>(null);
  // 页面焦点快速切换可能并发触发 reload；只允许最后一次读取结果回填，避免旧快照覆盖新草稿。
  const reloadTokenRef = useRef(0);

  /**
   * 首次加载或创建本地草稿。
   */
  useEffect(() => {
    let isMounted = true;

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
        clearHistory();
        hasHydratedRef.current = true;

        if (remoteCutoutSyncDraftIdRef.current === nextDraft.draftId) {
          return;
        }

        remoteCutoutSyncDraftIdRef.current = nextDraft.draftId;
        void syncRemoteCutoutLibrary(nextDraft.draftId).then((syncedDraft) => {
          if (!isMounted || !syncedDraft) {
            return;
          }

          const currentDraft = draftRef.current;

          if (!currentDraft || currentDraft.draftId !== syncedDraft.draftId) {
            return;
          }

          const currentRemoteIds = new Set(
            currentDraft.assets
              .filter((asset) => asset.kind === 'cutout-result' && asset.remoteId)
              .map((asset) => asset.remoteId)
          );
          const currentRemoteUris = new Set(
            currentDraft.assets
              .filter((asset) => asset.kind === 'cutout-result' && asset.remoteUri)
              .map((asset) => asset.remoteUri)
          );
          const missingRemoteAssets = syncedDraft.assets.filter(
            (asset) => {
              if (asset.kind !== 'cutout-result') {
                return false;
              }

              const alreadyHasRemoteId = Boolean(asset.remoteId && currentRemoteIds.has(asset.remoteId));
              const alreadyHasRemoteUri = Boolean(asset.remoteUri && currentRemoteUris.has(asset.remoteUri));
              return !alreadyHasRemoteId && !alreadyHasRemoteUri;
            }
          );

          if (missingRemoteAssets.length === 0) {
            return;
          }

          const mergedDraft = cloneDraft(currentDraft);
          mergedDraft.assets = [...missingRemoteAssets, ...mergedDraft.assets];
          mergedDraft.updatedAt = createNowIsoString();
          mergedDraft.summary = buildDraftSummary(mergedDraft);
          commitDraftState(mergedDraft);
        }).catch(() => undefined);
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
    };
  }, [brandName, commitDraftState, draftId, modelName, setIsLoading, setErrorMessage, initialEditSignatureRef, setTextDraft, clearHistory, hasHydratedRef, draftRef]);

  /**
   * 在页面重新获得焦点时刷新草稿。
   * 该能力用于承接“裁剪页写入草稿 -> 返回编辑器”的最新数据回填。
   */
  const reloadDraft = useCallback(async () => {
    const reloadToken = ++reloadTokenRef.current;
    const targetDraftId = draftRef.current?.draftId ?? draftId;

    if (!targetDraftId) {
      return null;
    }

    const latestDraft = await loadDiyDraft(targetDraftId);

    if (!latestDraft || reloadToken !== reloadTokenRef.current) {
      return null;
    }

    const previousDraft = draftRef.current;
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
    const shouldCompareDeep =
      previousDraft !== null &&
      previousDraft.draftId === latestDraft.draftId &&
      createDraftQuickSignature(previousDraft) !== createDraftQuickSignature(latestDraft);
    const hasEditChanges =
      shouldCompareDeep &&
      createDraftEditSignature(previousDraft) !== createDraftEditSignature(latestDraft);

    if (hasEditChanges) {
      pushHistorySnapshot(previousDraft);
      clearFuture();
    }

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
  }, [commitDraftState, draftId, pushHistorySnapshot, draftRef, clearFuture, selectedElementIdRef, setUiState]);

  return {
    reloadDraft,
  };
}
