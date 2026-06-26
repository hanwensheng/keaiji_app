import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import type { DiyElement } from '@/features/diy-editor/types';

import { DiyDeleteIcon } from './diy-editor-icons';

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
  /** 删除当前元素。 */
  onDelete?: () => void;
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

/**
 * 选中元素时的控制边框与操作手柄。
 * 使用 Gesture Handler 统一承接拖拽、双击、双指缩放/平移/旋转，以及控制手柄操作。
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
  onDelete,
}: DiyEditorSelectionOverlayProps) {
  const currentTransformRef = useRef(element.transform);
  const callbacksRef = useRef({
    disabled,
    gestureScale,
    onBeginGesture,
    onUpdateTransform,
    onFinishGesture,
    onDoubleTap,
  });
  const dragSnapshotRef = useRef(element.transform);
  const resizeSnapshotRef = useRef(element.transform);
  const rotateSnapshotRef = useRef(element.transform);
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
    };
  }, [disabled, gestureScale, onBeginGesture, onFinishGesture, onUpdateTransform, onDoubleTap]);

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
          const session = multiTouchSessionRef.current;
          session.translateX = event.translationX;
          session.translateY = event.translationY;
          applyMultiTouchTransform();
        })
        .onFinalize(() => {
          finishMultiTouchSession();
        }),
    [applyMultiTouchTransform, beginMultiTouchSession, disabled, finishMultiTouchSession]
  );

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

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .maxPointers(1)
        .minDistance(2)
        .runOnJS(true)
        .onStart(() => {
          dragSnapshotRef.current = currentTransformRef.current;
          lastUpdateTimeRef.current = 0; // 重置节流计时器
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
          flushPendingUpdate(); // 确保最后一次更新被应用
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

  const rootGesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Exclusive(doubleTapGesture, dragGesture),
        Gesture.Simultaneous(multiTouchPanGesture, pinchGesture, rotationGesture)
      ),
    [doubleTapGesture, dragGesture, multiTouchPanGesture, pinchGesture, rotationGesture]
  );

  const resizeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .minDistance(0)
        .runOnJS(true)
        .onStart(() => {
          resizeSnapshotRef.current = currentTransformRef.current;
          callbacksRef.current.onBeginGesture();
        })
        .onUpdate((event) => {
          const scaleValue = Math.max(callbacksRef.current.gestureScale, 0.0001);
          throttledUpdateTransform({
            width: resizeSnapshotRef.current.width + event.translationX / scaleValue,
            height: resizeSnapshotRef.current.height + event.translationY / scaleValue,
          });
        })
        .onFinalize(() => {
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        }),
    [disabled, flushPendingUpdate, throttledUpdateTransform]
  );

  const rotateHandleGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .minDistance(0)
        .runOnJS(true)
        .onStart(() => {
          rotateSnapshotRef.current = currentTransformRef.current;
          callbacksRef.current.onBeginGesture();
        })
        .onUpdate((event) => {
          throttledUpdateTransform({
            rotation: rotateSnapshotRef.current.rotation + event.translationX * 0.8,
          });
        })
        .onFinalize(() => {
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        }),
    [disabled, flushPendingUpdate, throttledUpdateTransform]
  );

  const handleSize = 22;
  const deleteHandleSize = 28;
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
    <GestureDetector gesture={rootGesture}>
      <View
        style={{
          position: 'absolute',
          left: element.transform.x * renderScale,
          top: element.transform.y * renderScale,
          width: element.transform.width * renderScale,
          height: element.transform.height * renderScale,
          transform: [{ rotate: `${element.transform.rotation}deg` }],
        }}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'transparent',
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

        {onDelete ? (
          <Pressable
            onPress={onDelete}
            style={{
              position: 'absolute',
              right: -deleteHandleSize / 2,
              top: -deleteHandleSize / 2,
              width: deleteHandleSize,
              height: deleteHandleSize,
              borderRadius: deleteHandleSize / 2,
              backgroundColor: '#FF5A5F',
              borderWidth: 2,
              borderColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyDeleteIcon size={16} color="#FFFFFF" />
          </Pressable>
        ) : null}

        <GestureDetector gesture={rotateHandleGesture}>
          <View
            style={[
              knobStyle,
              {
                left: '50%',
                marginLeft: -handleSize / 2,
                top: -handleSize - 10,
              },
            ]}
          />
        </GestureDetector>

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

        <GestureDetector gesture={resizeGesture}>
          <View
            style={[
              knobStyle,
              {
                right: -handleSize / 2,
                bottom: -handleSize / 2,
              },
            ]}
          />
        </GestureDetector>
      </View>
    </GestureDetector>
  );
}
