import { useCallback, useEffect, useRef } from 'react';
import type { DiyDraft, DiyDraftAsset } from '../document/types';
import { cloneDraft } from '../document/queries';
import { applyPreparedImageAsset } from '../document/commands';
import { discardUnreferencedDraftAssets } from '../draft';
import type { useEditorState } from './use-editor-state';
import type { useEditorSaveLifecycle } from './save-lifecycle';

type AssetResult = { draft: DiyDraft; asset: DiyDraftAsset; elementId: string };
type Guard = { base: DiyDraft; isCurrent: () => boolean };
type Context = Pick<ReturnType<typeof useEditorState>,
  'draftRef' | 'commitDraftState'> &
  Pick<ReturnType<typeof useEditorSaveLifecycle>, 'persistCurrentDraft'>;

/** 图片准备不占保存队列；完成后只合入素材增量，再经唯一检查点持久化最新会话。 */
export function useEditorAssetMutation(context: Context) {
  const { draftRef, commitDraftState, persistCurrentDraft } = context;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const capture = useCallback((): Guard | null => {
    const current = draftRef.current;
    if (!current || !mountedRef.current) return null;
    const base = cloneDraft(current);
    const product = JSON.stringify(base.product);
    return { base, isCurrent: () => {
      const latest = draftRef.current;
      return mountedRef.current && latest?.draftId === base.draftId && latest.storageSession === base.storageSession &&
        JSON.stringify(latest.product) === product;
    } };
  }, [draftRef]);

  const finish = useCallback(async (result: AssetResult, guard: Guard, sourceAssetId?: string) => {
    if (!guard.isCurrent()) return null;
    const current = draftRef.current!;
    const element = [...result.draft.scenes.background.elements, ...result.draft.scenes.foreground.elements]
      .find(item => item.id === result.elementId);
    const next = element && applyPreparedImageAsset(element, result.asset, sourceAssetId)(current);
    if (!next) {
      // 本地等待期间可能已达上限/删除目标；恢复最新本地状态后只回收未被引用的新素材。
      await persistCurrentDraft();
      await discardUnreferencedDraftAssets(result.draft.draftId, [result.asset]);
      return null;
    }
    if (next !== current) {
      commitDraftState(next);
    }
    // 同步 ref 已包含增量；自动/手动保存到队首都会读取这一份最新文档。
    // 失败时保留会话供重试，不删除当前画布仍引用的素材。
    const persisted = await persistCurrentDraft();
    return persisted && guard.isCurrent() ? { ...result, draft: draftRef.current! } : null;
  }, [commitDraftState, draftRef, persistCurrentDraft]);
  return { capture, finish };
}
