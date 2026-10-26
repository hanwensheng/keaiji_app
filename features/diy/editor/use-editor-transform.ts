/** 手势事务与翻转：高频更新只写临时变换，结束时一次提交；翻转原子合并尚未提交的变换。 */
import {
  useCallback,
} from 'react';
import {
  clamp,
  constrainDiyImageSize,
} from '../document/queries';
import {
  findDiyElementLocation,
  normalizeRotation,
} from './state';
import {
  scaleTextScale,
  updateTransform,
} from '../document/commands';
import type {
  DiyElement,
} from '../document/types';
import {
  DIY_MAX_ELEMENT_SCALE,
  DIY_CANVAS_WIDTH,
  DIY_CANVAS_HEIGHT,
  DIY_MIN_ELEMENT_SIZE,
  DIY_MIN_VISIBLE_EDGE,
} from '../document/constants';
import type {
  TransformPatch,
} from './types';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorMutations,
} from './use-editor-mutations';

export function useEditorTransform(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorMutations>,

  'draftRef'
  | 'gestureTransactionRef'
  | 'selectedElementIdRef'
  | 'activeTransformOverrideRef'
  | 'setActiveTransformOverride'
  | 'applyDraftCommand'>) {
  const {
    draftRef,
    gestureTransactionRef,
    selectedElementIdRef,
    activeTransformOverrideRef,
    setActiveTransformOverride,
    applyDraftCommand,
  } = context;

  /**
   * 开始元素拖拽/缩放手势。
   */
  const beginElementGesture = useCallback(() => {
    const currentDraft = draftRef.current;
    const selectedLocation = findDiyElementLocation(currentDraft, selectedElementIdRef.current);
    if (currentDraft && selectedLocation) {
      if (!gestureTransactionRef.current) {
        gestureTransactionRef.current = {
          draftId: currentDraft.draftId,
          storageSession: currentDraft.storageSession,
          elementId: selectedLocation.element.id,
          scene: currentDraft.activeScene,
        };
      }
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
  }, [draftRef, gestureTransactionRef, selectedElementIdRef, activeTransformOverrideRef, setActiveTransformOverride]);

  /** 图片统一使用 0.1～10 倍缩放与元素可见边缘；文字保留既有尺寸规则。 */
  const resolveTransformPatch = useCallback(
    (element: DiyElement, patch: TransformPatch) => {
      const isImageLikeElement = element.type === 'image' || element.type === 'cutout';
      const sizedTransform = isImageLikeElement
        ? constrainDiyImageSize(element, patch)
        : {
            ...element.transform,
            ...patch,
            width: clamp(patch.width ?? element.transform.width, DIY_MIN_ELEMENT_SIZE, DIY_CANVAS_WIDTH * DIY_MAX_ELEMENT_SCALE),
            height: clamp(patch.height ?? element.transform.height, DIY_MIN_ELEMENT_SIZE, DIY_CANVAS_HEIGHT * DIY_MAX_ELEMENT_SCALE),
          };
      const nextWidth = sizedTransform.width;
      const nextHeight = sizedTransform.height;
      const visibleEdgeX = Math.min(DIY_MIN_VISIBLE_EDGE, nextWidth);
      const visibleEdgeY = Math.min(DIY_MIN_VISIBLE_EDGE, nextHeight);
      // 依据元素尺寸保留可见边缘，大图放大后仍可移动至任意裁切位置。
      const nextX = clamp(sizedTransform.x, -nextWidth + visibleEdgeX, DIY_CANVAS_WIDTH - visibleEdgeX);
      const nextY = clamp(sizedTransform.y, -nextHeight + visibleEdgeY, DIY_CANVAS_HEIGHT - visibleEdgeY);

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
      ...(latestElement.type !== 'text' ? { scaleBaseWidth: latestElement.scaleBaseWidth ?? latestElement.transform.width } : {}),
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
   * 结束元素手势并提交当前临时变换。
   */
  const finishElementGesture = useCallback(() => {
    const transaction = gestureTransactionRef.current;
    const currentDraft = draftRef.current;
    const override = activeTransformOverrideRef.current;
    // 只提交同一会话的原目标，目标删除、锁定或场景切换后不把旧手势写入另一图层。
    if (transaction && currentDraft && override &&
      transaction.draftId === currentDraft.draftId &&
      transaction.storageSession === currentDraft.storageSession &&
      transaction.scene === currentDraft.activeScene &&
      transaction.elementId === override.elementId) {
      applyDraftCommand(updateTransform(override.elementId, override.transform, {
        textScale: override.textScale,
      }));
    }

    activeTransformOverrideRef.current = undefined;
    setActiveTransformOverride(undefined);
    gestureTransactionRef.current = null;
  }, [applyDraftCommand, gestureTransactionRef, draftRef, activeTransformOverrideRef, setActiveTransformOverride]);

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
      // 临时变换与翻转经同一命令提交，画布和导出读取同一份状态。
      const applied = applyDraftCommand(
        updateTransform(selectedLocation.element.id, nextTransform, {
          textScale: pendingOverride?.textScale,
        })
      );
      if (!applied) return;

      gestureTransactionRef.current = null;
      activeTransformOverrideRef.current = undefined;
      setActiveTransformOverride(undefined);
    },
    [applyDraftCommand, draftRef, activeTransformOverrideRef, selectedElementIdRef, gestureTransactionRef, setActiveTransformOverride]
  );

  return {
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    flipSelectedElement,
  };
}
