/** 手势事务与翻转：高频更新只写临时变换，结束时一次提交；翻转原子合并尚未提交的变换。 */
import {
  useCallback,
} from 'react';
import {
  cloneDraft,
  clamp,
  replaceSceneElement,
  createNowIsoString,
  buildDraftSummary,
} from '../document/queries';
import {
  findDiyElementLocation,
  normalizeRotation,
  clearDraftRenderedImagesSnapshot,
} from './state';
import {
  scaleTextScale,
  updateTransform,
} from '../document/commands';
import type {
  DiyElement,
  DiyDraft,
} from '../document/types';
import {
  DIY_MAX_IMAGE_ELEMENT_SCALE,
  DIY_MAX_ELEMENT_SCALE,
  DIY_CANVAS_WIDTH,
  DIY_CANVAS_HEIGHT,
  DIY_MIN_ELEMENT_SIZE,
  DIY_IMAGE_OVERFLOW_RATIO,
  DIY_MIN_VISIBLE_EDGE,
} from '../document/constants';
import type {
  TransformPatch,
} from './types';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorHistory,
} from './use-editor-history';
import type {
  useEditorMutations,
} from './use-editor-mutations';

export function useEditorTransform(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorHistory> & ReturnType<typeof useEditorMutations>,

  'draftRef'
  | 'gestureSnapshotRef'
  | 'selectedElementIdRef'
  | 'activeTransformOverrideRef'
  | 'setActiveTransformOverride'
  | 'pushHistorySnapshot'
  | 'applyDraftCommand'
  | 'setDraft'>) {
  const {
    draftRef,
    gestureSnapshotRef,
    selectedElementIdRef,
    activeTransformOverrideRef,
    setActiveTransformOverride,
    pushHistorySnapshot,
    applyDraftCommand,
    setDraft,
  } = context;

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
        ...(selectedLocation.element.type === 'text'
          ? { textScale: selectedLocation.element.textScale ?? 1 }
          : {}),
      };
      activeTransformOverrideRef.current = nextOverride;
      setActiveTransformOverride(nextOverride);
    }
  }, [draftRef, gestureSnapshotRef, selectedElementIdRef, activeTransformOverrideRef, setActiveTransformOverride]);

  /** 保持图片比例及原越界规则，将位置/尺寸/旋转限定在当前画布允许范围。 */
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

  /** 从最新 override 继续累积变换，仅更新临时状态，不触发草稿保存。 */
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
    const nextTransform = resolveTransformPatch(nextElement, patch);
    const nextOverride = {
      elementId: latestElement.id,
      transform: nextTransform,
      ...(latestElement.type === 'text'
        ? {
            // 始终相对 textScale=1 的稳定基准尺寸计算，避免文本框触及最小尺寸
            // 后再放大时，以被截断的 36×36 继续累乘导致文字变小。
            textScale: scaleTextScale(
              latestElement.textBaseWidth ?? latestElement.transform.width / (latestElement.textScale ?? 1),
              nextTransform.width,
              latestElement.textBaseHeight ?? latestElement.transform.height / (latestElement.textScale ?? 1),
              nextTransform.height,
              latestElement.fontSize,
            ),
          }
        : {}),
    };
    activeTransformOverrideRef.current = nextOverride;
    setActiveTransformOverride(nextOverride);
  }, [resolveTransformPatch, draftRef, activeTransformOverrideRef, setActiveTransformOverride]);

  /**
   * 更新选中元素的几何信息。
   */
  const updateSelectedTransform = useCallback(
    (patch: TransformPatch) => {
      // 手势始终作用于开始时的图层；优先用 override ID，避免中途选中变化将变换写到另一层。
      const gestureElementId =
        activeTransformOverrideRef.current?.elementId ?? selectedElementIdRef.current;
      const selectedLocation = findDiyElementLocation(draftRef.current, gestureElementId);
      if (!selectedLocation) {
        return;
      }

      updateActiveTransformOverride(selectedLocation.element, patch);
    },
    [updateActiveTransformOverride, activeTransformOverrideRef, selectedElementIdRef, draftRef]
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
                  ...(element.type === 'text' && override.textScale !== undefined
                    ? { textScale: override.textScale }
                    : {}),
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
  }, [pushHistorySnapshot, gestureSnapshotRef, draftRef, activeTransformOverrideRef, setDraft, setActiveTransformOverride]);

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

      // 旋转/缩放手势先写入临时 override。翻转属于离散操作，必须把该
      // override 与翻转一次性落入同一个草稿快照，否则主图、选中框和
      // 后续概览/导出会分别读取新旧 transform。
      const currentTransform =
        pendingOverride?.elementId === selectedLocation.element.id
          ? pendingOverride.transform
          : selectedLocation.element.transform;
      const nextTransform = {
        ...currentTransform,
        flipX:
          axis === 'horizontal'
            ? !(currentTransform.flipX ?? false)
            : (currentTransform.flipX ?? false),
        flipY:
          axis === 'vertical'
            ? !(currentTransform.flipY ?? false)
            : (currentTransform.flipY ?? false),
      };
      // 命令不直接记历史：撤销快照必须回到手势开始前，覆盖临时变换与本次翻转。
      const applied = applyDraftCommand(
        updateTransform(selectedLocation.element.id, nextTransform, {
          textScale: pendingOverride?.textScale,
        }),
        { withHistory: false }
      );
      if (!applied) return;

      pushHistorySnapshot(gestureSnapshotRef.current?.draft ?? currentDraft);
      gestureSnapshotRef.current = null;
      activeTransformOverrideRef.current = undefined;
      setActiveTransformOverride(undefined);
    },
    [applyDraftCommand, pushHistorySnapshot, draftRef, activeTransformOverrideRef, selectedElementIdRef, gestureSnapshotRef, setActiveTransformOverride]
  );

  return {
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    flipSelectedElement,
  };
}
