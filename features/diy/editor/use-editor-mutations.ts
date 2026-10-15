/** 编辑写回入口：克隆草稿、应用修改、更新摘要与成图失效；场景无变化时不保存历史。 */
import {
  useCallback,
  useMemo,
} from 'react';
import type {
  DiyDraft,
  DiySceneKey,
} from '../document/types';
import {
  cloneDraft,
  canAddDiyElement,
  clamp,
} from '../document/queries';
import { applyDiyCommand, setActiveScene, setSceneOpacity, type DiyDraftCommand } from '../document/commands';
import {
  DIY_MAX_TOTAL_ELEMENTS,
  DIY_ELEMENT_LIMIT_MESSAGE,
} from '../document/constants';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorHistory,
} from './use-editor-history';

export function useEditorMutations(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorHistory>,

  'draftRef'
  | 'pushHistorySnapshot'
  | 'setDraft'
  | 'draft'
  | 'setErrorMessage'
  | 'selectElement'>) {
  const { draftRef, pushHistorySnapshot, setDraft, draft, setErrorMessage, selectElement } = context;

  /**
   * 应用领域命令；命令返回 null 时保持草稿、历史和成图状态不变。
   */
  const applyDraftCommand = useCallback(
    (command: DiyDraftCommand, options?: { withHistory?: boolean }) => {
      const current = draftRef.current;
      if (!current) return false;

      const nextDraft = applyDiyCommand(current, command);
      if (!nextDraft || nextDraft === current) return false;

      // 普通确认操作保留一条撤销快照；透明度滑块等高频预览可显式关闭历史。
      if (options?.withHistory !== false) {
        pushHistorySnapshot(cloneDraft(current));
      }

      // 先同步 ref 再触发 React 更新，保证紧接着的保存/导航读取到同一份草稿。
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      return true;
    },
    [draftRef, pushHistorySnapshot, setDraft]
  );

  const isAtElementLimit = useMemo(
    () => Boolean(draft && !canAddDiyElement(draft, DIY_MAX_TOTAL_ELEMENTS)),
    [draft]
  );

  /** 所有新增/复制操作共用双场景 20 层预算；超限仅提示，不修改草稿。 */
  const rejectElementAddition = useCallback((currentDraft: DiyDraft | null) => {
    if (!currentDraft || canAddDiyElement(currentDraft, DIY_MAX_TOTAL_ELEMENTS)) {
      return false;
    }

    setErrorMessage(DIY_ELEMENT_LIMIT_MESSAGE);
    return true;
  }, [setErrorMessage]);

  /**
   * 更新场景透明度。
   */
  const updateSceneOpacity = useCallback(
    (sceneKey: DiySceneKey, opacity: number) => {
      applyDraftCommand(setSceneOpacity(sceneKey, opacity), { withHistory: false });
    },
    [applyDraftCommand]
  );

  /** 切换当前编辑场景；场景变化统一经过领域命令并清除旧场景选中态。 */
  const selectScene = useCallback(
    (sceneKey: DiySceneKey) => {
      if (applyDraftCommand(setActiveScene(sceneKey), { withHistory: false })) {
        // 场景切换后旧元素不可继续作为当前操作目标。
        selectElement(undefined);
        return true;
      }
      return false;
    },
    [applyDraftCommand, selectElement]
  );

  return {
    rejectElementAddition,
    applyDraftCommand,
    isAtElementLimit,
    updateSceneOpacity,
    selectScene,
  };
}
