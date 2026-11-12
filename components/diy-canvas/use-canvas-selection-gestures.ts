import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Gesture, State } from 'react-native-gesture-handler';

import type { DiyElement } from '@/features/diy/document/types';
import type { DiyCanvasSelectionOverlayProps } from './selection-types';

type MultiTouchSnapshot = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};

type MultiTouchSession = {
  activeCount: number;
  snapshot: MultiTouchSnapshot | null;
  scaleRatio: number;
  translateX: number;
  translateY: number;
  rotationDelta: number;
};

// 触摸热区和旋转向量采用相同尺寸，必须与浮层手柄布局一致。
export const DIY_SELECTION_HANDLE_TOUCH_SIZE = 32;
const HANDLE_TOUCH_SIZE = DIY_SELECTION_HANDLE_TOUCH_SIZE;

/** 常驻浮层的唯一手势会话：临时更新通过页面回调提交，不直接写草稿。 */
export function useCanvasSelectionGestures({
  element, renderScale, gestureScale, disabled = false,
  onBeginGesture, onUpdateTransform, onFinishGesture,
  onDoubleTap, onPressSelectedText, onSelectTransformMode,
}: DiyCanvasSelectionOverlayProps) {
  // handler 通过 ref 读取最新回调；启用条件只依赖是否存在回调，
  // 避免父级渲染产生新函数时重建点击识别器。
  const hasDoubleTap = Boolean(onDoubleTap);
  const hasTextTap = Boolean(onPressSelectedText);
  // 缩放算法只依赖类型；位置/尺寸变化由手势开始时的 ref 快照读取。
  // 不依赖整个元素对象，避免每帧临时变换重建缩放 handler。
  const proportionalResize = element.type === 'image' || element.type === 'cutout';
  const currentTransformRef = useRef(element.transform);
  const callbacksRef = useRef({
    disabled,
    gestureScale,
    onBeginGesture,
    onUpdateTransform,
    onFinishGesture,
    onDoubleTap,
    onPressSelectedText,
    onSelectTransformMode,
  });
  const dragSnapshotRef = useRef(element.transform);
  const resizeSnapshotRef = useRef(element.transform);
  const rotateSnapshotRef = useRef(element.transform);
  const rotatePointerVectorRef = useRef({ x: 0, y: 0 });
  const rotateLastPointerAngleRef = useRef(0);
  const rotateAccumulatedDeltaRef = useRef(0);
  const multiTouchSessionRef = useRef<MultiTouchSession>({
    activeCount: 0,
    snapshot: null,
    scaleRatio: 1,
    translateX: 0,
    translateY: 0,
    rotationDelta: 0,
  });

  // 16ms 更新预算只限制 JS 回调频率，不代表真机能达到 60fps。
  // 结束时必须先 flush 最后一个 patch，再通知页面提交手势事务。
  const lastUpdateTimeRef = useRef(0);
  const pendingUpdateRef = useRef<Partial<DiyElement['transform']> | null>(null);

  useEffect(() => {
    currentTransformRef.current = element.transform;
  }, [element.transform]);

  useEffect(() => {
    callbacksRef.current = {
      disabled,
      gestureScale,
      onBeginGesture,
      onUpdateTransform,
      onFinishGesture,
      onDoubleTap,
      onPressSelectedText,
      onSelectTransformMode,
    };
  }, [disabled, gestureScale, onBeginGesture, onFinishGesture, onUpdateTransform, onDoubleTap, onPressSelectedText, onSelectTransformMode]);

  /**
   * 节流更新：16ms 内只保留最新 patch，手势结束时补交，避免丢失终点。
   */
  const throttledUpdateTransform = useCallback((patch: Partial<DiyElement['transform']>) => {
    const now = Date.now();
    const timeSinceLastUpdate = now - lastUpdateTimeRef.current;

    if (timeSinceLastUpdate >= 16) {
      // 距离上次更新超过 16ms，立即更新
      lastUpdateTimeRef.current = now;
      callbacksRef.current.onUpdateTransform(patch);
      pendingUpdateRef.current = null;
    } else {
      // 保存待更新的值，等待下次时机
      pendingUpdateRef.current = patch;
    }
  }, []);

  /**
   * 强制应用待更新的值（手势结束时调用）。
   */
  const flushPendingUpdate = useCallback(() => {
    if (pendingUpdateRef.current) {
      callbacksRef.current.onUpdateTransform(pendingUpdateRef.current);
      pendingUpdateRef.current = null;
    }
  }, []);

  /**
   * 以当前元素变换作为多指手势快照起点。
   */
  const beginMultiTouchSession = useCallback(() => {
    const session = multiTouchSessionRef.current;

    if (session.activeCount === 0) {
      session.snapshot = { ...currentTransformRef.current };
      session.scaleRatio = 1;
      session.translateX = 0;
      session.translateY = 0;
      session.rotationDelta = 0;
      callbacksRef.current.onBeginGesture();
    }

    session.activeCount += 1;
  }, []);

  /**
   * 根据多指手势累计状态统一计算元素变换，避免平移/缩放/旋转相互覆盖。
   */
  const applyMultiTouchTransform = useCallback(() => {
    const session = multiTouchSessionRef.current;
    const snapshot = session.snapshot;

    if (!snapshot) {
      return;
    }

    const scaleValue = Math.max(callbacksRef.current.gestureScale, 0.0001);
    const nextWidth = snapshot.width * session.scaleRatio;
    const nextHeight = snapshot.height * session.scaleRatio;
    const nextCenterX =
      snapshot.x + snapshot.width / 2 + session.translateX / scaleValue;
    const nextCenterY =
      snapshot.y + snapshot.height / 2 + session.translateY / scaleValue;

    throttledUpdateTransform({
      width: nextWidth,
      height: nextHeight,
      x: nextCenterX - nextWidth / 2,
      y: nextCenterY - nextHeight / 2,
      rotation: snapshot.rotation + session.rotationDelta,
    });
  }, [throttledUpdateTransform]);

  /**
   * 结束多指手势会话，最后一个子手势结束时再落一次 onFinishGesture。
   */
  const finishMultiTouchSession = useCallback(() => {
    const session = multiTouchSessionRef.current;

    if (session.activeCount > 0) {
      session.activeCount -= 1;
    }

    if (session.activeCount === 0 && session.snapshot) {
      flushPendingUpdate();
      session.snapshot = null;
      session.scaleRatio = 1;
      session.translateX = 0;
      session.translateY = 0;
      session.rotationDelta = 0;
      callbacksRef.current.onFinishGesture();
    }
  }, [flushPendingUpdate]);

  const pinchGesture = useMemo(
    () => {
      // Babel worklet 转换会复制闭包值；使用原生事件状态，不能用局部 started 跨回调保存状态。
      return Gesture.Pinch()
        .enabled(!disabled)
        .runOnJS(true)
        .onStart(() => {
          beginMultiTouchSession();
        })
        .onUpdate((event) => {
          multiTouchSessionRef.current.scaleRatio = event.scale;
          applyMultiTouchTransform();
        })
        .onFinalize((event) => {
          // 只有从 ACTIVE 退出才拥有事务；FAILED/CANCELLED 的候选识别器不能结束其他手势。
          if (event.oldState !== State.ACTIVE) return;
          finishMultiTouchSession();
        });
    },
    [applyMultiTouchTransform, beginMultiTouchSession, disabled, finishMultiTouchSession]
  );

  const rotationGesture = useMemo(
    () => {
      // Babel worklet 转换会复制闭包值；使用原生事件状态，不能用局部 started 跨回调保存状态。
      return Gesture.Rotation()
        .enabled(!disabled)
        .runOnJS(true)
        .onStart(() => {
          beginMultiTouchSession();
        })
        .onUpdate((event) => {
          multiTouchSessionRef.current.rotationDelta = (event.rotation * 180) / Math.PI;
          applyMultiTouchTransform();
        })
        .onFinalize((event) => {
          // 只有从 ACTIVE 退出才拥有事务；FAILED/CANCELLED 的候选识别器不能结束其他手势。
          if (event.oldState !== State.ACTIVE) return;
          finishMultiTouchSession();
        });
    },
    [applyMultiTouchTransform, beginMultiTouchSession, disabled, finishMultiTouchSession]
  );

  const multiTouchPanGesture = useMemo(
    () => {
      // Babel worklet 转换会复制闭包值；使用原生事件状态，不能用局部 started 跨回调保存状态。
      return Gesture.Pan()
        .enabled(!disabled)
        .minPointers(2)
        .maxPointers(2)
        .runOnJS(true)
        .onStart(() => {
          beginMultiTouchSession();
        })
        .onUpdate((event) => {
          multiTouchSessionRef.current.translateX = event.translationX;
          multiTouchSessionRef.current.translateY = event.translationY;
          applyMultiTouchTransform();
        })
        .onFinalize((event) => {
          // 只有从 ACTIVE 退出才拥有事务；FAILED/CANCELLED 的候选识别器不能结束其他手势。
          if (event.oldState !== State.ACTIVE) return;
          finishMultiTouchSession();
        });
    },
    [applyMultiTouchTransform, beginMultiTouchSession, disabled, finishMultiTouchSession]
  );

  const dragGesture = useMemo(
    () => {
      // Babel worklet 转换会复制闭包值；使用原生事件状态，不能用局部 started 跨回调保存状态。
      return Gesture.Pan()
        .enabled(!disabled)
        .maxPointers(1)
        .minDistance(2)
        .runOnJS(true)
        .onStart(() => {
          dragSnapshotRef.current = currentTransformRef.current;
          lastUpdateTimeRef.current = 0;
          callbacksRef.current.onBeginGesture();
        })
        .onUpdate((event) => {
          const scaleValue = Math.max(callbacksRef.current.gestureScale, 0.0001);
          throttledUpdateTransform({
            x: dragSnapshotRef.current.x + event.translationX / scaleValue,
            y: dragSnapshotRef.current.y + event.translationY / scaleValue,
          });
        })
        .onFinalize((event) => {
          // 只有从 ACTIVE 退出才拥有事务；FAILED/CANCELLED 的候选识别器不能结束其他手势。
          if (event.oldState !== State.ACTIVE) return;
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        });
    },
    [disabled, flushPendingUpdate, throttledUpdateTransform]
  );

  const doubleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(hasDoubleTap && !disabled)
        .numberOfTaps(2)
        .maxDistance(8)
        .runOnJS(true)
        .onEnd((_event, success) => {
          if (success) {
            callbacksRef.current.onDoubleTap?.();
          }
        }),
    [disabled, hasDoubleTap]
  );

  const singleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(hasTextTap && !disabled)
        .numberOfTaps(1)
        .maxDistance(8)
        .runOnJS(true)
        .onEnd((_event, success) => {
          if (success) {
            callbacksRef.current.onPressSelectedText?.();
          }
        }),
    [disabled, hasTextTap]
  );

  const rootGesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Exclusive(dragGesture, doubleTapGesture, singleTapGesture),
        Gesture.Simultaneous(multiTouchPanGesture, pinchGesture, rotationGesture)
      ),
    [doubleTapGesture, dragGesture, multiTouchPanGesture, pinchGesture, rotationGesture, singleTapGesture]
  );

  const resizeGesture = useMemo(
    () => {
      // Babel worklet 转换会复制闭包值；使用原生事件状态，不能用局部 started 跨回调保存状态。
      return Gesture.Pan()
        .enabled(!disabled)
        .minDistance(0)
        .runOnJS(true)
        .onStart(() => {
          callbacksRef.current.onSelectTransformMode?.('scale');
          resizeSnapshotRef.current = currentTransformRef.current;
          callbacksRef.current.onBeginGesture();
        })
        .onUpdate((event) => {
          const scaleValue = Math.max(callbacksRef.current.gestureScale, 0.0001);
          const snapshot = resizeSnapshotRef.current;
          const deltaX = event.translationX / scaleValue;
          const deltaY = event.translationY / scaleValue;

          if (proportionalResize) {
            // 把位移投影到图片的右上对角线，不在横/纵轴间切换公式。
            // 原来的“取位移较大轴”在 |dx|≈|dy| 时会从缩小突然切为放大。
            const radians = snapshot.rotation * Math.PI / 180;
            const cos = Math.cos(radians);
            const sin = Math.sin(radians);
            const localDeltaX = deltaX * cos + deltaY * sin;
            const localDeltaY = -deltaX * sin + deltaY * cos;
            const diagonalSquared = snapshot.width ** 2 + snapshot.height ** 2;
            const scaleRatio = 1 +
              (localDeltaX * snapshot.width - localDeltaY * snapshot.height) / diagonalSquared;
            const nextWidth = snapshot.width * scaleRatio;
            const nextHeight = snapshot.height * scaleRatio;
            // 以对侧左下角为固定点，旋转后仍保持同一锚点。
            const centerShiftX = ((nextWidth - snapshot.width) * cos + (nextHeight - snapshot.height) * sin) / 2;
            const centerShiftY = ((nextWidth - snapshot.width) * sin - (nextHeight - snapshot.height) * cos) / 2;

            throttledUpdateTransform({
              width: nextWidth,
              height: nextHeight,
              x: snapshot.x + (snapshot.width - nextWidth) / 2 + centerShiftX,
              y: snapshot.y + (snapshot.height - nextHeight) / 2 + centerShiftY,
            });
            return;
          }

          const nextHeight = snapshot.height - deltaY;
          throttledUpdateTransform({
            width: snapshot.width + deltaX,
            height: nextHeight,
            y: snapshot.y + snapshot.height - nextHeight,
          });
        })
        .onFinalize((event) => {
          // 只有从 ACTIVE 退出才拥有事务；FAILED/CANCELLED 的候选识别器不能结束其他手势。
          if (event.oldState !== State.ACTIVE) return;
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        });
    },
    [disabled, proportionalResize, flushPendingUpdate, throttledUpdateTransform]
  );

  const rotateHandleGesture = useMemo(
    () => {
      // Babel worklet 转换会复制闭包值；使用原生事件状态，不能用局部 started 跨回调保存状态。
      return Gesture.Pan()
        .enabled(!disabled)
        .minDistance(0)
        .runOnJS(true)
        .onStart((event) => {
          callbacksRef.current.onSelectTransformMode?.('rotate');
          rotateSnapshotRef.current = currentTransformRef.current;
          const snapshot = rotateSnapshotRef.current;
          const localPointerX =
            (snapshot.width * renderScale) / 2 + event.x - HANDLE_TOUCH_SIZE / 2;
          const localPointerY =
            (snapshot.height * renderScale) / 2 + event.y - HANDLE_TOUCH_SIZE / 2;
          const rotationRadians = (snapshot.rotation * Math.PI) / 180;
          const cosRotation = Math.cos(rotationRadians);
          const sinRotation = Math.sin(rotationRadians);
          const pointerVector = {
            x: localPointerX * cosRotation - localPointerY * sinRotation,
            y: localPointerX * sinRotation + localPointerY * cosRotation,
          };

          rotatePointerVectorRef.current = pointerVector;
          rotateLastPointerAngleRef.current = Math.atan2(pointerVector.y, pointerVector.x);
          rotateAccumulatedDeltaRef.current = 0;
          callbacksRef.current.onBeginGesture();
        })
        .onUpdate((event) => {
          const pointerVector = rotatePointerVectorRef.current;
          const currentX = pointerVector.x + event.translationX;
          const currentY = pointerVector.y + event.translationY;

          if (Math.hypot(currentX, currentY) < HANDLE_TOUCH_SIZE / 2) {
            return;
          }

          const currentAngle = Math.atan2(currentY, currentX);
          let angleDelta = currentAngle - rotateLastPointerAngleRef.current;
          if (angleDelta > Math.PI) {
            angleDelta -= Math.PI * 2;
          } else if (angleDelta < -Math.PI) {
            angleDelta += Math.PI * 2;
          }

          rotateLastPointerAngleRef.current = currentAngle;
          rotateAccumulatedDeltaRef.current += (angleDelta * 180) / Math.PI;

          throttledUpdateTransform({
            rotation: rotateSnapshotRef.current.rotation + rotateAccumulatedDeltaRef.current,
          });
        })
        .onFinalize((event) => {
          // 只有从 ACTIVE 退出才拥有事务；FAILED/CANCELLED 的候选识别器不能结束其他手势。
          if (event.oldState !== State.ACTIVE) return;
          rotateAccumulatedDeltaRef.current = 0;
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        });
    },
    [disabled, flushPendingUpdate, renderScale, throttledUpdateTransform]
  );

  return { rootGesture, resizeGesture, rotateHandleGesture };
}
