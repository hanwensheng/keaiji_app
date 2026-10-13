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
  const { element, renderScale, offsetX = 0, offsetY = 0, hidden = false, onDelete } = props;
  const { rootGesture, resizeGesture, rotateHandleGesture } = useCanvasSelectionGestures(props);
  const selectionColor = 'rgba(28,28,30,0.5)';
  // 翻转只镜像内部内容，选中框始终使用草稿的正向旋转与中心；
  // 控制按钮反向旋转保持正常朝向，单轴翻转不能反转框的角度。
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
