/** 保存生命周期：450ms 静默保存、手动保存单飞、提交导出图回填；提交只保存草稿，不创建订单。 */
import {
  useState,
  useRef,
  useEffect,
  useCallback,
} from 'react';
import type {
  DiyDraft,
} from '../document/types';
import {
  saveDiyDraft,
} from '../draft';
import {
  cloneDraft,
  resetDraftFactoryComposite,
  createNowIsoString,
} from '../document/queries';
import {
  createDraftEditSignature,
} from './state';
import { createExportSignature } from '../export/snapshot';
import type {
  useEditorState,
} from './use-editor-state';

/** 截图不关心活动场景，持久化回填却必须保留它。
 * 不比较成图 URI/updatedAt，保存自身产生的派生字段不应造成版本循环。 */
function createSaveSignature(draft: DiyDraft) {
  return JSON.stringify({ input: createExportSignature(draft), activeScene: draft.activeScene });
}

export function useEditorSaveLifecycle(context: Pick<ReturnType<typeof useEditorState>,

  'draft'
  | 'hasHydratedRef'
  | 'setErrorMessage'
  | 'draftRef'
  | 'commitDraftState'
  | 'initialEditSignatureRef'>) {
  const {
    draft,
    hasHydratedRef,
    setErrorMessage,
    draftRef,
    commitDraftState,
    initialEditSignatureRef,
  } = context;

  const [isSaving, setIsSaving] = useState(false);

  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveNowPromiseRef = useRef<Promise<DiyDraft | null> | null>(null);
  const writeQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  /** 自动/手动/提交共用写入队列。入队不冻结旧草稿，执行时才读取同步 ref；
   * 存储层仍负责同草稿全局串行，此处负责本编辑会话的版本与回填时序。 */
  const enqueueWrite = useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    const task = writeQueueRef.current.catch(() => undefined).then(operation);
    writeQueueRef.current = task.catch(() => undefined);
    return task;
  }, []);

  /** 已开始的原生写入不可撤销。期间若有新编辑，先补写最新会话再返回失败，
   * 绝不把旧保存结果 commit 回编辑器；补写不改变离开确认基线。 */
  const persistSnapshot = useCallback(async (input: DiyDraft) => {
    const signature = createSaveSignature(input);
    const saved = await saveDiyDraft(input);
    let latest = draftRef.current;
    if (latest?.draftId !== input.draftId) return null;
    if (createSaveSignature(latest) === signature) return saved;
    while (mountedRef.current && latest?.draftId === input.draftId) {
      const repair = cloneDraft(latest);
      const repairSignature = createSaveSignature(repair);
      await saveDiyDraft(repair);
      latest = draftRef.current;
      if (!latest || createSaveSignature(latest) === repairSignature) break;
    }
    return null;
  }, [draftRef]);

  /** 防抖只安排检查点；到队首再读当前 ref，避免旧自动保存覆盖新印刷图。
   * 静默保存不回填、不重置手动保存基线；卸载只取消尚未开始的任务。 */
  useEffect(() => {
    if (!draft || !hasHydratedRef.current) return;
    const draftId = draft.draftId;
    autosaveTimerRef.current = setTimeout(() => {
      void enqueueWrite(async () => {
        const current = draftRef.current;
        if (!mountedRef.current || current?.draftId !== draftId) return;
        await persistSnapshot(cloneDraft(current));
      }).catch(() => {
        if (mountedRef.current) setErrorMessage('草稿自动保存失败，已保留在当前会话。');
      });
    }, 450);
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [draft, draftRef, enqueueWrite, hasHydratedRef, persistSnapshot, setErrorMessage]);

  /**
   * 主动立即保存草稿。
   * 只有用户手动点击保存时，才驱动 isSaving，用于保持保存按钮状态稳定。
   * 已有任务时共享该任务，后续调用的导出参数不会覆盖首个任务；失败后释放单飞锁。
   */
  const saveNow = useCallback(async (options?: {
    expectedExportSignature?: string;
    printExportVersion?: string;
    previewExportVersion?: string;
    /** 截图所属页面后台/卸载后，不再回填或触发后续导航。 */
    isExportCancelled?: () => boolean;
    printImg1RemoteUri?: string;
    printImg1Uri?: string;
    printImg2RemoteUri?: string;
    printImg2Uri?: string;
    renderedPreviewRemoteUri?: string;
    renderedPreviewUri?: string;
    previewBackgroundTextureUri?: string;
    previewForegroundTextureUri?: string;
    showSavingIndicator?: boolean;
  }) => {
    const currentDraft = draftRef.current;

    if (!currentDraft || !mountedRef.current || options?.isExportCancelled?.() ||
      (options?.expectedExportSignature && options.expectedExportSignature !== createExportSignature(currentDraft))) {
      return null;
    }

    if (saveNowPromiseRef.current) {
      const shared = await saveNowPromiseRef.current;
      // 不同版本调用不得误认首任务的导出图为自己的保存结果。
      return mountedRef.current && !options?.isExportCancelled?.() && shared && (!options?.expectedExportSignature ||
        options.expectedExportSignature === createExportSignature(shared)) ? shared : null;
    }

    const shouldShowSavingIndicator = options?.showSavingIndicator !== false;
    const expectedSignature = options?.expectedExportSignature ?? createExportSignature(currentDraft);
    const savePromise = enqueueWrite(async () => {
      try {
        if (shouldShowSavingIndicator && mountedRef.current) {
          setIsSaving(true);
        }
        const latest = draftRef.current;
        if (!mountedRef.current || options?.isExportCancelled?.() || !latest || createExportSignature(latest) !== expectedSignature) return null;
        const nextDraft = cloneDraft(latest);
        const printFilesChanged = (options?.printImg1Uri !== undefined && options.printImg1Uri !== nextDraft.exports.printImg1Uri) ||
          (options?.printImg2Uri !== undefined && options.printImg2Uri !== nextDraft.exports.printImg2Uri);
        if (printFilesChanged) nextDraft.exports.printExportVersion = options?.printExportVersion;
        if (options?.previewBackgroundTextureUri !== undefined) {
          nextDraft.exports.previewBackgroundTextureUri = options.previewBackgroundTextureUri;
        }
        if (options?.previewForegroundTextureUri !== undefined) {
          nextDraft.exports.previewForegroundTextureUri = options.previewForegroundTextureUri;
        }

        if (options?.printExportVersion !== undefined) nextDraft.exports.printExportVersion = options.printExportVersion;
        if (options?.previewExportVersion !== undefined) nextDraft.exports.previewExportVersion = options.previewExportVersion;

        // 截图返回值仍是轻量输出 DTO；只在这里写入唯一文档的 exports，
        // 不将输出字段展开到草稿顶层，也不额外维护一份导出状态。
        if (options?.renderedPreviewUri !== undefined) {
          const changed = nextDraft.exports.renderedPreviewUri !== options.renderedPreviewUri;
          nextDraft.exports.renderedPreviewUri = options.renderedPreviewUri;
          if (changed && nextDraft.exports.uploadedImages) delete nextDraft.exports.uploadedImages.preview;
          // 本地重新导出的合成图代表最新设计，旧远端缩略图必须失效。
          // 否则订单确认会优先展示旧图，出现设计已变但商品仍是裸机的情况。
          if (changed && options?.renderedPreviewRemoteUri === undefined) {
            nextDraft.exports.renderedPreviewRemoteUri = undefined;
          }
        }
        if (options?.renderedPreviewRemoteUri !== undefined) {
          nextDraft.exports.renderedPreviewRemoteUri = options.renderedPreviewRemoteUri;
        }
        if (options?.printImg1Uri !== undefined) {
          const changed = nextDraft.exports.printImg1Uri !== options.printImg1Uri;
          nextDraft.exports.printImg1Uri = options.printImg1Uri;
          if (changed && nextDraft.exports.uploadedImages) delete nextDraft.exports.uploadedImages.print1;
          if (changed && options?.printImg1RemoteUri === undefined) {
            nextDraft.exports.printImg1RemoteUri = undefined;
          }
        }
        if (options?.printImg1RemoteUri !== undefined) {
          nextDraft.exports.printImg1RemoteUri = options.printImg1RemoteUri;
        }
        if (options?.printImg2Uri !== undefined) {
          const changed = nextDraft.exports.printImg2Uri !== options.printImg2Uri;
          nextDraft.exports.printImg2Uri = options.printImg2Uri;
          if (changed && nextDraft.exports.uploadedImages) delete nextDraft.exports.uploadedImages.print2;
          if (changed && options?.printImg2RemoteUri === undefined) {
            nextDraft.exports.printImg2RemoteUri = undefined;
          }
        }
        if (options?.printImg2RemoteUri !== undefined) {
          nextDraft.exports.printImg2RemoteUri = options.printImg2RemoteUri;
        }
        // 印刷图已更新，旧的工厂合成图（定位图叠加）随之失效。
        // 必须重置状态(含输入指纹)，否则订单确认页会复用上次合成的旧成图。
        if (printFilesChanged) {
          resetDraftFactoryComposite(nextDraft);
        }
        nextDraft.updatedAt = createNowIsoString();

        const savedDraft = await persistSnapshot(nextDraft);
        if (!savedDraft || !mountedRef.current || options?.isExportCancelled?.()) return null;
        commitDraftState(savedDraft);
        initialEditSignatureRef.current = {
          draftId: savedDraft.draftId,
          signature: createDraftEditSignature(savedDraft),
        };
        return savedDraft;
      } catch {
        if (mountedRef.current) setErrorMessage('草稿保存失败，请稍后重试。');
        return null;
      } finally {
        saveNowPromiseRef.current = null;
        if (shouldShowSavingIndicator && mountedRef.current) {
          setIsSaving(false);
        }
      }
    });

    saveNowPromiseRef.current = savePromise;
    return savePromise;
  }, [commitDraftState, draftRef, enqueueWrite, initialEditSignatureRef, persistSnapshot, setErrorMessage]);

  /** 提交只保存草稿，与手动/自动保存共享队列和版本门禁，不创建订单。 */
  const submitDraft = useCallback(
    (options?: Parameters<typeof saveNow>[0]) => saveNow({ ...options, showSavingIndicator: false }),
    [saveNow],
  );

  /**
   * 更新导出的合成图 URI。
   */
  const updateRenderedPreviewUri = useCallback(
    async (uri: string, remoteUri?: string) => {
      if (!draftRef.current) {
        return null;
      }

      return enqueueWrite(async () => {
        const current = draftRef.current;
        if (!mountedRef.current || !current) return null;
        const nextDraft = cloneDraft(current);
        nextDraft.exports.renderedPreviewUri = uri;
        nextDraft.exports.renderedPreviewRemoteUri = remoteUri;
        nextDraft.updatedAt = createNowIsoString();
        const saved = await persistSnapshot(nextDraft);
        if (!saved || !mountedRef.current) return null;
        commitDraftState(saved);
        // 此兼容命令不重置离开确认基线，与显式保存/提交区分。
        return saved;
      });
    },
    [commitDraftState, draftRef, enqueueWrite, persistSnapshot]
  );

  /** 素材异步流程的检查点；共用保存队列，但不改变用户手动保存的离开确认基线。 */
  const persistCurrentDraft = useCallback(() => enqueueWrite(async () => {
    const current = draftRef.current;
    if (!current || !mountedRef.current) return null;
    await persistSnapshot(cloneDraft(current));
    return mountedRef.current && draftRef.current?.draftId === current.draftId ? draftRef.current : null;
  }), [draftRef, enqueueWrite, persistSnapshot]);

  return {
    isSaving,
    saveNow,
    submitDraft,
    updateRenderedPreviewUri,
    persistCurrentDraft,
  };
}
