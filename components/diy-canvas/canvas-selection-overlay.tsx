import { Pressable, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Svg, { Rect } from 'react-native-svg';

import {
  DiySelectionDeleteHandleIcon,
  DiySelectionResizeHandleIcon,
  DiySelectionRotateHandleIcon,
} from '@/components/diy-editor/diy-editor-icons';
import type { DiyCanvasSelectionOverlayProps } from './selection-types';
import { DIY_SELECTION_HANDLE_TOUCH_SIZE, useCanvasSelectionGestures } from './use-canvas-selection-gestures';

const HANDLE_SIZE = 20;
const HANDLE_TOUCH_SIZE = DIY_SELECTION_HANDLE_TOUCH_SIZE;

/** 选中框与手柄的纯布局边界；失焦隐藏时保留原生节点和手势会话。 */
export function DiyEditorSelectionOverlay(props: DiyCanvasSelectionOverlayProps) {
  const { element, renderScale, offsetX = 0, offsetY = 0, hidden = false, onDelete,
    bodyZIndex = 0, controlsZIndex = bodyZIndex + 1 } = props;
  const { rootGesture, resizeGesture, rotateHandleGesture } = useCanvasSelectionGestures(props);
  const selectionColor = 'rgba(28,28,30,0.5)';
  // 翻转只镜像内部内容，选中框始终使用草稿的正向旋转与中心；
  // 操作手柄单独按角点定位并保持正常朝向，单轴翻转不能反转框的角度。
  const selectionRotation = element.transform.rotation;
  const width = element.transform.width * renderScale;
  const height = element.transform.height * renderScale;
  const radians = selectionRotation * Math.PI / 180;
  // 手柄脱离主体后按同一旋转中心换算到视口坐标，图标自身始终正向。
  const handlePosition = (x: number, y: number) => {
    const dx = x - width / 2;
    const dy = y - height / 2;
    return {
      left: offsetX + element.transform.x * renderScale + width / 2 +
        dx * Math.cos(radians) - dy * Math.sin(radians) - HANDLE_TOUCH_SIZE / 2,
      top: offsetY + element.transform.y * renderScale + height / 2 +
        dx * Math.sin(radians) + dy * Math.cos(radians) - HANDLE_TOUCH_SIZE / 2,
    };
  };
  const handleStyle = {
    width: HANDLE_TOUCH_SIZE,
    height: HANDLE_TOUCH_SIZE,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    position: 'absolute' as const,
  };

  return (
    <>
      <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0, zIndex: bodyZIndex }}>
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
          </View>
        </GestureDetector>
      </View>
      {/* 仅手柄热区优先响应，其他位置穿透，保留点击上层素材切换选中的能力。 */}
      <View
        pointerEvents={hidden ? 'none' : 'box-none'}
        style={{ position: 'absolute', inset: 0, zIndex: controlsZIndex, opacity: hidden ? 0 : 1 }}>
        {onDelete ? (
          <Pressable
            collapsable={false}
            pointerEvents="auto"
            accessibilityRole="button"
            accessibilityLabel="删除选中图层"
            onPress={onDelete}
            style={[
              handleStyle,
              handlePosition(0, 0),
            ]}>
            <DiySelectionDeleteHandleIcon size={HANDLE_SIZE} />
          </Pressable>
        ) : null}

        <GestureDetector gesture={resizeGesture}>
          <View
            collapsable={false}
            pointerEvents="auto"
            accessibilityLabel="缩放选中图层"
            style={[
              handleStyle,
              handlePosition(width, 0),
            ]}>
            <DiySelectionResizeHandleIcon size={HANDLE_SIZE} />
          </View>
        </GestureDetector>

        <GestureDetector gesture={rotateHandleGesture}>
          <View
            collapsable={false}
            pointerEvents="auto"
            accessibilityLabel="旋转选中图层"
            style={[
              handleStyle,
              handlePosition(width, height),
            ]}>
            <DiySelectionRotateHandleIcon size={HANDLE_SIZE} />
          </View>
        </GestureDetector>
      </View>
    </>
  );
}
