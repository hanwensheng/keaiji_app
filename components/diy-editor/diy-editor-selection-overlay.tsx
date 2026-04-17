import { useCallback, useEffect, useMemo, useRef } from 'react';
import { PanResponder, Pressable, View, type GestureResponderEvent } from 'react-native';

import type { DiyElement } from '@/features/diy-editor/types';

function resolveTwoTouchesMetrics(event: GestureResponderEvent) {
  const touches = event.nativeEvent.touches;

  if (!touches || touches.length < 2) {
    return null;
  }

  const [firstTouch, secondTouch] = touches;
  const deltaX = secondTouch.pageX - firstTouch.pageX;
  const deltaY = secondTouch.pageY - firstTouch.pageY;

  return {
    distance: Math.sqrt(deltaX * deltaX + deltaY * deltaY),
    angle: (Math.atan2(deltaY, deltaX) * 180) / Math.PI,
    centerX: (firstTouch.pageX + secondTouch.pageX) / 2,
    centerY: (firstTouch.pageY + secondTouch.pageY) / 2,
  };
}

type DiyEditorSelectionOverlayProps = {
  /** 当前选中的元素。 */
  element: DiyElement;
  /** 元素绘制缩放系数。 */
  renderScale: number;
  /** 手势位移换算缩放系数。 */
  gestureScale: number;
  /** 是否禁用拖拽。 */
  disabled?: boolean;
  /** 手势开始时触发。 */
  onBeginGesture: () => void;
  /** 手势更新时触发。 */
  onUpdateTransform: (patch: Partial<DiyElement['transform']>) => void;
  /** 手势结束时触发。 */
  onFinishGesture: () => void;
  /** 双击当前选中对象时触发。 */
  onDoubleTap?: () => void;
};

/**
 * 选中元素时的控制边框与操作手柄。
 * 当前提供拖拽、右下角缩放、顶部旋转三种操作。
 */
