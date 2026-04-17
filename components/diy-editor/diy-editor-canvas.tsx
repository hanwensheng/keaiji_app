import { forwardRef, memo } from 'react';
import { Image, Pressable, Text, type ImageSourcePropType, View } from 'react-native';

import type { DiyElement, DiyScene } from '@/features/diy-editor/types';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy-editor/constants';
import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyEditorSelectionOverlay } from './diy-editor-selection-overlay';

const PHONE_CASE_IMAGE = require('@/assets/images/default-phone.png');

type DiyEditorCanvasProps = {
  /** 上一步效果/材质链路传入的手机壳预览图。 */
  casePreviewSource?: ImageSourcePropType;
  /** 背景场景。 */
  backgroundScene: DiyScene;
  /** 前景场景。 */
  foregroundScene: DiyScene;
  /** 当前选中的元素。 */
  selectedElement?: DiyElement;
  /** 资产 ID 到本地 URI 的映射。 */
  assetUriMap: Record<string, string>;
  /** 点击元素时触发。 */
  onPressElement: (element: DiyElement) => void;
  /** 点击空白区域时触发。 */
  onPressEmpty: () => void;
  /** 元素操作开始。 */
  onBeginGesture: () => void;
  /** 元素变换更新。 */
  onUpdateTransform: (patch: Partial<DiyElement['transform']>) => void;
  /** 元素操作结束。 */
  onFinishGesture: () => void;
  /** 双击当前选中的文字元素时触发。 */
  onDoubleTapSelectedText?: () => void;
  /** 画布视口缩放系数，用于把手势位移换算回逻辑坐标。 */
  viewportScale?: number;
  /** 视觉显示缩放，仅影响画布在页面里的展示大小。 */
  displayScale?: number;
};

/**
 * DIY 编辑器主画布。
 * 这里同时渲染背景图层和前景图层，场景切换只影响“当前编辑对象”，不会隐藏另一层。
 */
