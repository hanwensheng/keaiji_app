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
import type {
  useEditorState,
} from './use-editor-state';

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

  /** 静默保存采用 450ms 防抖；草稿变化或卸载清除未开始的计时器。 */
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** 手动保存单飞；重复调用共享已开始任务，不增加第二次落盘。 */
  const saveNowPromiseRef = useRef<Promise<DiyDraft | null> | null>(null);

  /**
   * 自动保存当前草稿。
   * 这里采用静默保存，不驱动页面上的“保存”按钮 loading，避免编辑过程中按钮频繁闪动。
   * cleanup 只取消未开始的计时器；已经开始的写盘不可撤销，也不重置离开确认基线。
   */
  useEffect(() => {
    if (!draft || !hasHydratedRef.current) {
      return;
    }

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }

    autosaveTimerRef.current = setTimeout(() => {
      void (async () => {
        try {
          await saveDiyDraft(draft);
        } catch {
          setErrorMessage('草稿自动保存失败，已保留在当前会话。');
        }
      })();
    }, 450);

    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [draft, hasHydratedRef, setErrorMessage]);

  /**
   * 主动立即保存草稿。
   * 只有用户手动点击保存时，才驱动 isSaving，用于保持保存按钮状态稳定。
   * 已有任务时共享该任务，后续调用的导出参数不会覆盖首个任务；失败后释放单飞锁。
   */
  const saveNow = useCallback(async (options?: {
    printImg1RemoteUri?: string;
    printImg1Uri?: string;
    printImg2RemoteUri?: string;
    printImg2Uri?: string;
    renderedPreviewRemoteUri?: string;
    renderedPreviewUri?: string;
    showSavingIndicator?: boolean;
  }) => {
    const currentDraft = draftRef.current;

    if (!currentDraft) {
      return null;
    }

    if (saveNowPromiseRef.current) {
      return saveNowPromiseRef.current;
    }

    const shouldShowSavingIndicator = options?.showSavingIndicator !== false;
    const savePromise = (async () => {
      try {
        if (shouldShowSavingIndicator) {
          setIsSaving(true);
        }
        const nextDraft = cloneDraft(currentDraft);

        if (options?.renderedPreviewUri !== undefined) {
          nextDraft.renderedPreviewUri = options.renderedPreviewUri;
          // 本地重新导出的合成图代表最新设计，旧远端缩略图必须失效。
          // 否则订单确认会优先展示旧图，出现设计已变但商品仍是裸机的情况。
          if (options?.renderedPreviewRemoteUri === undefined) {
            nextDraft.renderedPreviewRemoteUri = undefined;
          }
        }
        if (options?.renderedPreviewRemoteUri !== undefined) {
          nextDraft.renderedPreviewRemoteUri = options.renderedPreviewRemoteUri;
        }
        if (options?.printImg1Uri !== undefined) {
          nextDraft.printImg1Uri = options.printImg1Uri;
          if (options?.printImg1RemoteUri === undefined) {
            nextDraft.printImg1RemoteUri = undefined;
          }
        }
        if (options?.printImg1RemoteUri !== undefined) {
          nextDraft.printImg1RemoteUri = options.printImg1RemoteUri;
        }
        if (options?.printImg2Uri !== undefined) {
          nextDraft.printImg2Uri = options.printImg2Uri;
          if (options?.printImg2RemoteUri === undefined) {
            nextDraft.printImg2RemoteUri = undefined;
          }
        }
        if (options?.printImg2RemoteUri !== undefined) {
          nextDraft.printImg2RemoteUri = options.printImg2RemoteUri;
        }
        // 印刷图已更新，旧的工厂合成图（定位图叠加）随之失效。
        // 必须重置状态(含输入指纹)，否则订单确认页会复用上次合成的旧成图。
        if (options?.printImg1Uri !== undefined || options?.printImg2Uri !== undefined) {
          resetDraftFactoryComposite(nextDraft);
        }
        nextDraft.updatedAt = createNowIsoString();

        const savedDraft = await saveDiyDraft(nextDraft);
        commitDraftState(savedDraft);
        initialEditSignatureRef.current = {
          draftId: savedDraft.draftId,
          signature: createDraftEditSignature(savedDraft),
        };
        return savedDraft;
      } catch {
        setErrorMessage('草稿保存失败，请稍后重试。');
        return null;
      } finally {
        saveNowPromiseRef.current = null;
        if (shouldShowSavingIndicator) {
          setIsSaving(false);
        }
      }
    })();

    saveNowPromiseRef.current = savePromise;
    return savePromise;
  }, [commitDraftState, draftRef, initialEditSignatureRef, setErrorMessage]);

  /**
   * 保存当前设计导出图，提交订单后再由订单状态决定是否进入“我的设计”。
   */
  const submitDraft = useCallback(
    async (options?: {
      printImg1RemoteUri?: string;
      printImg1Uri?: string;
      printImg2RemoteUri?: string;
      printImg2Uri?: string;
      renderedPreviewRemoteUri?: string;
      renderedPreviewUri?: string;
    }) => {
      if (!draftRef.current) {
        return null;
      }

      const nextDraft = cloneDraft(draftRef.current);
      if (options?.renderedPreviewUri !== undefined) {
        nextDraft.renderedPreviewUri = options.renderedPreviewUri;
        if (options?.renderedPreviewRemoteUri === undefined) {
          nextDraft.renderedPreviewRemoteUri = undefined;
        }
      }
      if (options?.renderedPreviewRemoteUri !== undefined) {
        nextDraft.renderedPreviewRemoteUri = options.renderedPreviewRemoteUri;
      }
      if (options?.printImg1Uri !== undefined) {
        nextDraft.printImg1Uri = options.printImg1Uri;
        if (options?.printImg1RemoteUri === undefined) {
          nextDraft.printImg1RemoteUri = undefined;
        }
      }
      if (options?.printImg1RemoteUri !== undefined) {
        nextDraft.printImg1RemoteUri = options.printImg1RemoteUri;
      }
      if (options?.printImg2Uri !== undefined) {
        nextDraft.printImg2Uri = options.printImg2Uri;
        if (options?.printImg2RemoteUri === undefined) {
          nextDraft.printImg2RemoteUri = undefined;
        }
      }
      if (options?.printImg2RemoteUri !== undefined) {
        nextDraft.printImg2RemoteUri = options.printImg2RemoteUri;
      }
      // 印刷图已更新，旧的工厂合成图（定位图叠加）随之失效。
      // 必须重置状态(含输入指纹)，否则订单确认页会复用上次合成的旧成图。
      if (options?.printImg1Uri !== undefined || options?.printImg2Uri !== undefined) {
        resetDraftFactoryComposite(nextDraft);
      }
      nextDraft.updatedAt = createNowIsoString();

      const savedDraft = await saveDiyDraft(nextDraft);
      commitDraftState(savedDraft);
      initialEditSignatureRef.current = {
        draftId: savedDraft.draftId,
        signature: createDraftEditSignature(savedDraft),
      };
      return savedDraft;
    },
    [commitDraftState, draftRef, initialEditSignatureRef]
  );

  /**
   * 更新导出的合成图 URI。
   */
  const updateRenderedPreviewUri = useCallback(
    async (uri: string, remoteUri?: string) => {
      if (!draftRef.current) {
        return null;
      }

      const nextDraft = cloneDraft(draftRef.current);
      nextDraft.renderedPreviewUri = uri;
      nextDraft.renderedPreviewRemoteUri = remoteUri;
      nextDraft.updatedAt = createNowIsoString();

      const savedDraft = await saveDiyDraft(nextDraft);
      commitDraftState(savedDraft);
      return savedDraft;
    },
    [commitDraftState, draftRef]
  );

  return {
    isSaving,
    saveNow,
    submitDraft,
    updateRenderedPreviewUri,
  };
}