export function DiyEditorSelectionOverlay({
  element,
  renderScale,
  gestureScale,
  disabled = false,
  onBeginGesture,
  onUpdateTransform,
  onFinishGesture,
  onDoubleTap,
}: DiyEditorSelectionOverlayProps) {
  const currentTransformRef = useRef(element.transform);
  const startTransformRef = useRef(element.transform);
  const callbacksRef = useRef({
    disabled,
    gestureScale,
    onBeginGesture,
    onUpdateTransform,
    onFinishGesture,
  });
  const dragActiveRef = useRef(false);
  const resizeActiveRef = useRef(false);
  const rotateActiveRef = useRef(false);
  const lastTapRef = useRef<{ timestamp: number } | null>(null);
  const pinchSnapshotRef = useRef<{
    elementCenterX: number;
    elementCenterY: number;
    width: number;
    height: number;
    rotation: number;
    distance: number;
    angle: number;
    touchCenterX: number;
    touchCenterY: number;
  } | null>(null);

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
    };
  }, [disabled, gestureScale, onBeginGesture, onFinishGesture, onUpdateTransform]);

  const handleTap = useCallback(() => {
    if (!onDoubleTap) {
      return;
    }

    const now = Date.now();
    const lastTap = lastTapRef.current;

    if (lastTap && now - lastTap.timestamp <= 280) {
      lastTapRef.current = null;
      onDoubleTap();
      return;
    }

    lastTapRef.current = { timestamp: now };
  }, [onDoubleTap]);

  const multiTouchResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: (event) =>
          !callbacksRef.current.disabled && (event.nativeEvent.touches?.length ?? 0) >= 2,
        onMoveShouldSetPanResponderCapture: (event) =>
          !callbacksRef.current.disabled && (event.nativeEvent.touches?.length ?? 0) >= 2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          const metrics = resolveTwoTouchesMetrics(event);

          if (!metrics) {
            return;
          }

          const currentTransform = currentTransformRef.current;
          pinchSnapshotRef.current = {
            elementCenterX: currentTransform.x + currentTransform.width / 2,
            elementCenterY: currentTransform.y + currentTransform.height / 2,
            width: currentTransform.width,
            height: currentTransform.height,
            rotation: currentTransform.rotation,
            distance: metrics.distance,
            angle: metrics.angle,
            touchCenterX: metrics.centerX,
            touchCenterY: metrics.centerY,
          };
          callbacksRef.current.onBeginGesture();
        },
        onPanResponderMove: (event) => {
          const metrics = resolveTwoTouchesMetrics(event);
          const snapshot = pinchSnapshotRef.current;

          if (!metrics || !snapshot) {
            return;
          }

          const scaleRatio = metrics.distance / Math.max(snapshot.distance, 1);
          const nextWidth = snapshot.width * scaleRatio;
          const nextHeight = snapshot.height * scaleRatio;
          const nextRotation = snapshot.rotation + (metrics.angle - snapshot.angle);
          const scaleValue = Math.max(callbacksRef.current.gestureScale, 0.0001);
          const nextCenterX =
            snapshot.elementCenterX + (metrics.centerX - snapshot.touchCenterX) / scaleValue;
          const nextCenterY =
            snapshot.elementCenterY + (metrics.centerY - snapshot.touchCenterY) / scaleValue;

          callbacksRef.current.onUpdateTransform({
            width: nextWidth,
            height: nextHeight,
            x: nextCenterX - nextWidth / 2,
            y: nextCenterY - nextHeight / 2,
            rotation: nextRotation,
          });
        },
        onPanResponderRelease: () => {
          if (pinchSnapshotRef.current) {
            callbacksRef.current.onFinishGesture();
          }
          pinchSnapshotRef.current = null;
        },
        onPanResponderTerminate: () => {
          if (pinchSnapshotRef.current) {
            callbacksRef.current.onFinishGesture();
          }
          pinchSnapshotRef.current = null;
        },
      }),
    []
  );

  const dragResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, gestureState) =>
          !callbacksRef.current.disabled &&
          (Math.abs(gestureState.dx) > 2 || Math.abs(gestureState.dy) > 2),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          startTransformRef.current = currentTransformRef.current;
          dragActiveRef.current = true;
          lastTapRef.current = null;
          callbacksRef.current.onBeginGesture();
        },
        onPanResponderMove: (_, gestureState) => {
          const scaleValue = Math.max(callbacksRef.current.gestureScale, 0.0001);
          callbacksRef.current.onUpdateTransform({
            x: startTransformRef.current.x + gestureState.dx / scaleValue,
            y: startTransformRef.current.y + gestureState.dy / scaleValue,
          });
        },
        onPanResponderRelease: (_, gestureState) => {
          if (dragActiveRef.current) {
            callbacksRef.current.onFinishGesture();
          }
          dragActiveRef.current = false;
        },
        onPanResponderTerminate: () => {
          if (dragActiveRef.current) {
            callbacksRef.current.onFinishGesture();
          }
          lastTapRef.current = null;
          dragActiveRef.current = false;
        },
      }),
    []
  );

  const resizeResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !callbacksRef.current.disabled,
        onMoveShouldSetPanResponder: () => !callbacksRef.current.disabled,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          startTransformRef.current = currentTransformRef.current;
          resizeActiveRef.current = true;
          callbacksRef.current.onBeginGesture();
        },
        onPanResponderMove: (_, gestureState) => {
          const scaleValue = Math.max(callbacksRef.current.gestureScale, 0.0001);
          callbacksRef.current.onUpdateTransform({
            width: startTransformRef.current.width + gestureState.dx / scaleValue,
            height: startTransformRef.current.height + gestureState.dy / scaleValue,
          });
        },
        onPanResponderRelease: () => {
          if (resizeActiveRef.current) {
            callbacksRef.current.onFinishGesture();
          }
          resizeActiveRef.current = false;
        },
        onPanResponderTerminate: () => {
          if (resizeActiveRef.current) {
            callbacksRef.current.onFinishGesture();
          }
          resizeActiveRef.current = false;
        },
      }),
    []
  );

  const rotateResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !callbacksRef.current.disabled,
        onMoveShouldSetPanResponder: () => !callbacksRef.current.disabled,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          startTransformRef.current = currentTransformRef.current;
          rotateActiveRef.current = true;
          callbacksRef.current.onBeginGesture();
        },
        onPanResponderMove: (_, gestureState) => {
          callbacksRef.current.onUpdateTransform({
            rotation: startTransformRef.current.rotation + gestureState.dx * 0.8,
          });
        },
        onPanResponderRelease: () => {
          if (rotateActiveRef.current) {
            callbacksRef.current.onFinishGesture();
          }
          rotateActiveRef.current = false;
        },
        onPanResponderTerminate: () => {
          if (rotateActiveRef.current) {
            callbacksRef.current.onFinishGesture();
          }
          rotateActiveRef.current = false;
        },
      }),
    []
  );

  const handleSize = 22;
  const knobStyle = {
    width: handleSize,
    height: handleSize,
    borderRadius: handleSize / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#222222',
    position: 'absolute' as const,
  };

  return (
    <View
      {...multiTouchResponder.panHandlers}
      style={{
        position: 'absolute',
        left: element.transform.x * renderScale,
        top: element.transform.y * renderScale,
        width: element.transform.width * renderScale,
        height: element.transform.height * renderScale,
        transform: [{ rotate: `${element.transform.rotation}deg` }],
      }}>
      <View
        {...dragResponder.panHandlers}
        style={{
          flex: 1,
          backgroundColor: 'transparent',
          borderWidth: 1.5,
          borderColor: '#1B77F2',
          borderStyle: 'dashed',
          borderRadius: 10,
        }}>
        <Pressable
          disabled={!onDoubleTap}
          onPress={handleTap}
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'transparent',
          }}
        />
      </View>

      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: '50%',
          marginLeft: -0.75,
          top: -10,
          width: 1.5,
          height: 10,
          backgroundColor: '#1B77F2',
        }}
      />

      <View
        pointerEvents="none"
        style={[
          knobStyle,
          {
            left: -handleSize / 2,
            top: -handleSize / 2,
            width: 12,
            height: 12,
            borderRadius: 6,
            borderColor: '#1B77F2',
          },
        ]}
      />

      <View
        pointerEvents="none"
        style={[
          knobStyle,
          {
            right: -handleSize / 2,
            top: -handleSize / 2,
            width: 12,
            height: 12,
            borderRadius: 6,
            borderColor: '#1B77F2',
          },
        ]}
      />

      <View
        {...rotateResponder.panHandlers}
        style={[
          knobStyle,
          {
            left: '50%',
            marginLeft: -handleSize / 2,
            top: -handleSize - 10,
          },
        ]}
      />

      <View
        pointerEvents="none"
        style={[
          knobStyle,
          {
            left: -handleSize / 2,
            bottom: -handleSize / 2,
            width: 12,
            height: 12,
            borderRadius: 6,
            borderColor: '#1B77F2',
          },
        ]}
      />

      <View
        {...resizeResponder.panHandlers}
        style={[
          knobStyle,
          {
            right: -handleSize / 2,
            bottom: -handleSize / 2,
          },
        ]}
      />
    </View>
  );
}
