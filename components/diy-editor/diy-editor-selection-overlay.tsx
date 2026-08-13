import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import type { DiyElement } from '@/features/diy-editor/types';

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
  onBeginGesture,
  onUpdateTransform,
  onFinishGesture,
  onDoubleTap,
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
    onSelectTransformMode,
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
      onSelectTransformMode,
    };
  }, [disabled, gestureScale, onBeginGesture, onFinishGesture, onUpdateTransform, onDoubleTap, onSelectTransformMode]);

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
        .minDistance(0)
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
        .onStart(() => {
          callbacksRef.current.onSelectTransformMode?.('rotate');
          rotateSnapshotRef.current = currentTransformRef.current;
          callbacksRef.current.onBeginGesture();
        })
        .onUpdate((event) => {
          throttledUpdateTransform({
            rotation: rotateSnapshotRef.current.rotation - event.translationX * 0.8,
          });
        })
        .onFinalize(() => {
          flushPendingUpdate();
          callbacksRef.current.onFinishGesture();
        }),
    [disabled, flushPendingUpdate, throttledUpdateTransform]
  );

  const elementDisplaySize = Math.min(
    element.transform.width * renderScale,
    element.transform.height * renderScale
  );
  const handleTouchSize = Math.min(32, Math.max(24, elementDisplaySize * 0.2));
  const handleSize = handleTouchSize;
  const selectionColor = 'rgba(28,28,30,0.5)';
  const handleStyle = {
    width: handleTouchSize,
    height: handleTouchSize,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    position: 'absolute' as const,
    zIndex: 10001,
    elevation: 10001,
  };

  return (
    <View
      collapsable={false}
      pointerEvents="box-none"
      style={{
          position: 'absolute',
          // 始终位于图片、MaskedView 和机型覆盖图之上，保证控制点和手势可用。
          zIndex: 10000,
          elevation: 10000,
          left: offsetX + element.transform.x * renderScale,
          top: offsetY + element.transform.y * renderScale,
          width: element.transform.width * renderScale,
          height: element.transform.height * renderScale,
          // 保留透明视觉，同时让原生手势系统把整个选中框识别为可命中区域。
          backgroundColor: 'rgba(0,0,0,0.001)',
          overflow: 'visible',
          transform: [
            { scaleX: element.transform.flipX ? -1 : 1 },
            { scaleY: element.transform.flipY ? -1 : 1 },
            { rotate: `${element.transform.rotation}deg` },
          ],
        }}>
        <GestureDetector gesture={rootGesture}>
          <View
            collapsable={false}
            pointerEvents="auto"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 10000,
              elevation: 10000,
              backgroundColor: 'rgba(0,0,0,0.001)',
            }}
          />
        </GestureDetector>

        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            inset: 0,
            flex: 1,
            backgroundColor: 'transparent',
            borderWidth: 2,
            borderColor: selectionColor,
            borderStyle: 'dashed',
            borderRadius: 8,
          }}
        />

        {onDelete ? (
          <Pressable
            onPress={onDelete}
            style={[
              handleStyle,
              {
                left: -handleTouchSize / 2,
                top: -handleTouchSize / 2,
              },
            ]}>
            <DiySelectionDeleteHandleIcon size={handleSize} />
          </Pressable>
        ) : null}

        <GestureDetector gesture={resizeGesture}>
          <Pressable
            collapsable={false}
            pointerEvents="auto"
            onTouchStart={() => onSelectTransformMode?.('scale')}
            style={[
              handleStyle,
              {
                right: -handleTouchSize / 2,
                top: -handleTouchSize / 2,
              },
            ]}>
            <DiySelectionResizeHandleIcon size={handleSize} />
          </Pressable>
        </GestureDetector>

        <GestureDetector gesture={rotateHandleGesture}>
          <Pressable
            collapsable={false}
            pointerEvents="auto"
            onTouchStart={() => onSelectTransformMode?.('rotate')}
            style={[
              handleStyle,
              {
                right: -handleTouchSize / 2,
                bottom: -handleTouchSize / 2,
              },
            ]}>
            <DiySelectionRotateHandleIcon size={handleSize} />
          </Pressable>
        </GestureDetector>
      </View>
  );
}
