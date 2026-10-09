import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';

import { classifyDiyImageAsset } from './image-format';
import {
  DIY_ANIMATED_IMAGE_UNSUPPORTED_MESSAGE,
  DIY_CANVAS_HEIGHT,
  DIY_CANVAS_WIDTH,
  DIY_IMAGE_OVERFLOW_RATIO,
  DIY_MAX_IMAGE_ELEMENT_SCALE,
  DIY_MAX_ELEMENT_SCALE,
  DIY_MAX_TOTAL_ELEMENTS,
  DIY_ELEMENT_LIMIT_MESSAGE,
  DIY_MAX_TEXT_FONT_SIZE,
  DIY_MIN_ELEMENT_SIZE,
  DIY_MIN_VISIBLE_EDGE,
  DIY_MIN_TEXT_FONT_SIZE,
} from './constants';
import {
  clearDraftDesign,
  clearPendingCutoutAsset,
  loadDiyDraft,
  removeDraftAsset,
  resolveDiyDraftSession,
  addImageAssetToDraft,
  addCutoutAssetToDraft,
  replaceImageWithCutoutResult,
  requestSelectedImageCutout,
  saveDiyDraft,
  storePendingCutoutAsset,
  syncRemoteCutoutLibrary,
  updateDraftProductSelection,
} from './repository';
import type { PreparedSelectedImageCutout } from './repository';
import type {
  DiyDraft,
  DiyEditorUiState,
  DiyElement,
  DiyImageElement,
  DiySceneKey,
  DiyStickerPreset,
  DiyTextElement,
  DiyToolKey,
} from './types';
import { readFileHeaderBytes } from '@/utils/file-system';
import {
  buildDraftSummary,
  calculateAssetFitSize,
  canAddDiyElement,
  clamp,
  cloneDraft,
  createDiyId,
  createImageLikeElement,
  createNowIsoString,
  createStickerElement,
  createTextElement,
  getCenteredTransform,
  getSortedElements,
  getDiyElementCount,
  moveSceneElementLayer,
  moveSceneElementToEdge,
  removeSceneElement,
  replaceSceneElement,
  resetDraftFactoryComposite,
} from './utils';

/**
 * Hook 入参。
 */
type UseDiyEditorParams = {
  /** 草稿 ID。 */
  draftId?: string;
  /** 手机型号。 */
  modelName?: string;
  /** 手机品牌。 */
  brandName?: string;
};

/**
 * 变换更新参数。
 */
type TransformPatch = Partial<DiyElement['transform']>;

function normalizeRotation(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  const normalizedValue = ((value % 360) + 360) % 360;
  return normalizedValue <= 0.75 || normalizedValue >= 359.25 ? 0 : normalizedValue;
}

type TextStylePatch = Partial<
  Pick<DiyTextElement, 'color' | 'fontPresetKey' | 'fontFamily' | 'fontWeight' | 'fontSize'>
>;

type ImageOutlinePatch = Required<Pick<DiyImageElement, 'outlineColor' | 'outlineWidth'>> &
  Pick<DiyImageElement, 'outlineColorSource' | 'outlineCustomColor'>;

/**
 * 拖拽开始时的快照数据。
 */
type GestureSnapshot = {
  /** 操作前的草稿快照。 */
  draft: DiyDraft;
};

type ActiveTransformOverride = {
  elementId: string;
  transform: DiyElement['transform'];
};

function findDiyElementLocation(draft: DiyDraft | null, elementId?: string) {
  if (!draft || !elementId) {
    return undefined;
  }

  const sceneKeys: DiySceneKey[] = ['background', 'foreground'];
  for (const sceneKey of sceneKeys) {
    const element = draft.scenes[sceneKey].elements.find((item) => item.id === elementId);
    if (element) {
      return { sceneKey, element };
    }
  }

  return undefined;
}

function createDraftEditSignature(draft: DiyDraft) {
  return JSON.stringify({
    activeScene: draft.activeScene,
    background: draft.scenes.background.elements,
    foreground: draft.scenes.foreground.elements,
    pendingCutoutAssetId: draft.pendingCutoutAssetId,
    pendingCutoutSceneKey: draft.pendingCutoutSceneKey,
  });
}

function createDraftQuickSignature(draft: DiyDraft) {
  return [
    draft.updatedAt,
    draft.activeScene,
    draft.assets.length,
    draft.pendingCutoutAssetId ?? '',
    draft.pendingCutoutSceneKey ?? '',
    draft.scenes.background.elements.length,
    draft.scenes.foreground.elements.length,
  ].join('|');
}

function clearDraftRenderedImagesSnapshot(draft: DiyDraft) {
  draft.renderedPreviewUri = undefined;
  draft.renderedPreviewRemoteUri = undefined;
  draft.printImg1Uri = undefined;
  draft.printImg1RemoteUri = undefined;
  draft.printImg2Uri = undefined;
  draft.printImg2RemoteUri = undefined;
  // 编辑内容改动后旧印刷图即失效,基于它的工厂合成图也必须一并失效,
  // 否则返回草稿/直接下单时会复用上次合成的旧成图。
  resetDraftFactoryComposite(draft);
}

/**
 * DIY 编辑器核心状态与行为 Hook。
 * 负责草稿加载、自动保存、元素编辑、历史记录、图片导入和提交回填。
 */
