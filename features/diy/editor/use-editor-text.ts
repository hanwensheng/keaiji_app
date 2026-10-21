/** 文字与描边编辑：只确认最终样式，经过统一场景写回；贴纸兼容操作保留但不新增入口。 */
import {
  useRef,
  useCallback,
} from 'react';
import {
  createTextElement,
  clamp,
  createStickerElement,
} from '../document/queries';
import {
  insertElement,
  setImageOutline,
  setTextContent,
  setTextStyle,
  updateTransform,
} from '../document/commands';
import {
  findDiyElementLocation,
} from './state';
import {
  DIY_CANVAS_WIDTH,
  DIY_MAX_ELEMENT_SCALE,
} from '../document/constants';
import type {
  DiyStickerPreset,
} from '../document/types';
import type {
  TextStylePatch,
  ImageOutlinePatch,
} from './types';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorMutations,
} from './use-editor-mutations';

export function useEditorText(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorMutations>,

  'draftRef'
  | 'rejectElementAddition'
  | 'applyDraftCommand'
  | 'setTextDraft'
  | 'selectedElementIdRef'
  | 'setUiState'
  | 'selectedElement'>) {
  const {
    draftRef,
    rejectElementAddition,
    applyDraftCommand,
    setTextDraft,
    selectedElementIdRef,
    setUiState,
    selectedElement,
  } = context;

  /** 兼容贴纸方法的同步防重锁；当前正式 UI 不提供入口。 */
  const addingStickerRef = useRef(false);

  /**
   * 新增文字元素。
   */
  const addTextElement = useCallback(
    (text?: string, style?: TextStylePatch) => {
      const currentDraft = draftRef.current;

      if (!currentDraft || rejectElementAddition(currentDraft)) {
        return;
      }

      let insertedElementId = '';
      const nextElement = createTextElement(
        currentDraft.activeScene,
        text || undefined,
        style
      );
      const scene = currentDraft.scenes[currentDraft.activeScene];
      const textOffset =
        (scene.elements.filter((element) => element.type === 'text').length % 6) * 12;
      nextElement.transform = {
        ...nextElement.transform,
        x: nextElement.transform.x + textOffset,
        y: nextElement.transform.y + textOffset,
      };
      insertedElementId = nextElement.id;
      // 新增与复制共用 insertElement，避免 UI 层遗漏 20 层限制。
      if (!applyDraftCommand(insertElement(nextElement))) return;
      setTextDraft('');
      selectedElementIdRef.current = insertedElementId;
      setUiState((current) => ({
        ...current,
        activeTool: null,
        selectedElementId: insertedElementId,
      }));
    },
    [applyDraftCommand, rejectElementAddition, draftRef, setTextDraft, selectedElementIdRef, setUiState]
  );

  /**
   * 更新当前选中文字内容。
   */
  const updateSelectedTextContent = useCallback(
    (text: string) => {
      if (!selectedElement || selectedElement.type !== 'text') {
        return;
      }

      // 输入框每次变化都只提交当前文字内容；相同内容由命令层过滤。
      applyDraftCommand(setTextContent(selectedElement.id, text));
      setTextDraft(text);
    },
    [selectedElement, applyDraftCommand, setTextDraft]
  );

  /**
   * iOS 静态字体回报实际单行宽度；只扩宽并保持元素中心不动，避免输入时跳位。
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

      // 用户调整过文本框后进入 fixed 模式；此时字体测量只用于校验布局，
      // 不能再次自动扩宽文本框，否则长文本会绕过缩放规则并在导出/3D 中被裁切。
      if (location.element.boxMode === 'fixed') {
        return;
      }

      const currentWidth = location.element.transform.width;
      const nextWidth = clamp(measuredWidth, currentWidth, DIY_CANVAS_WIDTH * DIY_MAX_ELEMENT_SCALE);
      if (nextWidth <= currentWidth + 0.5) {
        return;
      }

      // 字体测量属于辅助调整，不新增撤销记录，但仍要使旧输出失效。
      applyDraftCommand(
        updateTransform(elementId, {
          x: location.element.transform.x - (nextWidth - location.element.transform.width) / 2,
          width: nextWidth,
        }),
        { withHistory: false }
      );
    },
    [applyDraftCommand, selectedElementIdRef, draftRef]
  );

  /**
   * 更新当前选中文字样式。
   */
  const updateSelectedTextStyle = useCallback(
    (patch: TextStylePatch) => {
      if (!selectedElement || selectedElement.type !== 'text') {
        return;
      }

      // 字体/颜色面板只在确认后调用命令，临时预览不写入草稿。
      applyDraftCommand(setTextStyle(selectedElement.id, patch));
    },
    [selectedElement, applyDraftCommand]
  );

  /**
   * 确认当前图片或文字的描边样式；调用方在弹窗内自行维护临时预览。
   *
   * 必须经领域命令写入，才能统一触发撤销快照、草稿自动保存和预览/印刷图失效；
   * 宽度为 0 时同时清空颜色及其来源，表示“关闭描边”而不是保存一条不可见样式。
   */
  const updateSelectedImageOutline = useCallback(
    (patch: ImageOutlinePatch) => {
      if (
        !selectedElement ||
        (selectedElement.type !== 'image' && selectedElement.type !== 'cutout' && selectedElement.type !== 'text')
      ) {
        return;
      }

      // 描边关闭时由命令清空颜色和来源字段，避免保存不可见的残留样式。
      applyDraftCommand(setImageOutline(selectedElement.id, patch));
    },
    [selectedElement, applyDraftCommand]
  );

  /**
   * 新增贴纸元素。
   */
  const addStickerElement = useCallback(
    async (preset: DiyStickerPreset) => {
      const currentDraft = draftRef.current;
      if (addingStickerRef.current) {
        return;
      }

      if (!currentDraft || rejectElementAddition(currentDraft)) {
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
        const nextElement = createStickerElement(currentDraft.activeScene, stickerPreset);
        insertedElementId = nextElement.id;
        // 贴纸入口虽已下线，兼容方法仍必须复用同一新增预算和成图失效规则。
        if (!applyDraftCommand(insertElement(nextElement))) return;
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
    [applyDraftCommand, rejectElementAddition, draftRef, selectedElementIdRef, setUiState]
  );

  return {
    addTextElement,
    updateSelectedTextContent,
    expandSelectedTextWidth,
    updateSelectedTextStyle,
    updateSelectedImageOutline,
    addStickerElement,
  };
}
