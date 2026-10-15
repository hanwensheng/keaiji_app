/** 兼容历史栈：集中快照、撤销与重做；保留当前 API，废弃能力的物理删除另行交付。 */
import {
  useState,
  useCallback,
} from 'react';
import type {
  DiyDraft,
} from '../document/types';
import {
  cloneDraft,
} from '../document/queries';
import type {
  useEditorState,
} from './use-editor-state';

export function useEditorHistory(context: Pick<ReturnType<typeof useEditorState>,

  'draftRef'
  | 'setDraft'>) {
  const { draftRef, setDraft } = context;

  const [historyPast, setHistoryPast] = useState<DiyDraft[]>([]);

  const [historyFuture, setHistoryFuture] = useState<DiyDraft[]>([]);

  /** 草稿切换、清空或重载时一次性清理历史，避免业务模块直接持有两个 setter。 */
  const clearHistory = useCallback(() => {
    setHistoryPast([]);
    setHistoryFuture([]);
  }, []);

  const clearFuture = useCallback(() => setHistoryFuture([]), []);

  /**
   * 推送一份历史快照，最多保留 30 份；新编辑同时清空重做分支。
   */
  const pushHistorySnapshot = useCallback((snapshot: DiyDraft) => {
    setHistoryPast((current) => [...current.slice(-29), cloneDraft(snapshot)]);
    setHistoryFuture([]);
  }, []);

  /**
   * 撤销最近一次编辑。
   */
  const undo = useCallback(() => {
    setHistoryPast((currentPast) => {
      const previous = currentPast[currentPast.length - 1];

      if (!previous) {
        return currentPast;
      }

      const currentDraft = draftRef.current;
      if (currentDraft) {
        setHistoryFuture((currentFuture) => [cloneDraft(currentDraft), ...currentFuture].slice(0, 30));
      }

      const nextDraft = cloneDraft(previous);
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      return currentPast.slice(0, -1);
    });
  }, [draftRef, setDraft]);

  /**
   * 重做最近一次撤销。
   */
  const redo = useCallback(() => {
    setHistoryFuture((currentFuture) => {
      const next = currentFuture[0];

      if (!next) {
        return currentFuture;
      }

      const currentDraft = draftRef.current;
      if (currentDraft) {
        setHistoryPast((currentPast) => [...currentPast.slice(-29), cloneDraft(currentDraft)]);
      }

      const nextDraft = cloneDraft(next);
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      return currentFuture.slice(1);
    });
  }, [draftRef, setDraft]);

  return {
    clearHistory,
    clearFuture,
    pushHistorySnapshot,
    historyPast,
    historyFuture,
    undo,
    redo,
  };
}