export function useDiyEditor({ draftId, modelName, brandName }: UseDiyEditorParams) {
  const router = useRouter();
  const [draft, setDraft] = useState<DiyDraft | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uiState, setUiState] = useState<DiyEditorUiState>({
    activeTool: null,
    previewVisible: false,
    selectedElementId: undefined,
  });
  const [textDraft, setTextDraft] = useState('');
  const [historyPast, setHistoryPast] = useState<DiyDraft[]>([]);
  const [historyFuture, setHistoryFuture] = useState<DiyDraft[]>([]);
  const [activeTransformOverride, setActiveTransformOverride] = useState<ActiveTransformOverride | undefined>();
  const [isCuttingOut, setIsCuttingOut] = useState(false);
  const draftRef = useRef<DiyDraft | null>(null);
  const lastKnownElementIdsRef = useRef<Set<string>>(new Set());
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gestureSnapshotRef = useRef<GestureSnapshot | null>(null);
  const activeTransformOverrideRef = useRef<ActiveTransformOverride | undefined>(undefined);
  const selectedElementIdRef = useRef<string | undefined>(undefined);
  const hasHydratedRef = useRef(false);
  const initialEditSignatureRef = useRef<{ draftId: string; signature: string } | null>(null);
  const saveNowPromiseRef = useRef<Promise<DiyDraft | null> | null>(null);
  const addingStickerRef = useRef(false);
  const cuttingOutRef = useRef(false);
  const remoteCutoutSyncDraftIdRef = useRef<string | null>(null);

  /**
   * 同步更新 state 与 ref，避免异步保存时读取到旧草稿快照。
   */
  const commitDraftState = useCallback((nextDraft: DiyDraft | null) => {
    draftRef.current = nextDraft;
    activeTransformOverrideRef.current = undefined;
    setActiveTransformOverride(undefined);
    setDraft(nextDraft);
  }, []);

  /**
   * 保持 ref 与最新草稿同步，便于在 undo/redo 中读取最新值。
   */
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    selectedElementIdRef.current = uiState.selectedElementId;
  }, [uiState.selectedElementId]);

  useEffect(() => {
    const currentElementIds = new Set(
      [
        ...(draft?.scenes.background.elements ?? []),
        ...(draft?.scenes.foreground.elements ?? []),
      ].map((element) => element.id)
    );

    if (lastKnownElementIdsRef.current.size > 0 && !uiState.selectedElementId) {
      const insertedElementId = [...currentElementIds].find(
        (elementId) => !lastKnownElementIdsRef.current.has(elementId)
      );

      if (insertedElementId) {
        selectedElementIdRef.current = insertedElementId;
        setUiState((current) => ({
          ...current,
          activeTool: null,
          selectedElementId: insertedElementId,
        }));
      }
    }

    lastKnownElementIdsRef.current = currentElementIds;
  }, [draft?.scenes.background.elements, draft?.scenes.foreground.elements, uiState.selectedElementId]);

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
        setHistoryPast([]);
        setHistoryFuture([]);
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
  }, [brandName, commitDraftState, draftId, modelName]);

  /**
   * 自动保存当前草稿。
   * 这里采用静默保存，不驱动页面上的“保存”按钮 loading，避免编辑过程中按钮频繁闪动。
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
  }, [draft]);

  const activeScene = draft?.scenes[draft.activeScene];
  const cutoutLibraryAssets = useMemo(() => {
    return (
      draft?.assets.filter((item) => {
        return item.kind === 'cutout-result' && item.id !== draft.pendingCutoutAssetId;
      }) ?? []
    );
  }, [draft?.assets, draft?.pendingCutoutAssetId]);
  const pendingCutoutAsset = useMemo(() => {
    if (!draft?.pendingCutoutAssetId) {
      return undefined;
    }

    return draft.assets.find((item) => item.id === draft.pendingCutoutAssetId);
  }, [draft?.assets, draft?.pendingCutoutAssetId]);
  const selectedElement = useMemo(() => {
    if (!draft || !uiState.selectedElementId) {
      return undefined;
    }

    return [...draft.scenes.background.elements, ...draft.scenes.foreground.elements].find(
      (item) => item.id === uiState.selectedElementId
    );
  }, [draft, uiState.selectedElementId]);

  /**
   * 推送一份历史快照。
   */
  const pushHistorySnapshot = useCallback((snapshot: DiyDraft) => {
    setHistoryPast((current) => [...current.slice(-29), cloneDraft(snapshot)]);
    setHistoryFuture([]);
  }, []);

  /**
   * 应用草稿修改。
   */
  const applyDraftMutation = useCallback(
    (mutator: (draftValue: DiyDraft) => void, options?: { withHistory?: boolean }) => {
      const current = draftRef.current;

      if (!current) {
        return;
      }

      const previous = cloneDraft(current);
      const nextDraft = cloneDraft(current);
      mutator(nextDraft);
      clearDraftRenderedImagesSnapshot(nextDraft);
      nextDraft.updatedAt = createNowIsoString();
      nextDraft.summary = buildDraftSummary(nextDraft);

      if (options?.withHistory !== false) {
        pushHistorySnapshot(previous);
      }

      draftRef.current = nextDraft;
      setDraft(nextDraft);
    },
    [pushHistorySnapshot]
  );

  /**
   * 当前选中元素所在场景。
   */
  const selectedElementSceneKey = selectedElement?.scene;

  const getCurrentDraft = useCallback(() => draftRef.current, []);

  const isAtElementLimit = useMemo(
    () => Boolean(draft && !canAddDiyElement(draft, DIY_MAX_TOTAL_ELEMENTS)),
    [draft]
  );

  const rejectElementAddition = useCallback((currentDraft: DiyDraft | null) => {
    if (!currentDraft || canAddDiyElement(currentDraft, DIY_MAX_TOTAL_ELEMENTS)) {
      return false;
    }

    setErrorMessage(DIY_ELEMENT_LIMIT_MESSAGE);
    return true;
  }, []);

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

      // Repeated edge actions are valid no-ops. Do not clone the whole draft,
      // invalidate previews, push history or schedule autosave for them.
      if (nextScene === currentScene) {
        return;
      }

      applyDraftMutation(
        (draftValue) => {
          // Apply again to the cloned scene so the next draft remains fully
          // detached from the previous snapshot and undo history.
          draftValue.scenes[sceneKey] = updater(draftValue.scenes[sceneKey]);
        },
        options
      );
    },
    [applyDraftMutation]
  );

  /**
   * 切换当前编辑场景。
   */
  const selectScene = useCallback((sceneKey: DiySceneKey) => {
    setDraft((current) => {
      if (!current) {
        return current;
      }

      if (current.activeScene === sceneKey) {
        return current;
      }

      const nextDraft = {
        ...current,
        activeScene: sceneKey,
        updatedAt: createNowIsoString(),
        summary: buildDraftSummary({ ...current, activeScene: sceneKey }),
      };
      draftRef.current = nextDraft;
      return nextDraft;
    });
    selectedElementIdRef.current = undefined;
    setUiState((current) => ({ ...current, selectedElementId: undefined }));
  }, []);

  /**
   * 打开某个工具面板。
   */
  const openTool = useCallback((tool: DiyToolKey) => {
    setUiState((current) => ({ ...current, activeTool: tool }));
  }, []);

  /**
   * 关闭工具面板。
   */
  const closeTool = useCallback(() => {
    setUiState((current) => ({ ...current, activeTool: null }));
    setTextDraft('');
  }, []);

  /**
   * 选择元素。
   */
  const selectElement = useCallback((elementId?: string) => {
    selectedElementIdRef.current = elementId;
    setUiState((current) => {
      if (current.selectedElementId === elementId) {
        return current;
      }

      return {
        ...current,
        selectedElementId: elementId,
      };
    });
  }, []);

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

  /**
   * 拒绝进入画布的动图格式。
   *
   * Android 的原生 SVG 图片渲染遇到多帧图片（GIF / 动画 WebP）会拿不到 Bitmap
   * 并直接崩溃，动画 WebP 的 3D 纹理也会静默为空，因此在写入草稿前统一拦截。
   * 只读文件头字节，不会把整张图片读进内存；读取失败时按 mime/文件名兜底。
   */
  const rejectAnimatedPickerAsset = useCallback(
    async (asset: { uri: string; fileName?: string | null; mimeType?: string | null }) => {
      const headBytes = await readFileHeaderBytes(asset.uri);
      const kind = classifyDiyImageAsset({
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        headBytes,
      });

      if (kind === 'static-image') {
        return false;
      }

      setErrorMessage(DIY_ANIMATED_IMAGE_UNSUPPORTED_MESSAGE);
      return true;
    },
    []
  );

  /**
   * 从相册或相机选择图片并直接加入当前编辑场景。
   * 普通图片不再经过裁剪页，原图会复制到草稿沙盒后生成可编辑图层。
   */
  const addImageFromPicker = useCallback(async (source: 'library' | 'camera' = 'library') => {
    const currentDraft = draftRef.current;

    if (!currentDraft) {
      return false;
    }

    if (rejectElementAddition(currentDraft)) {
      return false;
    }

    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();

        if (!permission.granted) {
          setErrorMessage(
            permission.canAskAgain
              ? '请允许壳爱记使用相机后再拍摄图片。'
              : '相机权限未开启，请在系统设置中允许壳爱记使用相机后重试。'
          );
          return false;
        }
      }

      // iOS PHPicker lets users choose photos without granting whole-library access.
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: false,
            allowsMultipleSelection: false,
            quality: 1,
          });

      if (result.canceled || !result.assets?.length) {
        return false;
      }

      const pickedAsset = result.assets[0];

      if (await rejectAnimatedPickerAsset(pickedAsset)) {
        return false;
      }

      const previousDraft = cloneDraft(currentDraft);
      // The repository inserts against the persisted draft. Flush any recent
      // drag/layer edits first so returning from the native picker cannot
      // restore an older autosave snapshot.
      await saveDiyDraft(currentDraft);
      const savedResult = await addImageAssetToDraft({
        draftId: currentDraft.draftId,
        scene: currentDraft.activeScene,
        name: pickedAsset.fileName ?? '图片',
        asset: {
          uri: pickedAsset.uri,
          fileName: pickedAsset.fileName ?? undefined,
          mimeType: pickedAsset.mimeType,
          width: pickedAsset.width ?? 0,
          height: pickedAsset.height ?? 0,
          source: 'picker',
          kind: 'editor-image',
        },
      });

      if (!savedResult) {
        setErrorMessage('添加图片失败，请稍后重试。');
        return false;
      }

      pushHistorySnapshot(previousDraft);
      commitDraftState(savedResult.draft);
      selectedElementIdRef.current = savedResult.elementId;
      setUiState((current) => ({
        ...current,
        activeTool: null,
        selectedElementId: savedResult.elementId,
      }));
      return true;
    } catch {
      setErrorMessage(
        source === 'camera'
          ? '打开相机失败，请检查相机权限或稍后再试。'
          : '读取相册失败，请检查权限或稍后再试。'
      );
      return false;
    }
  }, [commitDraftState, pushHistorySnapshot, rejectAnimatedPickerAsset, rejectElementAddition]);

  /**
   * 发起“相册选择 -> 裁剪页”的抠图链路。
   * 裁剪完成后调用抠图服务，成功后先挂起到待确认区。
   */
  const addCutoutFromPicker = useCallback(async () => {
    const currentDraft = draftRef.current;

    if (!currentDraft) {
      return;
    }

    if (rejectElementAddition(currentDraft)) {
      return;
    }

    try {
      // Keep the same picker behavior as image import for limited-library users.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        allowsMultipleSelection: false,
        quality: 1,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const pickedAsset = result.assets[0];

      if (await rejectAnimatedPickerAsset(pickedAsset)) {
        return;
      }

      selectedElementIdRef.current = undefined;
      setUiState((current) => ({
        ...current,
        activeTool: null,
        selectedElementId: undefined,
      }));

      router.push({
        pathname: '/diy-image-crop',
        params: {
          draftId: currentDraft.draftId,
          model: currentDraft.product.modelName,
          brand: currentDraft.product.brandName,
          scene: currentDraft.activeScene,
          mode: 'cutout',
          imageUri: pickedAsset.uri,
          imageWidth: String(pickedAsset.width ?? 0),
          imageHeight: String(pickedAsset.height ?? 0),
          fileName: pickedAsset.fileName ?? '抠图照片',
          mimeType: pickedAsset.mimeType ?? undefined,
        },
      });
    } catch {
      setErrorMessage('读取相册失败，请检查权限或稍后再试。');
    }
  }, [rejectAnimatedPickerAsset, rejectElementAddition, router]);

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
    [commitDraftState, rejectElementAddition]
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
  }, [commitDraftState]);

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
    [commitDraftState]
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
  }, []);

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
    [commitDraftState, pushHistorySnapshot]
  );

  /**
   * 新增文字元素。
   */
  const addTextElement = useCallback(
    (text?: string, style?: TextStylePatch) => {
      const currentDraft = draftRef.current;

      if (rejectElementAddition(currentDraft)) {
        return;
      }

      let insertedElementId = '';
      applyDraftMutation((draftValue) => {
        const scene = draftValue.scenes[draftValue.activeScene];
        const nextElement = createTextElement(
          draftValue.activeScene,
          text || undefined,
          style
        );
        const textOffset =
          (scene.elements.filter((element) => element.type === 'text').length % 6) * 12;
        nextElement.transform = {
          ...nextElement.transform,
          x: nextElement.transform.x + textOffset,
          y: nextElement.transform.y + textOffset,
        };
        insertedElementId = nextElement.id;
        scene.elements.push(nextElement);
      });
      setTextDraft('');
      selectedElementIdRef.current = insertedElementId;
      setUiState((current) => ({
        ...current,
        activeTool: null,
        selectedElementId: insertedElementId,
      }));
    },
    [applyDraftMutation, rejectElementAddition]
  );

  /**
   * 更新当前选中文字内容。
   */
  const updateSelectedTextContent = useCallback(
    (text: string) => {
      if (!selectedElement || selectedElement.type !== 'text') {
        return;
      }

      updateScene(
        selectedElement.scene,
        (sceneValue) =>
          replaceSceneElement(sceneValue, selectedElement.id, (element) => {
            if (element.type !== 'text') {
              return element;
            }

            return {
              ...element,
              text,
              updatedAt: createNowIsoString(),
            };
          })
      );
      setTextDraft(text);
    },
    [selectedElement, updateScene]
  );

  /**
   * iOS static-font rendering reports its exact single-line width. Persist only
   * growth and keep the element center fixed so text does not jump while typing.
   */
  const expandSelectedTextWidth = useCallback(
    (elementId: string, measuredWidth: number) => {
      if (!Number.isFinite(measuredWidth) || measuredWidth <= 0 || selectedElementIdRef.current !== elementId) {
        return;
      }

      const location = findDiyElementLocation(draftRef.current, elementId);
      if (!location || location.element.type !== 'text') {
        return;
      }

      const currentWidth = location.element.transform.width;
      const nextWidth = clamp(measuredWidth, currentWidth, DIY_CANVAS_WIDTH * DIY_MAX_ELEMENT_SCALE);
      if (nextWidth <= currentWidth + 0.5) {
        return;
      }

      updateScene(
        location.sceneKey,
        (sceneValue) =>
          replaceSceneElement(sceneValue, elementId, (element) =>
            element.type !== 'text'
              ? element
              : {
                  ...element,
                  transform: {
                    ...element.transform,
                    x: element.transform.x - (nextWidth - element.transform.width) / 2,
                    width: nextWidth,
                  },
                  updatedAt: createNowIsoString(),
                }
          ),
        { withHistory: false }
      );
    },
    [updateScene]
  );

  /**
   * 更新当前选中文字样式。
   */
  const updateSelectedTextStyle = useCallback(
    (patch: TextStylePatch) => {
      if (!selectedElement || selectedElement.type !== 'text') {
        return;
      }

      updateScene(
        selectedElement.scene,
        (sceneValue) =>
          replaceSceneElement(sceneValue, selectedElement.id, (element) => {
            if (element.type !== 'text') {
              return element;
            }

            return {
              ...element,
              color: patch.color ?? element.color,
              fontPresetKey: patch.fontPresetKey ?? element.fontPresetKey,
              fontFamily: patch.fontFamily ?? element.fontFamily,
              fontWeight: patch.fontWeight ?? element.fontWeight,
              fontSize: clamp(
                patch.fontSize ?? element.fontSize,
                DIY_MIN_TEXT_FONT_SIZE,
                DIY_MAX_TEXT_FONT_SIZE
              ),
              updatedAt: createNowIsoString(),
            };
          })
      );
    },
    [selectedElement, updateScene]
  );

  /**
   * 确认当前图片的描边样式；调用方在弹窗内自行维护临时预览。
   *
   * 必须经 updateScene 写入，才能统一触发撤销快照、草稿自动保存和预览/印刷图失效；
   * 宽度为 0 时同时清空颜色及其来源，表示“关闭描边”而不是保存一条不可见样式。
   */
  const updateSelectedImageOutline = useCallback(
    (patch: ImageOutlinePatch) => {
      if (
        !selectedElement ||
        (selectedElement.type !== 'image' && selectedElement.type !== 'cutout')
      ) {
        return;
      }

      updateScene(
        selectedElement.scene,
        (sceneValue) =>
          replaceSceneElement(sceneValue, selectedElement.id, (element) => {
            if (element.type !== 'image' && element.type !== 'cutout') {
              return element;
            }

            return {
              ...element,
              outlineColor: patch.outlineWidth > 0 ? patch.outlineColor : undefined,
              outlineCustomColor: patch.outlineWidth > 0 ? patch.outlineCustomColor : undefined,
              outlineColorSource: patch.outlineWidth > 0 ? patch.outlineColorSource : undefined,
              outlineWidth: patch.outlineWidth > 0 ? patch.outlineWidth : undefined,
              updatedAt: createNowIsoString(),
            };
          })
      );
    },
    [selectedElement, updateScene]
  );

  /**
   * 新增贴纸元素。
   */
  const addStickerElement = useCallback(
    async (preset: DiyStickerPreset) => {
      if (addingStickerRef.current) {
        return;
      }

      if (rejectElementAddition(draftRef.current)) {
        return;
      }

      addingStickerRef.current = true;
      try {
        const stickerPreset = {
          ...preset,
          imageUri: preset.imageUri,
          cachedImageUri: undefined,
          cachedStyleImageUri: undefined,
        };
        let insertedElementId = '';
        applyDraftMutation((draftValue) => {
          const scene = draftValue.scenes[draftValue.activeScene];
          const nextElement = createStickerElement(draftValue.activeScene, stickerPreset);
          insertedElementId = nextElement.id;
          scene.elements.push(nextElement);
        });
        selectedElementIdRef.current = insertedElementId;
        setUiState((current) => ({
          ...current,
          activeTool: null,
          selectedElementId: insertedElementId,
        }));
      } finally {
        addingStickerRef.current = false;
      }
    },
    [applyDraftMutation, rejectElementAddition]
  );

  /**
   * 开始元素拖拽/缩放手势。
   */
  const beginElementGesture = useCallback(() => {
    if (draftRef.current && !gestureSnapshotRef.current) {
      gestureSnapshotRef.current = {
        draft: cloneDraft(draftRef.current),
      };
    }

    const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
    if (selectedLocation) {
      const nextOverride = {
        elementId: selectedLocation.element.id,
        transform: selectedLocation.element.transform,
      };
      activeTransformOverrideRef.current = nextOverride;
      setActiveTransformOverride(nextOverride);
    }
  }, []);

  const resolveTransformPatch = useCallback(
    (element: DiyElement, patch: TransformPatch) => {
      const isImageLikeElement = element.type === 'image' || element.type === 'cutout';
      const maxElementScale = isImageLikeElement ? DIY_MAX_IMAGE_ELEMENT_SCALE : DIY_MAX_ELEMENT_SCALE;
      const maxWidth = DIY_CANVAS_WIDTH * maxElementScale;
      const maxHeight = DIY_CANVAS_HEIGHT * maxElementScale;
      const rawWidth = patch.width ?? element.transform.width;
      const rawHeight = patch.height ?? element.transform.height;
      const nextSize = (() => {
        if (!isImageLikeElement) {
          return {
            width: clamp(rawWidth, DIY_MIN_ELEMENT_SIZE, maxWidth),
            height: clamp(rawHeight, DIY_MIN_ELEMENT_SIZE, maxHeight),
          };
        }

        const safeWidth = Math.max(rawWidth, 1);
        const safeHeight = Math.max(rawHeight, 1);
        const maxRatio = Math.min(maxWidth / safeWidth, maxHeight / safeHeight, 1);
        const minRatio = Math.max(
          DIY_MIN_ELEMENT_SIZE / safeWidth,
          DIY_MIN_ELEMENT_SIZE / safeHeight,
          1
        );
        const resizeRatio = maxRatio < 1 ? maxRatio : minRatio > 1 ? minRatio : 1;

        return {
          width: safeWidth * resizeRatio,
          height: safeHeight * resizeRatio,
        };
      })();
      const nextWidth = nextSize.width;
      const nextHeight = nextSize.height;
      const imageOverflowX = DIY_CANVAS_WIDTH * DIY_IMAGE_OVERFLOW_RATIO;
      const imageOverflowY = DIY_CANVAS_HEIGHT * DIY_IMAGE_OVERFLOW_RATIO;
      const visibleEdgeX = Math.min(DIY_MIN_VISIBLE_EDGE, nextWidth);
      const visibleEdgeY = Math.min(DIY_MIN_VISIBLE_EDGE, nextHeight);
      const minX = isImageLikeElement ? -imageOverflowX : -nextWidth + visibleEdgeX;
      const maxX = isImageLikeElement ? DIY_CANVAS_WIDTH - nextWidth + imageOverflowX : DIY_CANVAS_WIDTH - visibleEdgeX;
      const minY = isImageLikeElement ? -imageOverflowY : -nextHeight + visibleEdgeY;
      const maxY = isImageLikeElement ? DIY_CANVAS_HEIGHT - nextHeight + imageOverflowY : DIY_CANVAS_HEIGHT - visibleEdgeY;
      const nextX = clamp(patch.x ?? element.transform.x, Math.min(minX, maxX), Math.max(minX, maxX));
      const nextY = clamp(patch.y ?? element.transform.y, Math.min(minY, maxY), Math.max(minY, maxY));

      return {
        x: nextX,
        y: nextY,
        width: nextWidth,
        height: nextHeight,
        rotation: normalizeRotation(patch.rotation ?? element.transform.rotation),
        flipX: patch.flipX ?? element.transform.flipX ?? false,
        flipY: patch.flipY ?? element.transform.flipY ?? false,
      };
    },
    []
  );

  const updateActiveTransformOverride = useCallback((element: DiyElement, patch: TransformPatch) => {
    const latestElement = findDiyElementLocation(draftRef.current, element.id)?.element ?? element;
    const currentTransform =
      activeTransformOverrideRef.current?.elementId === latestElement.id
        ? activeTransformOverrideRef.current.transform
        : latestElement.transform;
    const nextElement = {
      ...latestElement,
      transform: currentTransform,
    };
    const nextOverride = {
      elementId: latestElement.id,
      transform: resolveTransformPatch(nextElement, patch),
    };
    activeTransformOverrideRef.current = nextOverride;
    setActiveTransformOverride(nextOverride);
  }, [resolveTransformPatch]);

  /**
   * 更新选中元素的几何信息。
   */
  const updateSelectedTransform = useCallback(
    (patch: TransformPatch) => {
      // A gesture is a transaction on the element selected when it began.
      // Prefer the override ID so a concurrent selection render cannot redirect
      // drag/scale/rotate updates to another layer mid-gesture.
      const gestureElementId =
        activeTransformOverrideRef.current?.elementId ?? selectedElementIdRef.current;
      const selectedLocation = findDiyElementLocation(draftRef.current, gestureElementId);
      if (!selectedLocation) {
        return;
      }

      updateActiveTransformOverride(selectedLocation.element, patch);
    },
    [updateActiveTransformOverride]
  );

  /**
   * 结束元素手势并补记一条历史记录。
   */
  const finishElementGesture = useCallback(() => {
    const snapshot = gestureSnapshotRef.current;
    const currentDraft = draftRef.current;
    const override = activeTransformOverrideRef.current;
    let nextDraftAfterOverride: DiyDraft | null = currentDraft;

    if (snapshot && currentDraft) {
      const before = JSON.stringify(snapshot.draft.scenes);
      const draftForCompare = override
        ? (() => {
            const nextDraft = cloneDraft(currentDraft);
            const location = findDiyElementLocation(nextDraft, override.elementId);
            if (location) {
              nextDraft.scenes[location.sceneKey] = replaceSceneElement(
                nextDraft.scenes[location.sceneKey],
                override.elementId,
                (element) => ({
                  ...element,
                  transform: override.transform,
                })
              );
            }
            return nextDraft;
          })()
        : currentDraft;
      const after = JSON.stringify(draftForCompare.scenes);

      if (before !== after) {
        pushHistorySnapshot(snapshot.draft);
      }

      if (override) {
        nextDraftAfterOverride = draftForCompare;
        clearDraftRenderedImagesSnapshot(nextDraftAfterOverride);
        nextDraftAfterOverride.updatedAt = createNowIsoString();
        nextDraftAfterOverride.summary = buildDraftSummary(nextDraftAfterOverride);
        draftRef.current = nextDraftAfterOverride;
        setDraft(nextDraftAfterOverride);
      }
    }

    activeTransformOverrideRef.current = undefined;
    setActiveTransformOverride(undefined);
    gestureSnapshotRef.current = null;
  }, [pushHistorySnapshot]);

  /**
   * 删除选中元素。
   */
  const deleteSelectedElement = useCallback(() => {
    const elementId = selectedElementIdRef.current;
    const location = findDiyElementLocation(draftRef.current, elementId);
    if (!location) {
      return;
    }

    updateScene(location.sceneKey, (sceneValue) => {
      return removeSceneElement(sceneValue, location.element.id);
    });
    selectElement(undefined);
  }, [selectElement, updateScene]);

  /**
   * 删除指定元素。
   */
  const deleteElementById = useCallback(
    (elementId: string) => {
      if (selectedElementIdRef.current !== elementId) {
        return;
      }

      const location = findDiyElementLocation(draftRef.current, elementId);
      if (!location) {
        return;
      }

      updateScene(location.sceneKey, (sceneValue) => {
        return removeSceneElement(sceneValue, elementId);
      });

      selectElement(undefined);
    },
    [selectElement, updateScene]
  );

  /**
   * 双击图片：一键铺满画布（cover + 画布尺寸），再次双击还原 contain 居中。
   * contain 下拖动只能撑大元素框，照片内容受原图比例限制四周留白；
   * 提供显式铺满避免“虚线框铺满 ≠ 照片铺满”的误判，保证印刷图无留白。
   * 单层工艺的主印刷图存放在 foreground 场景、双层在 background 场景，两场景均支持。
   * 返回新的内容模式（'cover' | 'contain'），元素不可操作时返回 null。
   */
  const toggleFillImage = useCallback(
    (elementId: string): 'cover' | 'contain' | null => {
      const currentDraft = draftRef.current;
      if (!currentDraft) {
        return null;
      }

      const sceneEntry = (['background', 'foreground'] as const)
        .map((sceneKey) => ({
          sceneKey,
          element: currentDraft.scenes[sceneKey].elements.find((item) => item.id === elementId),
        }))
        .find((entry) => entry.element);
      const element = sceneEntry?.element;
      if (!sceneEntry || !element || element.type !== 'image') {
        return null;
      }

      const isFilled =
        element.contentMode === 'cover' &&
        element.transform.width === DIY_CANVAS_WIDTH &&
        element.transform.height === DIY_CANVAS_HEIGHT;
      const asset = currentDraft.assets.find((item) => item.id === element.assetId);
      const nextContentMode: 'cover' | 'contain' = isFilled ? 'contain' : 'cover';

      updateScene(
        sceneEntry.sceneKey,
        (sceneValue) =>
          replaceSceneElement(sceneValue, element.id, (target) => {
            if (isFilled) {
              // 还原：按素材原比例适配居中，恢复“所见即所得”留白。
              const fitSize = calculateAssetFitSize(asset?.width ?? 0, asset?.height ?? 0);
              return {
                ...target,
                contentMode: 'contain',
                transform: getCenteredTransform(fitSize.width, fitSize.height),
              };
            }

            // 铺满：cover 裁剪铺满整张画布，印刷图四周无留白。
            return {
              ...target,
              contentMode: 'cover',
              transform: {
                x: 0,
                y: 0,
                width: DIY_CANVAS_WIDTH,
                height: DIY_CANVAS_HEIGHT,
                rotation: 0,
                flipX: false,
                flipY: false,
              },
            };
          }),
        { withHistory: true }
      );
      return nextContentMode;
    },
    [updateScene]
  );

  /**
   * 复制当前选中元素。
   */
  const duplicateSelectedElement = useCallback(() => {
    const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
    if (!selectedLocation) {
      return;
    }

    if (rejectElementAddition(draftRef.current)) {
      return;
    }

    let duplicatedElementId = '';
    applyDraftMutation((draftValue) => {
      const location = findDiyElementLocation(draftValue, selectedLocation.element.id);
      if (!location) {
        return;
      }

      const scene = draftValue.scenes[location.sceneKey];
      const sourceElement = location.element;
      const nextElement: DiyElement = {
        ...sourceElement,
        id: createDiyId(sourceElement.type),
        transform: {
          ...sourceElement.transform,
          x: clamp(
            sourceElement.transform.x + 12,
            -sourceElement.transform.width + Math.min(DIY_MIN_VISIBLE_EDGE, sourceElement.transform.width),
            DIY_CANVAS_WIDTH - Math.min(DIY_MIN_VISIBLE_EDGE, sourceElement.transform.width)
          ),
          y: clamp(
            sourceElement.transform.y + 12,
            -sourceElement.transform.height + Math.min(DIY_MIN_VISIBLE_EDGE, sourceElement.transform.height),
            DIY_CANVAS_HEIGHT - Math.min(DIY_MIN_VISIBLE_EDGE, sourceElement.transform.height)
          ),
        },
        createdAt: createNowIsoString(),
        updatedAt: createNowIsoString(),
      };
      duplicatedElementId = nextElement.id;
      scene.elements.push(nextElement);
    });
    selectElement(duplicatedElementId);
  }, [applyDraftMutation, rejectElementAddition, selectElement]);

  /**
   * 翻转当前选中元素。
   */
  const flipSelectedElement = useCallback(
    (axis: 'horizontal' | 'vertical') => {
      const currentDraft = draftRef.current;
      const pendingOverride = activeTransformOverrideRef.current;
      const elementId = pendingOverride?.elementId ?? selectedElementIdRef.current;
      if (!currentDraft) {
        return;
      }

      const selectedLocation = findDiyElementLocation(currentDraft, elementId);
      if (!selectedLocation) {
        return;
      }

      const nextDraft = cloneDraft(currentDraft);
      const nextLocation = findDiyElementLocation(nextDraft, selectedLocation.element.id);
      if (!nextLocation) {
        return;
      }

      // 旋转/缩放手势先写入临时 override。翻转属于离散操作，必须把该
      // override 与翻转一次性落入同一个草稿快照，否则主图、选中框和
      // 后续概览/导出会分别读取新旧 transform。
      const currentTransform =
        pendingOverride?.elementId === nextLocation.element.id
          ? pendingOverride.transform
          : nextLocation.element.transform;
      nextDraft.scenes[nextLocation.sceneKey] = replaceSceneElement(
        nextDraft.scenes[nextLocation.sceneKey],
        nextLocation.element.id,
        (element) => ({
          ...element,
          transform: {
            ...currentTransform,
            flipX:
              axis === 'horizontal'
                ? !(currentTransform.flipX ?? false)
                : (currentTransform.flipX ?? false),
            flipY:
              axis === 'vertical'
                ? !(currentTransform.flipY ?? false)
                : (currentTransform.flipY ?? false),
          },
          updatedAt: createNowIsoString(),
        })
      );
      clearDraftRenderedImagesSnapshot(nextDraft);
      nextDraft.updatedAt = createNowIsoString();
      nextDraft.summary = buildDraftSummary(nextDraft);

      pushHistorySnapshot(gestureSnapshotRef.current?.draft ?? currentDraft);
      gestureSnapshotRef.current = null;
      activeTransformOverrideRef.current = undefined;
      setActiveTransformOverride(undefined);
      draftRef.current = nextDraft;
      setDraft(nextDraft);
    },
    [pushHistorySnapshot]
  );

  /**
   * 调整选中元素图层。
   */
  const moveSelectedLayer = useCallback(
    (direction: 'up' | 'down') => {
      const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
      if (!selectedLocation) {
        return;
      }

      updateScene(selectedLocation.sceneKey, (sceneValue) =>
        moveSceneElementLayer(sceneValue, selectedLocation.element.id, direction)
      );
    },
    [updateScene]
  );

  /**
   * 将当前选中元素移到最顶层或最底层。
   */
  const moveSelectedLayerToEdge = useCallback(
    (edge: 'front' | 'back') => {
      const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
      if (!selectedLocation) {
        return;
      }

      updateScene(selectedLocation.sceneKey, (sceneValue) =>
        moveSceneElementToEdge(sceneValue, selectedLocation.element.id, edge)
      );
    },
    [updateScene]
  );

  /**
   * 将指定元素移到最顶层或最底层。
   */
  const moveLayerToEdgeById = useCallback(
    (elementId: string, edge: 'front' | 'back') => {
      if (selectedElementIdRef.current !== elementId) {
        return;
      }

      const location = findDiyElementLocation(draftRef.current, elementId);
      if (!location) {
        return;
      }

      updateScene(location.sceneKey, (sceneValue) => moveSceneElementToEdge(sceneValue, elementId, edge));
    },
    [updateScene]
  );

  /**
   * 切换元素可见性。
   */
  const toggleSelectedVisible = useCallback(() => {
    const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
    if (!selectedLocation) {
      return;
    }

    updateScene(selectedLocation.sceneKey, (sceneValue) =>
      replaceSceneElement(sceneValue, selectedLocation.element.id, (element) => ({
        ...element,
        visible: !element.visible,
        updatedAt: createNowIsoString(),
      }))
    );
  }, [updateScene]);

  /**
   * 切换元素锁定状态。
   */
  const toggleSelectedLocked = useCallback(() => {
    const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
    if (!selectedLocation) {
      return;
    }

    updateScene(selectedLocation.sceneKey, (sceneValue) =>
      replaceSceneElement(sceneValue, selectedLocation.element.id, (element) => ({
        ...element,
        locked: !element.locked,
        updatedAt: createNowIsoString(),
      }))
    );
  }, [updateScene]);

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
  }, []);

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
  }, []);

  /**
   * 主动立即保存草稿。
   * 只有用户手动点击保存时，才驱动 isSaving，用于保持保存按钮状态稳定。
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
  }, [commitDraftState]);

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
    [commitDraftState]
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
    [commitDraftState]
  );

  /**
   * 将当前效果/材质信息补记到草稿里。
   */
  const syncProductSelection = useCallback(
    async (patch: Parameters<typeof updateDraftProductSelection>[1]) => {
      if (!draftRef.current) {
        return null;
      }

      const savedDraft = await updateDraftProductSelection(draftRef.current.draftId, patch);

      if (savedDraft) {
        commitDraftState(savedDraft);
      }

      return savedDraft;
    },
    [commitDraftState]
  );

  /**
   * 切换机型颜色变体(modelImgList)。
   * 整套替换底图/镜头图/3D 模型，用户图层保持不动；
   * 变更经由 updateDraftProductSelection 自动失效旧的预览与成图。
   */
  const switchColorVariant = useCallback(
    async (variantId: string) => {
      const currentDraft = draftRef.current;

      if (!currentDraft) {
        return null;
      }

      const variant = currentDraft.product.colorVariants?.find((item) => item.id === variantId);

      if (!variant) {
        return null;
      }

      return syncProductSelection({
        activeColorVariantId: variant.id,
        ...(variant.baseImageUri
          ? { caseBaseImageUri: variant.baseImageUri, caseBackImageUri: variant.baseImageUri }
          : {}),
        ...(variant.maskImageUri ? { caseMaskImageUri: variant.maskImageUri } : {}),
        ...(variant.modelGlbUri ? { caseModelGlbUri: variant.modelGlbUri } : {}),
      });
    },
    [syncProductSelection]
  );

  /**
   * 清空整个 DIY 编辑内容。
   */
  const resetEditorContent = useCallback(async () => {
    if (!draftRef.current) {
      return null;
    }

    const savedDraft = await clearDraftDesign(draftRef.current.draftId);

    if (savedDraft) {
      commitDraftState(savedDraft);
      selectedElementIdRef.current = undefined;
      setUiState({
        activeTool: null,
        previewVisible: false,
        selectedElementId: undefined,
      });
      setHistoryPast([]);
      setHistoryFuture([]);
    }

    return savedDraft;
  }, [commitDraftState]);

  /**
   * 当前场景元素，按图层顺序从低到高输出。
   */
  const orderedActiveElements = useMemo(() => {
    return activeScene ? getSortedElements(activeScene) : [];
  }, [activeScene]);

  /**
   * 图层面板需要倒序显示。
   */
  const orderedLayerElements = useMemo(() => {
    return [...orderedActiveElements].reverse();
  }, [orderedActiveElements]);

  const hasUnsavedChanges = useMemo(() => {
    if (!draft || initialEditSignatureRef.current?.draftId !== draft.draftId) {
      return false;
    }

    return initialEditSignatureRef.current.signature !== createDraftEditSignature(draft);
  }, [draft]);

  /**
   * 在页面重新获得焦点时刷新草稿。
   * 该能力用于承接“裁剪页写入草稿 -> 返回编辑器”的最新数据回填。
   */
  const reloadDraft = useCallback(async () => {
    const targetDraftId = draftRef.current?.draftId ?? draftId;

    if (!targetDraftId) {
      return null;
    }

    const latestDraft = await loadDiyDraft(targetDraftId);

    if (!latestDraft) {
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
      setHistoryFuture([]);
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
  }, [commitDraftState, draftId, pushHistorySnapshot]);

  return {
    draft,
    draftId: draft?.draftId,
    hasUnsavedChanges,
    isLoading,
    isSaving,
    isCuttingOut,
    errorMessage,
    elementCount: draft ? getDiyElementCount(draft) : 0,
    isAtElementLimit,
    setErrorMessage,
    uiState,
    setUiState,
    textDraft,
    setTextDraft,
    selectedElement,
    activeTransformOverride,
    selectedElementSceneKey,
    getCurrentDraft,
    activeScene,
    cutoutLibraryAssets,
    pendingCutoutAsset,
    orderedActiveElements,
    orderedLayerElements,
    canUndo: historyPast.length > 0,
    canRedo: historyFuture.length > 0,
    selectScene,
    openTool,
    closeTool,
    selectElement,
    updateSceneOpacity,
    addImageFromPicker,
    addCutoutFromPicker,
    addCutoutToCanvas,
    cutoutSelectedImage,
    confirmSelectedImageCutout,
    dismissPendingCutout,
    removeCutoutAsset,
    addTextElement,
    updateSelectedTextContent,
    expandSelectedTextWidth,
    updateSelectedTextStyle,
    updateSelectedImageOutline,
    addStickerElement,
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    deleteSelectedElement,
    duplicateSelectedElement,
    flipSelectedElement,
    moveSelectedLayer,
    moveSelectedLayerToEdge,
    moveLayerToEdgeById,
    toggleSelectedVisible,
    toggleSelectedLocked,
    deleteElementById,
    toggleFillImage,
    undo,
    redo,
    saveNow,
    submitDraft,
    updateRenderedPreviewUri,
    reloadDraft,
    syncProductSelection,
    switchColorVariant,
    resetEditorContent,
  };
}
