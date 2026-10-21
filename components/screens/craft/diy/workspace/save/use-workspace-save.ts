import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, InteractionManager } from 'react-native';
import { releaseDiyTemporaryExportFiles } from '@/features/diy/export/temporary-files';
import { debugLog } from '@/api';
import type { DiyDraft } from '@/features/diy/document/types';
import type { useDiyEditor } from '@/features/diy/editor/use-diy-editor';
import {
  SAVE_EXPORT_MAX_ATTEMPTS,
  waitBeforeExportRetry,
  type useDiyExport,
} from '../export/use-diy-export';

/** 保留原手动保存至少 1 秒的反馈时长；锁在等待结束后才释放。 */
const MANUAL_SAVE_MIN_LOADING_MS = 1000;

/** 保存只要求展示图，高清印刷图由提交制作生成。 */
function hasCompleteDraftExport(draft: DiyDraft, isDualMode: boolean) {
  return Boolean(
    draft.exports.renderedPreviewUri &&
    draft.exports.previewForegroundTextureUri &&
    (!isDualMode || draft.exports.previewBackgroundTextureUri),
  );
}

type WorkspaceSaveOptions = {
  /** 页面注入唯一导出 Hook 的串行截图入口，不创建第二份队列。 */
  captureDraftPreviewImages: ReturnType<typeof useDiyExport>['captureDraftPreviewImages'];
  /** 调用新领域保存生命周期命令；本 Hook 不直接访问仓储或建立草稿副本。 */
  saveNow: ReturnType<typeof useDiyEditor>['saveNow'];
  isDualMode: boolean;
  /** 由页面生产选图/跨事务状态；不复制领域草稿或创建全局互斥锁。 */
  checkpoint?: {
    hasEditableContent: boolean;
    nativePickerActiveRef: { current: boolean };
    previewOpeningRef: { current: boolean };
    submitting: boolean;
    leaving: boolean;
  };
};

/** 工作区保存事务：截图有限重试 → 领域持久化 → 成图完整性检查。
 * 手动锁仅作用于 showLoading !== false 的调用；精调/离开/后台保存仍不持有该锁。
 * 各流程不是全局互斥；生命周期检查点只在恢复 active 且空闲时启动保存。 */
