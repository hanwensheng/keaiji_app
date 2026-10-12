import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Rect } from 'react-native-svg';

import type { DiyElement } from '@/features/diy/document/types';

import {
  DiySelectionDeleteHandleIcon,
  DiySelectionResizeHandleIcon,
  DiySelectionRotateHandleIcon,
} from './diy-editor-icons';

type DiyEditorSelectionOverlayProps = {
  /** 当前选中的元素。 */
  element: DiyElement;
  /** 元素绘制缩放系数。 */
  renderScale: number;
  /** 手势位移换算缩放系数。 */
  gestureScale: number;
  /** 选中框相对交互承载区的水平原点。 */
  offsetX?: number;
  /** 选中框相对交互承载区的垂直原点。 */
  offsetY?: number;
  /** 是否禁用拖拽。 */
  disabled?: boolean;
  /** 无选中时是否整体隐藏（节点保持挂载以保留 RNGH 热态，仅不参与点击/不显示）。 */
  hidden?: boolean;
  /** 手势开始时触发。 */
  onBeginGesture: () => void;
  /** 手势更新时触发。 */
  onUpdateTransform: (patch: Partial<DiyElement['transform']>) => void;
  /** 手势结束时触发。 */
  onFinishGesture: () => void;
  /** 双击当前选中对象时触发。 */
  onDoubleTap?: () => void;
  /** 单击当前选中文字时触发。 */
  onPressSelectedText?: () => void;
  /** 删除当前元素。 */
  onDelete?: () => void;
  /** 缩放/旋转控制点开始操作时同步底部工具模式。 */
  onSelectTransformMode?: (mode: 'scale' | 'rotate') => void;
};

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

const HANDLE_SIZE = 20;
const HANDLE_TOUCH_SIZE = 32;

function isProportionalResizeElement(element: DiyElement) {
  return element.type === 'image' || element.type === 'cutout' || element.type === 'sticker';
}

/**
 * 选中元素时的控制边框与操作手柄。
 * 使用 Gesture Handler 统一承接拖拽、双击、双指缩放/平移/旋转，以及控制手柄操作。
 */
