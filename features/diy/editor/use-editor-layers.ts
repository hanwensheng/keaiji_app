/** 图层操作：删除、复制、铺满、排序、显隐与锁定；以实时 ref 查找对象，不复制第二份草稿。 */
import {
  useCallback,
} from 'react';
import {
  findDiyElementLocation,
} from './state';
import {
  removeSceneElement,
  replaceSceneElement,
  calculateAssetFitSize,
  getCenteredTransform,
  createDiyId,
  clamp,
  createNowIsoString,
  moveSceneElementLayer,
  moveSceneElementToEdge,
} from '../document/queries';
import {
  DIY_CANVAS_WIDTH,
  DIY_CANVAS_HEIGHT,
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
  | 'updateScene'
  | 'selectElement'
  | 'rejectElementAddition'
  | 'applyDraftMutation'>) {
  const {
    selectedElementIdRef,
    draftRef,
    updateScene,
    selectElement,
    rejectElementAddition,
    applyDraftMutation,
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

    updateScene(location.sceneKey, (sceneValue) => {
      return removeSceneElement(sceneValue, location.element.id);
    });
    selectElement(undefined);
  }, [selectElement, updateScene, selectedElementIdRef, draftRef]);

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
    [selectElement, updateScene, selectedElementIdRef, draftRef]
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
    [updateScene, draftRef]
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
  }, [applyDraftMutation, rejectElementAddition, selectElement, draftRef, selectedElementIdRef]);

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
    [updateScene, draftRef, selectedElementIdRef]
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
    [updateScene, draftRef, selectedElementIdRef]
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
    [updateScene, selectedElementIdRef, draftRef]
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
  }, [updateScene, draftRef, selectedElementIdRef]);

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
  }, [updateScene, draftRef, selectedElementIdRef]);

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