const DiyEditorCanvasBase = forwardRef<View, DiyEditorCanvasProps>(function DiyEditorCanvas(
  {
    casePreviewSource,
    backgroundScene,
    foregroundScene,
    selectedElement,
    assetUriMap,
    onPressElement,
    onPressEmpty,
    onBeginGesture,
    onUpdateTransform,
    onFinishGesture,
    onDoubleTapSelectedText,
    viewportScale = 1,
    displayScale = 1,
  },
  ref
) {
  const { scaleSize } = useDesignScale();
  const canvasWidth = scaleSize(DIY_CANVAS_WIDTH) * displayScale;
  const canvasHeight = scaleSize(DIY_CANVAS_HEIGHT) * displayScale;
  const renderScale = canvasWidth / DIY_CANVAS_WIDTH;
  const interactionScale = renderScale * viewportScale;
  const scaleCanvasValue = (value: number) => scaleSize(value) * displayScale;
  const outerRadius = scaleCanvasValue(40);
  const innerRadius = scaleCanvasValue(38);
  const cameraBlockWidth = scaleCanvasValue(198);
  const cameraBlockHeight = scaleCanvasValue(112);
  const backgroundTemplateOpacity = backgroundScene.backgroundOpacity;
  const foregroundTemplateOpacity = foregroundScene.backgroundOpacity * 0.12;

  /**
   * 渲染单个画布元素。
   */
  const renderElement = (element: DiyElement) => {
    const isSelected = selectedElement?.id === element.id;
    const baseStyle = {
      position: 'absolute' as const,
      left: element.transform.x * renderScale,
      top: element.transform.y * renderScale,
      width: element.transform.width * renderScale,
      height: element.transform.height * renderScale,
      opacity: element.visible ? element.opacity : 0,
      transform: [
        { scaleX: element.transform.flipX ? -1 : 1 },
        { scaleY: element.transform.flipY ? -1 : 1 },
        { rotate: `${element.transform.rotation}deg` },
      ],
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    };

    if (element.type === 'image' || element.type === 'cutout') {
      const assetUri = assetUriMap[element.assetId];

      if (isSelected) {
        return (
          <View key={element.id} style={baseStyle}>
            {assetUri ? (
              <Image
                source={{ uri: assetUri }}
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: scaleCanvasValue(10),
                }}
                resizeMode={element.contentMode}
              />
            ) : (
              <View
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: scaleCanvasValue(10),
                  backgroundColor: '#E5E5E5',
                }}
              />
            )}
          </View>
        );
      }

      return (
        <Pressable
          key={element.id}
          disabled={!element.visible}
          onPress={() => onPressElement(element)}
          style={baseStyle}>
          {assetUri ? (
            <Image
              source={{ uri: assetUri }}
              style={{
                width: '100%',
                height: '100%',
                borderRadius: scaleCanvasValue(10),
              }}
              resizeMode={element.contentMode}
            />
          ) : (
            <View
              style={{
                width: '100%',
                height: '100%',
                borderRadius: scaleCanvasValue(10),
                backgroundColor: '#E5E5E5',
              }}
            />
          )}
        </Pressable>
      );
    }

    if (element.type === 'text') {
      if (isSelected) {
        return (
          <View key={element.id} style={baseStyle}>
            <Text
              style={{
                width: '100%',
                fontSize: element.fontSize * renderScale,
                lineHeight: element.fontSize * renderScale * 1.25,
                color: element.color,
                textAlign: element.align,
                fontFamily: element.fontFamily,
                fontWeight: element.fontWeight,
              }}>
              {element.text}
            </Text>
          </View>
        );
      }

      return (
        <Pressable
          key={element.id}
          disabled={!element.visible}
          onPress={() => onPressElement(element)}
          style={baseStyle}>
          <Text
            style={{
              width: '100%',
              fontSize: element.fontSize * renderScale,
              lineHeight: element.fontSize * renderScale * 1.25,
              color: element.color,
              textAlign: element.align,
              fontFamily: element.fontFamily,
              fontWeight: element.fontWeight,
            }}>
            {element.text}
          </Text>
        </Pressable>
      );
    }

    if (element.type === 'sticker') {
      if (isSelected) {
        return (
          <View key={element.id} style={baseStyle}>
            <Text
              style={{
                fontSize: element.fontSize * renderScale,
                lineHeight: element.fontSize * renderScale,
                color: element.color,
              }}>
              {element.label}
            </Text>
          </View>
        );
      }

      return (
        <Pressable
          key={element.id}
          disabled={!element.visible}
          onPress={() => onPressElement(element)}
          style={baseStyle}>
          <Text
            style={{
              fontSize: element.fontSize * renderScale,
              lineHeight: element.fontSize * renderScale,
              color: element.color,
            }}>
            {element.label}
          </Text>
        </Pressable>
      );
    }

    if (isSelected) {
      return (
        <View key={element.id} style={baseStyle}>
          <View />
        </View>
      );
    }

    return (
      <Pressable
        key={element.id}
        disabled={!element.visible}
        onPress={() => onPressElement(element)}
        style={baseStyle}>
        <View />
      </Pressable>
    );
  };

  const backgroundElements = backgroundScene.elements
    .filter((item) => item.visible)
    .sort((left, right) => left.zIndex - right.zIndex);
  const foregroundElements = foregroundScene.elements
    .filter((item) => item.visible)
    .sort((left, right) => left.zIndex - right.zIndex);

  return (
    <View
      ref={ref}
      style={{
        width: canvasWidth,
        height: canvasHeight,
        borderRadius: outerRadius,
        backgroundColor: '#DDDDDD',
        borderWidth: 1,
        borderColor: '#CCCCCC',
        overflow: 'hidden',
      }}>
      <View
        style={{
          position: 'absolute',
          inset: scaleCanvasValue(1),
          borderRadius: innerRadius,
          backgroundColor: 'rgba(255,255,255,0.6)',
        }}
      />

      <View
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: innerRadius,
          backgroundColor: '#FFFFFF',
        }}
      />

      {casePreviewSource ? (
        <Image
          source={casePreviewSource}
          resizeMode="contain"
          style={{
            position: 'absolute',
            left: scaleCanvasValue(-1),
            top: scaleCanvasValue(-1),
            width: canvasWidth + scaleCanvasValue(2),
            height: canvasHeight + scaleCanvasValue(2),
            opacity: backgroundTemplateOpacity,
          }}
        />
      ) : null}

      <Pressable
        onPress={onPressEmpty}
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: 'transparent',
        }}
      />

      <View
        style={{
          position: 'absolute',
          left: scaleCanvasValue(10),
          top: scaleCanvasValue(10),
          width: cameraBlockWidth,
          height: cameraBlockHeight,
          borderRadius: scaleCanvasValue(28),
          backgroundColor: '#DDDDDD',
          borderWidth: 1,
          borderColor: '#CCCCCC',
        }}
      />

      <View
        style={{
          position: 'absolute',
          left: scaleCanvasValue(18),
          top: scaleCanvasValue(18),
          width: scaleCanvasValue(44),
          height: scaleCanvasValue(44),
          borderRadius: scaleCanvasValue(22),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: scaleCanvasValue(18),
          top: scaleCanvasValue(66),
          width: scaleCanvasValue(44),
          height: scaleCanvasValue(44),
          borderRadius: scaleCanvasValue(22),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: scaleCanvasValue(74),
          top: scaleCanvasValue(38),
          width: scaleCanvasValue(44),
          height: scaleCanvasValue(44),
          borderRadius: scaleCanvasValue(22),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: scaleCanvasValue(20),
          top: scaleCanvasValue(20),
          width: scaleCanvasValue(18),
          height: scaleCanvasValue(18),
          borderRadius: scaleCanvasValue(9),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: scaleCanvasValue(20),
          top: scaleCanvasValue(80),
          width: scaleCanvasValue(18),
          height: scaleCanvasValue(18),
          borderRadius: scaleCanvasValue(9),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}>
      </View>

      <View
        style={{
          position: 'absolute',
          inset: 0,
        }}>
        {backgroundElements.map(renderElement)}
      </View>

      <View
        style={{
          position: 'absolute',
          inset: 0,
        }}>
        {foregroundElements.map(renderElement)}
      </View>

      {selectedElement && selectedElement.visible ? (
        <DiyEditorSelectionOverlay
          element={selectedElement}
          renderScale={renderScale}
          gestureScale={interactionScale}
          disabled={selectedElement.locked}
          onBeginGesture={onBeginGesture}
          onUpdateTransform={onUpdateTransform}
          onFinishGesture={onFinishGesture}
          onDoubleTap={
            selectedElement.type === 'text' ? onDoubleTapSelectedText : undefined
          }
        />
      ) : null}

      <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
        <Image
          source={PHONE_CASE_IMAGE}
          resizeMode="cover"
          style={{
            position: 'absolute',
            inset: 0,
            width: canvasWidth,
            height: canvasHeight,
            opacity: foregroundTemplateOpacity,
          }}
        />
      </View>
    </View>
  );
});

DiyEditorCanvasBase.displayName = 'DiyEditorCanvas';

export const DiyEditorCanvas = memo(DiyEditorCanvasBase);
