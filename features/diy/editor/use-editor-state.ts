/** 唯一编辑状态与同步 ref；负责选中态、工具态、实时变换与视图派生，不读写存储。 */
import { acquireDiyExportAssetLease } from '../export/asset-lease';
import {
  useState,
  useRef,
  useCallback,
  useEffect,
  useMemo,
} from 'react';
import type {
  DiyDraft,
  DiyEditorUiState,
  DiySceneKey,
  DiyToolKey,
} from '../document/types';
import {
  createNowIsoString,
  buildDraftSummary,
  getSortedElements,
} from '../document/queries';
import {
  createDraftEditSignature,
} from './state';
import type {
  ActiveTransformOverride,
  GestureTransaction,
} from './types';

export function useEditorState() {

  const assetReleaseRef = useRef<(() => void) | null>(null);
  useEffect(() => () => { assetReleaseRef.current?.(); assetReleaseRef.current = null; }, []);
  const [draft, setDraft] = useState<DiyDraft | null>(null);

  const [isLoading, setIsLoading] = useState(true);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [uiState, setUiState] = useState<DiyEditorUiState>({
    activeTool: null,
    previewVisible: false,
    selectedElementId: undefined,
  });

  const [textDraft, setTextDraft] = useState('');

  const [activeTransformOverride, setActiveTransformOverride] = useState<ActiveTransformOverride | undefined>();

  /** 当前草稿的同步真值；操作、截图和异步写入读取此 ref，避免等待 React 下一次渲染。 */
  const draftRef = useRef<DiyDraft | null>(null);

  /** 跟踪前一轮图层 ID，用于裁剪返回后选中新插入图层；不保存草稿副本。 */
  const lastKnownElementIdsRef = useRef<Set<string>>(new Set());

  /** 手势所属的草稿和目标身份；结束时校验，不复制整份文档。 */
  const gestureTransactionRef = useRef<GestureTransaction | null>(null);

  /** 高频手势的实时变换；结束或翻转时才合并进草稿，避免每帧持久化。 */
  const activeTransformOverrideRef = useRef<ActiveTransformOverride | undefined>(undefined);

  /** 同步选中 ID，点击后下一次 render 之前，图层操作也能立即读取。 */
  const selectedElementIdRef = useRef<string | undefined>(undefined);

  /** 首次草稿加载完成后才允许自动保存，避免未初始化状态落盘。 */
  const hasHydratedRef = useRef(false);

  /** 加载或主动保存后的基线签名，供离开确认判断未保存编辑；自动保存不重置它。 */
  const initialEditSignatureRef = useRef<{ draftId: string; signature: string } | null>(null);

  /**
   * 同步更新 state 与 ref，避免异步保存时读取到旧草稿快照。
   */
  const commitDraftState = useCallback((nextDraft: DiyDraft | null) => {
    const usedIds = new Set(nextDraft ? [...nextDraft.scenes.background.elements, ...nextDraft.scenes.foreground.elements]
      .flatMap(element => element.type === 'text' ? [] : [element.assetId]) : []);
    const release = acquireDiyExportAssetLease(nextDraft?.assets.filter(asset => usedIds.has(asset.id))
      .flatMap(asset => [asset.uri, asset.previewUri]) ?? []);
    const previousRelease = assetReleaseRef.current;
    assetReleaseRef.current = release;
    draftRef.current = nextDraft;
    previousRelease?.();
    gestureTransactionRef.current = null;
    activeTransformOverrideRef.current = undefined;
    setActiveTransformOverride(undefined);
    setDraft(nextDraft);
  }, []);

  /**
   * 保持 ref 与 React 草稿同步；操作回调始终读取最新对象。
   */
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  /** 页面也可通过 setUiState 更新选中态，此处补齐同步 ref。 */
  useEffect(() => {
    selectedElementIdRef.current = uiState.selectedElementId;
  }, [uiState.selectedElementId]);

  /** 已有图层且当前未选中时，自动选中裁剪回填等流程新增的图层。 */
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

  const activeScene = draft?.scenes[draft.activeScene];

  const selectedElement = useMemo(() => {
    if (!draft || !uiState.selectedElementId) {
      return undefined;
    }

    return [...draft.scenes.background.elements, ...draft.scenes.foreground.elements].find(
      (item) => item.id === uiState.selectedElementId
    );
  }, [draft, uiState.selectedElementId]);

  /**
   * 当前选中元素所在场景。
   */
  const selectedElementSceneKey = selectedElement?.scene;

  /** 提供稳定同步读取入口；调用时返回最新 ref，不捕获某次 render 的草稿。 */
  const getCurrentDraft = useCallback(() => draftRef.current, []);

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

  /** 与加载/主动保存基线比较编辑内容；导出文件地址变化不计为用户编辑。 */
  const hasUnsavedChanges = useMemo(() => {
    if (!draft || initialEditSignatureRef.current?.draftId !== draft.draftId) {
      return false;
    }

    return initialEditSignatureRef.current.signature !== createDraftEditSignature(draft);
  }, [draft]);

  return {
    setIsLoading,
    setErrorMessage,
    commitDraftState,
    initialEditSignatureRef,
    setTextDraft,
    hasHydratedRef,
    draftRef,
    draft,
    setDraft,
    selectedElementIdRef,
    setUiState,
    selectedElement,
    gestureTransactionRef,
    activeTransformOverrideRef,
    setActiveTransformOverride,
    selectElement,
    hasUnsavedChanges,
    isLoading,
    errorMessage,
    uiState,
    textDraft,
    activeTransformOverride,
    selectedElementSceneKey,
    getCurrentDraft,
    activeScene,
    orderedActiveElements,
    orderedLayerElements,
    selectScene,
    openTool,
    closeTool,
  };
}
