import { forwardRef } from 'react';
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
};

/**
 * DIY 编辑器主画布。
 * 这里同时渲染背景图层和前景图层，场景切换只影响“当前编辑对象”，不会隐藏另一层。
 */
export const DiyEditorCanvas = forwardRef<View, DiyEditorCanvasProps>(function DiyEditorCanvas(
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
  },
  ref
) {
  const { scaleSize } = useDesignScale();
  const canvasWidth = scaleSize(DIY_CANVAS_WIDTH);
  const canvasHeight = scaleSize(DIY_CANVAS_HEIGHT);
  const scale = canvasWidth / DIY_CANVAS_WIDTH;
  const outerRadius = scaleSize(40);
  const innerRadius = scaleSize(38);
  const cameraBlockWidth = scaleSize(198);
  const cameraBlockHeight = scaleSize(112);

  /**
   * 渲染单个画布元素。
   */
  const renderElement = (element: DiyElement) => {
    const baseStyle = {
      position: 'absolute' as const,
      left: element.transform.x * scale,
      top: element.transform.y * scale,
      width: element.transform.width * scale,
      height: element.transform.height * scale,
      opacity: element.visible ? element.opacity : 0,
      transform: [{ rotate: `${element.transform.rotation}deg` }],
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    };

    if (element.type === 'image' || element.type === 'cutout') {
      const assetUri = assetUriMap[element.assetId];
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
                borderRadius: scaleSize(10),
              }}
              resizeMode={element.contentMode}
            />
          ) : (
            <View
              style={{
                width: '100%',
                height: '100%',
                borderRadius: scaleSize(10),
                backgroundColor: '#E5E5E5',
              }}
            />
          )}
        </Pressable>
      );
    }

    if (element.type === 'text') {
      return (
        <Pressable
          key={element.id}
          disabled={!element.visible}
          onPress={() => onPressElement(element)}
          style={baseStyle}>
          <Text
            style={{
              width: '100%',
              fontSize: element.fontSize * scale,
              lineHeight: element.fontSize * scale * 1.25,
              color: element.color,
              textAlign: element.align,
              fontWeight: element.fontWeight,
            }}>
            {element.text}
          </Text>
        </Pressable>
      );
    }

    if (element.type === 'sticker') {
      return (
        <Pressable
          key={element.id}
          disabled={!element.visible}
          onPress={() => onPressElement(element)}
          style={baseStyle}>
          <Text
            style={{
              fontSize: element.fontSize * scale,
              lineHeight: element.fontSize * scale,
              color: element.color,
            }}>
            {element.label}
          </Text>
        </Pressable>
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
          inset: scaleSize(1),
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
            left: scaleSize(-1),
            top: scaleSize(-1),
            width: canvasWidth + scaleSize(2),
            height: canvasHeight + scaleSize(2),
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
          left: scaleSize(10),
          top: scaleSize(10),
          width: cameraBlockWidth,
          height: cameraBlockHeight,
          borderRadius: scaleSize(28),
          backgroundColor: '#DDDDDD',
          borderWidth: 1,
          borderColor: '#CCCCCC',
        }}
      />

      <View
        style={{
          position: 'absolute',
          left: scaleSize(18),
          top: scaleSize(18),
          width: scaleSize(44),
          height: scaleSize(44),
          borderRadius: scaleSize(22),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: scaleSize(18),
          top: scaleSize(66),
          width: scaleSize(44),
          height: scaleSize(44),
          borderRadius: scaleSize(22),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: scaleSize(74),
          top: scaleSize(38),
          width: scaleSize(44),
          height: scaleSize(44),
          borderRadius: scaleSize(22),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: scaleSize(20),
          top: scaleSize(20),
          width: scaleSize(18),
          height: scaleSize(18),
          borderRadius: scaleSize(9),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: scaleSize(20),
          top: scaleSize(80),
          width: scaleSize(18),
          height: scaleSize(18),
          borderRadius: scaleSize(9),
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#D0D0D0',
        }}>
      </View>

      <View
        style={{
          position: 'absolute',
          inset: 0,
          opacity: backgroundScene.backgroundOpacity,
        }}>
        {backgroundElements.map(renderElement)}
      </View>

      <View
        style={{
          position: 'absolute',
          inset: 0,
          opacity: foregroundScene.backgroundOpacity,
        }}>
        {foregroundElements.map(renderElement)}
      </View>

      {selectedElement && selectedElement.visible ? (
        <DiyEditorSelectionOverlay
          element={selectedElement}
          scale={scale}
          disabled={selectedElement.locked}
          onBeginGesture={onBeginGesture}
          onUpdateTransform={onUpdateTransform}
          onFinishGesture={onFinishGesture}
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
            opacity: 0.12,
          }}
        />
      </View>
    </View>
  );
});