export function DiyEditorSelectionOverlay({
  element,
  renderScale,
  gestureScale,
  offsetX = 0,
  offsetY = 0,
  disabled = false,
  hidden = false,
  onBeginGesture,
  onUpdateTransform,
  onFinishGesture,
  onDoubleTap,
  onPressSelectedText,
  onDelete,
  onSelectTransformMode,
}: DiyEditorSelectionOverlayProps) {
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

  // 节流控制：每 16ms (约 60fps) 最多更新一次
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
   * 节流更新函数：限制更新频率到 60fps。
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
    () =>
      Gesture.Pinch()
        .enabled(!disabled)
        .runOnJS(true)
        .onStart(() => {
          beginMultiTouchSession();
        })
        .onUpdate((event) => {
          multiTouchSessionRef.current.scaleRatio = event.scale;
          applyMultiTouchTransform();
        })
        .onFinalize(() => {
          finishMultiTouchSession();
        }),
    [applyMultiTouchTransform, beginMultiTouchSession, disabled, finishMultiTouchSession]
  );

  const rotationGesture = useMemo(
    () =>
      Gesture.Rotation()
        .enabled(!disabled)
        .runOnJS(true)
        .onStart(() => {
          beginMultiTouchSession();
        })
        .onUpdate((event) => {
          multiTouchSessionRef.current.rotationDelta = (event.rotation * 180) / Math.PI;
          applyMultiTouchTransform();
        })
        .onFinalize(() => {
          finishMultiTouchSession();
        }),
    [applyMultiTouchTransform, beginMultiTouchSession, disabled, finishMultiTouchSession]
  );

  const multiTouchPanGesture = useMemo(
    () =>
      Gesture.Pan()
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
        .onFinalize(() => {
          finishMultiTouchSession();
        }),
    [applyMultiTouchTransform, beginMultiTouchSession, disabled, finishMultiTouchSession]
  );

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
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
        .onFinalize(() => {
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        }),
    [disabled, flushPendingUpdate, throttledUpdateTransform]
  );

  const doubleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(Boolean(onDoubleTap) && !disabled)
        .numberOfTaps(2)
        .maxDistance(8)
        .runOnJS(true)
        .onEnd((_event, success) => {
          if (success) {
            callbacksRef.current.onDoubleTap?.();
          }
        }),
    [disabled, onDoubleTap]
  );

  const singleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(Boolean(onPressSelectedText) && !disabled)
        .numberOfTaps(1)
        .maxDistance(8)
        .runOnJS(true)
        .onEnd((_event, success) => {
          if (success) {
            callbacksRef.current.onPressSelectedText?.();
          }
        }),
    [disabled, onPressSelectedText]
  );

  const rootGesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Exclusive(doubleTapGesture, singleTapGesture, dragGesture),
        Gesture.Simultaneous(multiTouchPanGesture, pinchGesture, rotationGesture)
      ),
    [doubleTapGesture, dragGesture, multiTouchPanGesture, pinchGesture, rotationGesture, singleTapGesture]
  );

  const resizeGesture = useMemo(
    () =>
      Gesture.Pan()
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

          if (isProportionalResizeElement(element)) {
            const widthRatio = (snapshot.width + deltaX) / Math.max(snapshot.width, 1);
            const heightRatio = (snapshot.height - deltaY) / Math.max(snapshot.height, 1);
            const scaleRatio =
              Math.abs(deltaX) >= Math.abs(deltaY) ? widthRatio : heightRatio;
            const nextWidth = snapshot.width * scaleRatio;
            const nextHeight = snapshot.height * scaleRatio;

            throttledUpdateTransform({
              width: nextWidth,
              height: nextHeight,
              y: snapshot.y + snapshot.height - nextHeight,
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
        .onFinalize(() => {
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        }),
    [disabled, element, flushPendingUpdate, throttledUpdateTransform]
  );

  const rotateHandleGesture = useMemo(
    () =>
      Gesture.Pan()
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
        .onFinalize(() => {
          rotateAccumulatedDeltaRef.current = 0;
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        }),
    [disabled, flushPendingUpdate, renderScale, throttledUpdateTransform]
  );

  const selectionColor = 'rgba(28,28,30,0.5)';
  // Flip only mirrors the artwork inside its local bounds. The element bounds
  // themselves keep the persisted rotation and center, so the selection frame
  // must never reverse its angle for a single-axis flip.
  const selectionRotation = element.transform.rotation;
  const controlCounterRotation = [{ rotate: `${-selectionRotation}deg` }] as const;
  const handleStyle = {
    width: HANDLE_TOUCH_SIZE,
    height: HANDLE_TOUCH_SIZE,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    position: 'absolute' as const,
  };

  return (
    <GestureDetector gesture={rootGesture}>
      <View
        collapsable={false}
        pointerEvents={hidden ? 'none' : 'auto'}
        style={{
          position: 'absolute',
          left: offsetX + element.transform.x * renderScale,
          top: offsetY + element.transform.y * renderScale,
          width: element.transform.width * renderScale,
          height: element.transform.height * renderScale,
          overflow: 'visible',
          backgroundColor: 'rgba(0,0,0,0.001)',
          opacity: hidden ? 0 : 1,
          transform: [
            { rotate: `${selectionRotation}deg` },
          ],
        }}>
        <Svg
          pointerEvents="none"
          width="100%"
          height="100%"
          style={{
            position: 'absolute',
            inset: 0,
          }}>
          <Rect
            x={1}
            y={1}
            width={Math.max(element.transform.width * renderScale - 2, 0)}
            height={Math.max(element.transform.height * renderScale - 2, 0)}
            fill="none"
            stroke={selectionColor}
            strokeWidth={2}
            strokeDasharray="6 4"
          />
        </Svg>

        {onDelete ? (
          <Pressable
            collapsable={false}
            pointerEvents="auto"
            onPress={onDelete}
            style={[
              handleStyle,
              {
                left: -HANDLE_TOUCH_SIZE / 2,
                top: -HANDLE_TOUCH_SIZE / 2,
                transform: controlCounterRotation,
              },
            ]}>
            <DiySelectionDeleteHandleIcon size={HANDLE_SIZE} />
          </Pressable>
        ) : null}

        <GestureDetector gesture={resizeGesture}>
          <View
            collapsable={false}
            pointerEvents="auto"
            style={[
              handleStyle,
              {
                right: -HANDLE_TOUCH_SIZE / 2,
                top: -HANDLE_TOUCH_SIZE / 2,
                transform: controlCounterRotation,
              },
            ]}>
            <DiySelectionResizeHandleIcon size={HANDLE_SIZE} />
          </View>
        </GestureDetector>

        <GestureDetector gesture={rotateHandleGesture}>
          <View
            collapsable={false}
            pointerEvents="auto"
            style={[
              handleStyle,
              {
                right: -HANDLE_TOUCH_SIZE / 2,
                bottom: -HANDLE_TOUCH_SIZE / 2,
                transform: controlCounterRotation,
              },
            ]}>
            <DiySelectionRotateHandleIcon size={HANDLE_SIZE} />
          </View>
        </GestureDetector>
      </View>
    </GestureDetector>
  );
}
