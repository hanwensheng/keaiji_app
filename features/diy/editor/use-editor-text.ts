/** 文字与描边编辑：只确认最终样式，经过统一场景写回；贴纸兼容操作保留但不新增入口。 */
import {
  useRef,
  useCallback,
} from 'react';
import {
  createTextElement,
  replaceSceneElement,
  createNowIsoString,
  clamp,
  createStickerElement,
} from '../document/queries';
import {
  findDiyElementLocation,
} from './state';
import {
  DIY_CANVAS_WIDTH,
  DIY_MAX_ELEMENT_SCALE,
  DIY_MIN_TEXT_FONT_SIZE,
  DIY_MAX_TEXT_FONT_SIZE,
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
  | 'applyDraftMutation'
  | 'setTextDraft'
  | 'selectedElementIdRef'
  | 'setUiState'
  | 'selectedElement'
  | 'updateScene'>) {
  const {
    draftRef,
    rejectElementAddition,
    applyDraftMutation,
    setTextDraft,
    selectedElementIdRef,
    setUiState,
    selectedElement,
    updateScene,
  } = context;

  /** 兼容贴纸方法的同步防重锁；当前正式 UI 不提供入口。 */
  const addingStickerRef = useRef(false);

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
    [applyDraftMutation, rejectElementAddition, draftRef, setTextDraft, selectedElementIdRef, setUiState]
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
    [selectedElement, updateScene, setTextDraft]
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
    [updateScene, selectedElementIdRef, draftRef]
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
    [applyDraftMutation, rejectElementAddition, draftRef, selectedElementIdRef, setUiState]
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
