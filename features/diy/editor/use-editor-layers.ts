/** 图层操作：删除、复制、铺满、排序、显隐与锁定；以实时 ref 查找对象，不复制第二份草稿。 */
import {
  useCallback,
} from 'react';
import {
  findDiyElementLocation,
} from './state';
import {
  createDiyId,
  clamp,
  createNowIsoString,
} from '../document/queries';
import {
  insertElement,
  removeElement,
  reorderElement,
  setElementLocked,
  setElementVisibility,
  toggleImageFill,
} from '../document/commands';
import {
  DIY_CANVAS_HEIGHT,
  DIY_CANVAS_WIDTH,
  DIY_MIN_VISIBLE_EDGE,
} from '../document/constants';
import type {
  DiyElement,
} from '../document/types';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorMutations,
} from './use-editor-mutations';

export function useEditorLayers(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorMutations>,

  'selectedElementIdRef'
  | 'draftRef'
  | 'selectElement'
  | 'rejectElementAddition'
  | 'applyDraftCommand'>) {
  const {
    selectedElementIdRef,
    draftRef,
    selectElement,
    rejectElementAddition,
    applyDraftCommand,
  } = context;

  /**
   * 删除选中元素。
   */
  const deleteSelectedElement = useCallback(() => {
    const elementId = selectedElementIdRef.current;
    const location = findDiyElementLocation(draftRef.current, elementId);
    if (!location) {
      return;
    }

    // 删除由领域命令统一清理摘要、预览图、印刷图和工厂合成图。
    applyDraftCommand(removeElement(location.element.id));
    selectElement(undefined);
  }, [applyDraftCommand, selectElement, selectedElementIdRef, draftRef]);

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

      applyDraftCommand(removeElement(elementId));

      selectElement(undefined);
    },
    [applyDraftCommand, selectElement, selectedElementIdRef, draftRef]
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

      applyDraftCommand(toggleImageFill(elementId, { width: asset?.width ?? 0, height: asset?.height ?? 0 }));
      return nextContentMode;
    },
    [applyDraftCommand, draftRef]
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

    // 复制只在当前选中层上计算偏移，真正写入仍交给命令层做 ID/20 层校验。
    const sourceElement = selectedLocation.element;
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
    if (applyDraftCommand(insertElement(nextElement))) {
      // 只有命令成功后才切换选中态，避免预算已满时选中不存在的副本。
      selectElement(nextElement.id);
    }
  }, [applyDraftCommand, rejectElementAddition, selectElement, draftRef, selectedElementIdRef]);

  /**
   * 调整选中元素图层。
   */
  const moveSelectedLayer = useCallback(
    (direction: 'up' | 'down') => {
      const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
      if (!selectedLocation) {
        return;
      }

      const index = draftRef.current?.scenes[selectedLocation.sceneKey].elements
        .findIndex((item) => item.id === selectedLocation.element.id) ?? -1;
      if (index < 0) return;
      // 用当前数组索引计算目标位置；到达边界时命令返回空操作。
      applyDraftCommand(reorderElement(
        selectedLocation.element.id,
        index + (direction === 'up' ? 1 : -1),
      ));
    },
    [applyDraftCommand, draftRef, selectedElementIdRef]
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

      applyDraftCommand(reorderElement(selectedLocation.element.id, edge));
    },
    [applyDraftCommand, draftRef, selectedElementIdRef]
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

      applyDraftCommand(reorderElement(elementId, edge));
    },
    [applyDraftCommand, selectedElementIdRef, draftRef]
  );

  /**
   * 切换元素可见性。
   */
  const toggleSelectedVisible = useCallback(() => {
    const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
    if (!selectedLocation) {
      return;
    }

    // 隐藏只改变元素状态，不删除元素，因此仍占用共享图层预算。
    applyDraftCommand(setElementVisibility(selectedLocation.element.id));
  }, [applyDraftCommand, draftRef, selectedElementIdRef]);

  /**
   * 切换元素锁定状态。
   */
  const toggleSelectedLocked = useCallback(() => {
    const selectedLocation = findDiyElementLocation(draftRef.current, selectedElementIdRef.current);
    if (!selectedLocation) {
      return;
    }

    // 锁定由领域层保存，画布层继续允许命中但会禁止几何手势。
    applyDraftCommand(setElementLocked(selectedLocation.element.id));
  }, [applyDraftCommand, draftRef, selectedElementIdRef]);

  return {
    deleteSelectedElement,
    duplicateSelectedElement,
    moveSelectedLayer,
    moveSelectedLayerToEdge,
    moveLayerToEdgeById,
    toggleSelectedVisible,
    toggleSelectedLocked,
    deleteElementById,
    toggleFillImage,
  };
}