export function useWorkspaceSave({ captureDraftPreviewImages, saveNow, isDualMode, checkpoint }: WorkspaceSaveOptions) {
  const manualSaveInFlightRef = useRef(false);
  const backgroundCheckpointPendingRef = useRef(false);
  const [manualSaveLoading, setManualSaveLoading] = useState(false);
  const activeRef = useRef(true);
  const generationRef = useRef(0);
  useEffect(() => {
    activeRef.current = true;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') generationRef.current += 1;
    });
    return () => {
      activeRef.current = false;
      generationRef.current += 1;
      subscription.remove();
    };
  }, []);

  /** 失败返回 null，重复手动调用返回 undefined；调用者沿用原来的返回值门禁。 */
  const handleSave = useCallback(
    async (options?: { showLoading?: boolean }) => {
      const generation = generationRef.current;
      const isCancelled = () => !activeRef.current || generation !== generationRef.current;
      if (isCancelled()) return null;
      const showLoading = options?.showLoading !== false;

      if (showLoading && manualSaveInFlightRef.current) {
        return;
      }

      const startedAt = Date.now();
      if (showLoading) {
        manualSaveInFlightRef.current = true;
        setManualSaveLoading(true);
      }

      let exportImages: Awaited<ReturnType<typeof captureDraftPreviewImages>> | undefined;
      try {

        // 使用原平台重试次数与等待策略，失败不拿历史截图兜底。
        for (
          let attempt = 1;
          attempt <= SAVE_EXPORT_MAX_ATTEMPTS;
          attempt += 1
        ) {
          try {
            if (isCancelled()) return null;
            exportImages = await captureDraftPreviewImages({
              isCancelled,
            });
            break;
          } catch (error) {
            if (attempt === SAVE_EXPORT_MAX_ATTEMPTS) {
              throw error;
            }

            debugLog(
              "diy-editor",
              "保存截图暂时失败，准备重试",
              {
                attempt,
                message: error instanceof Error ? error.message : String(error),
              },
              "warn",
            );
            await waitBeforeExportRetry(attempt);
          }
        }

        if (!exportImages) {
          throw new Error("saved export is unavailable");
        }

        if (isCancelled()) return null;
        const persistStartedAt = Date.now();
        const savedDraft = await saveNow({
          ...exportImages,
        });
        debugLog('diy-editor', '普通保存持久化完成', { durationMs: Date.now() - persistStartedAt });

        if (isCancelled()) return null;
        if (!savedDraft || !hasCompleteDraftExport(savedDraft, isDualMode)) {
          throw new Error("saved draft export is incomplete");
        }

        return savedDraft;
      } catch {
        // 保存失败已由编辑器状态承接，避免频繁点击时弹出原生提示。
        return null;
      } finally {
        if (exportImages) releaseDiyTemporaryExportFiles([exportImages.renderedPreviewUri,
          exportImages.previewBackgroundTextureUri, exportImages.previewForegroundTextureUri]);
        debugLog('diy-editor', '普通保存结束', { durationMs: Date.now() - startedAt, cancelled: isCancelled() });
        if (showLoading) {
          const remainingLoadingMs =
            MANUAL_SAVE_MIN_LOADING_MS - (Date.now() - startedAt);

          if (remainingLoadingMs > 0) {
            await new Promise<void>((resolve) =>
              setTimeout(resolve, remainingLoadingMs),
            );
          }

          manualSaveInFlightRef.current = false;
          if (activeRef.current) setManualSaveLoading(false);
        }
      }
    },
    [captureDraftPreviewImages, isDualMode, saveNow],
  );

  const hasEditableContent = checkpoint?.hasEditableContent;
  const nativePickerActiveRef = checkpoint?.nativePickerActiveRef;
  const previewOpeningRef = checkpoint?.previewOpeningRef;
  const submitting = checkpoint?.submitting;
  const leaving = checkpoint?.leaving;

  /** 后台只标记，恢复后等原生交互结束再截图。
   * 忙状态变化/卸载会取消待执行任务；执行前再次检查原生选图和预览 ref。
   * 未执行的检查点留待下一次恢复或忙状态解除，不丢弃，也不在后台截图。 */
  useEffect(() => {
    if (!nativePickerActiveRef || !previewOpeningRef) return;
    let disposed = false;
    // cancel 不能保证原生队列已取出的回调不执行；代次检查屏蔽被取消的旧任务。
    let generation = 0;
    let task: ReturnType<typeof InteractionManager.runAfterInteractions> | undefined;
    const canCheckpoint = () => hasEditableContent &&
      !nativePickerActiveRef.current && !submitting && !leaving && !previewOpeningRef.current;
    const scheduleCheckpoint = () => {
      if (!backgroundCheckpointPendingRef.current || task || !canCheckpoint()) return;
      const scheduledGeneration = ++generation;
      task = InteractionManager.runAfterInteractions(() => {
        if (disposed || scheduledGeneration !== generation) return;
        task = undefined;
        if (disposed || AppState.currentState !== 'active' || !canCheckpoint()) return;
        backgroundCheckpointPendingRef.current = false;
        void handleSave({ showLoading: false });
      });
    };
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        generation += 1;
        task?.cancel();
        task = undefined;
        if (canCheckpoint()) backgroundCheckpointPendingRef.current = true;
        return;
      }
      scheduleCheckpoint();
    });
    // 若排队期间进入忙状态，下一次 effect 在空闲且前台时接续该检查点。
    if (AppState.currentState === 'active') scheduleCheckpoint();
    return () => {
      disposed = true;
      generation += 1;
      subscription.remove();
      task?.cancel();
    };
  }, [handleSave, hasEditableContent, leaving, nativePickerActiveRef, previewOpeningRef, submitting]);

  return { handleSave, manualSaveLoading };
}
