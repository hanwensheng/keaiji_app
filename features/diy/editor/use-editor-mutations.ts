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
import {
  applyEditorCommand,
} from './commands';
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
  | 'setErrorMessage'>) {
  const { draftRef, pushHistorySnapshot, setDraft, draft, setErrorMessage } = context;

  /**
   * 应用草稿修改。
   */
  const applyDraftMutation = useCallback(
    (mutator: (draftValue: DiyDraft) => void, options?: { withHistory?: boolean }) => {
      const current = draftRef.current;

      if (!current) {
        return;
      }

      const previousDraft = cloneDraft(current);
      const nextDraft = applyEditorCommand(current, mutator);

      if (options?.withHistory !== false) {
        pushHistorySnapshot(previousDraft);
      }

      draftRef.current = nextDraft;
      setDraft(nextDraft);
    },
    [pushHistorySnapshot, draftRef, setDraft]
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
   * 更新指定场景数据。
   */
  const updateScene = useCallback(
    (
      sceneKey: DiySceneKey,
      updater: (sceneElementsDraft: DiyDraft['scenes'][DiySceneKey]) => DiyDraft['scenes'][DiySceneKey],
      options?: { withHistory?: boolean }
    ) => {
      const currentDraft = draftRef.current;

      if (!currentDraft) {
        return;
      }

      const currentScene = currentDraft.scenes[sceneKey];
      const nextScene = updater(currentScene);

      // 已到顶/底时是合法空操作；不克隆、不失效成图、不记历史，也不触发自动保存。
      if (nextScene === currentScene) {
        return;
      }

      applyDraftMutation(
        (draftValue) => {
          // 在克隆的场景上再次执行 updater，保持新旧草稿及历史快照相互独立。
          draftValue.scenes[sceneKey] = updater(draftValue.scenes[sceneKey]);
        },
        options
      );
    },
    [applyDraftMutation, draftRef]
  );

  /**
   * 更新场景透明度。
   */
  const updateSceneOpacity = useCallback(
    (sceneKey: DiySceneKey, opacity: number) => {
      updateScene(
        sceneKey,
        (sceneValue) => ({
          ...sceneValue,
          backgroundOpacity: clamp(opacity, 0.1, 1),
        }),
        { withHistory: false }
      );
    },
    [updateScene]
  );

  return {
    rejectElementAddition,
    applyDraftMutation,
    updateScene,
    isAtElementLimit,
    updateSceneOpacity,
  };
}
