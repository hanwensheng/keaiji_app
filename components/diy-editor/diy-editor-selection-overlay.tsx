import { useMemo, useRef } from 'react';
import { PanResponder, View, type GestureResponderEvent } from 'react-native';

import type { DiyElement } from '@/features/diy-editor/types';

type DiyEditorSelectionOverlayProps = {
  /** 当前选中的元素。 */
  element: DiyElement;
  /** 画布缩放系数。 */
  scale: number;
  /** 是否禁用拖拽。 */
  disabled?: boolean;
  /** 手势开始时触发。 */
  onBeginGesture: () => void;
  /** 手势更新时触发。 */
  onUpdateTransform: (patch: Partial<DiyElement['transform']>) => void;
  /** 手势结束时触发。 */
  onFinishGesture: () => void;
};

/**
 * 选中元素时的控制边框与操作手柄。
 * 当前提供拖拽、右下角缩放、顶部旋转三种操作。
 */
export function DiyEditorSelectionOverlay({
  element,
  scale,
  disabled = false,
  onBeginGesture,
  onUpdateTransform,
  onFinishGesture,
}: DiyEditorSelectionOverlayProps) {
  const startTransformRef = useRef(element.transform);
  const pinchSnapshotRef = useRef<{
    centerX: number;
    centerY: number;
    width: number;
    height: number;
    rotation: number;
    distance: number;
    angle: number;
  } | null>(null);

  /**
   * 提取双指触点信息。
   */
  const resolveTwoTouchesMetrics = (event: GestureResponderEvent) => {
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
    };
  };

  const multiTouchResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: (event) =>
          !disabled && (event.nativeEvent.touches?.length ?? 0) >= 2,
        onMoveShouldSetPanResponderCapture: (event) =>
          !disabled && (event.nativeEvent.touches?.length ?? 0) >= 2,
        onPanResponderGrant: (event) => {
          const metrics = resolveTwoTouchesMetrics(event);

          if (!metrics) {
            return;
          }

          startTransformRef.current = element.transform;
          pinchSnapshotRef.current = {
            centerX: element.transform.x + element.transform.width / 2,
            centerY: element.transform.y + element.transform.height / 2,
            width: element.transform.width,
            height: element.transform.height,
            rotation: element.transform.rotation,
            distance: metrics.distance,
            angle: metrics.angle,
          };
          onBeginGesture();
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

          onUpdateTransform({
            width: nextWidth,
            height: nextHeight,
            x: snapshot.centerX - nextWidth / 2,
            y: snapshot.centerY - nextHeight / 2,
            rotation: nextRotation,
          });
        },
        onPanResponderRelease: () => {
          pinchSnapshotRef.current = null;
          onFinishGesture();
        },
        onPanResponderTerminate: () => {
          pinchSnapshotRef.current = null;
          onFinishGesture();
        },
      }),
    [disabled, element.transform, onBeginGesture, onFinishGesture, onUpdateTransform]
  );

  const dragResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: () => {
          startTransformRef.current = element.transform;
          onBeginGesture();
        },
        onPanResponderMove: (_, gestureState) => {
          onUpdateTransform({
            x: startTransformRef.current.x + gestureState.dx / scale,
            y: startTransformRef.current.y + gestureState.dy / scale,
          });
        },
        onPanResponderRelease: onFinishGesture,
        onPanResponderTerminate: onFinishGesture,
      }),
    [disabled, element.transform, onBeginGesture, onFinishGesture, onUpdateTransform, scale]
  );

  const resizeResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: () => {
          startTransformRef.current = element.transform;
          onBeginGesture();
        },
        onPanResponderMove: (_, gestureState) => {
          onUpdateTransform({
            width: startTransformRef.current.width + gestureState.dx / scale,
            height: startTransformRef.current.height + gestureState.dy / scale,
          });
        },
        onPanResponderRelease: onFinishGesture,
        onPanResponderTerminate: onFinishGesture,
      }),
    [disabled, element.transform, onBeginGesture, onFinishGesture, onUpdateTransform, scale]
  );

  const rotateResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: () => {
          startTransformRef.current = element.transform;
          onBeginGesture();
        },
        onPanResponderMove: (_, gestureState) => {
          onUpdateTransform({
            rotation: startTransformRef.current.rotation + gestureState.dx * 0.8,
          });
        },
        onPanResponderRelease: onFinishGesture,
        onPanResponderTerminate: onFinishGesture,
      }),
    [disabled, element.transform, onBeginGesture, onFinishGesture, onUpdateTransform]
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
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: element.transform.x * scale,
        top: element.transform.y * scale,
        width: element.transform.width * scale,
        height: element.transform.height * scale,
        transform: [{ rotate: `${element.transform.rotation}deg` }],
      }}>
      <View
        {...dragResponder.panHandlers}
        style={{
          flex: 1,
          borderWidth: 1.5,
          borderColor: '#1B77F2',
          borderStyle: 'dashed',
          borderRadius: 10,
        }}
      />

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
