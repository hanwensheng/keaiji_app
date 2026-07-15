import { memo } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import type { DiyElement } from '@/features/diy-editor/types';

type DiyCanvasElementProps = {
  /** 元素数据。 */
  element: DiyElement;
  /** 是否被选中。 */
  isSelected: boolean;
  /** 是否可交互。 */
  isInteractive: boolean;
  /** 渲染缩放系数。 */
  renderScale: number;
  /** 元素相对交互承载区的水平原点。 */
  offsetX?: number;
  /** 元素相对交互承载区的垂直原点。 */
  offsetY?: number;
  /** 图层透明度。 */
  layerOpacity: number;
  /** 资产 URI（仅图片/抠图元素需要）。 */
  assetUri?: string;
  /** 画布值缩放函数。 */
  scaleCanvasValue: (value: number) => number;
  /** 点击元素时触发。 */
  onPress: () => void;
  /** 是否关闭点击交互，仅用于辅助显示层。 */
  disablePress?: boolean;
  /** 导出贴图时忽略编辑态透明度，确保成品贴图始终 100% 不透明。 */
  ignoreOpacity?: boolean;
};

/**
 * 单个画布元素组件，使用 memo 优化避免不必要的重渲染。
 */
const DiyCanvasElementBase = ({
  element,
  isSelected,
  isInteractive,
  renderScale,
  offsetX = 0,
  offsetY = 0,
  layerOpacity,
  assetUri,
  scaleCanvasValue,
  onPress,
  disablePress = false,
  ignoreOpacity = false,
}: DiyCanvasElementProps) => {
  const elementOpacity = element.visible ? (ignoreOpacity ? 1 : element.opacity) : 0;
  const baseStyle = {
    position: 'absolute' as const,
    left: offsetX + element.transform.x * renderScale,
    top: offsetY + element.transform.y * renderScale,
    width: element.transform.width * renderScale,
    height: element.transform.height * renderScale,
    opacity: elementOpacity,
    transform: [
      { scaleX: element.transform.flipX ? -1 : 1 },
      { scaleY: element.transform.flipY ? -1 : 1 },
      { rotate: `${element.transform.rotation}deg` },
    ],
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };

  // 图片/抠图元素
  if (element.type === 'image' || element.type === 'cutout') {
    const imageSource = assetUri ? { uri: assetUri } : undefined;

    if (isSelected || disablePress) {
      return (
        <View
          key={element.id}
          pointerEvents={disablePress ? 'none' : 'auto'}
          style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
          {imageSource ? (
            <Image
              source={imageSource}
              fadeDuration={0}
              style={{
                width: '100%',
                height: '100%',
                borderRadius: scaleCanvasValue(10),
              }}
              resizeMode={element.contentMode}
            />
          ) : null}
        </View>
      );
    }

    return (
      <Pressable
        key={element.id}
        disabled={!element.visible || !isInteractive}
        onPress={onPress}
        style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
        {imageSource ? (
          <Image
            source={imageSource}
            fadeDuration={0}
            style={{
              width: '100%',
              height: '100%',
              borderRadius: scaleCanvasValue(10),
            }}
            resizeMode={element.contentMode}
          />
        ) : null}
      </Pressable>
    );
  }

  // 文字元素
  if (element.type === 'text') {
    const textStyle = {
      width: '100%' as const,
      fontSize: element.fontSize * renderScale,
      color: element.color,
      textAlign: element.align,
      fontFamily: element.fontFamily,
      fontWeight: element.fontWeight,
    };

    if (isSelected || disablePress) {
      return (
        <View
          key={element.id}
          pointerEvents={disablePress ? 'none' : 'auto'}
          style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
          <Text style={textStyle}>{element.text}</Text>
        </View>
      );
    }

    return (
      <Pressable
        key={element.id}
        disabled={!element.visible || !isInteractive}
        onPress={onPress}
        style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
        <Text style={textStyle}>{element.text}</Text>
      </Pressable>
    );
  }

  // 贴纸元素
  if (element.type === 'sticker') {
    if (!element.imageUri) {
      return null;
    }

    if (isSelected || disablePress) {
      return (
        <View
          key={element.id}
          pointerEvents={disablePress ? 'none' : 'auto'}
          style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
          <Image
            source={{ uri: element.imageUri }}
            fadeDuration={0}
            resizeMode="contain"
            style={{
              width: '100%',
              height: '100%',
            }}
          />
        </View>
      );
    }

    return (
      <Pressable
        key={element.id}
        disabled={!element.visible || !isInteractive}
        onPress={onPress}
        style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
        <Image
          source={{ uri: element.imageUri }}
          fadeDuration={0}
          resizeMode="contain"
          style={{
            width: '100%',
            height: '100%',
          }}
        />
      </Pressable>
    );
  }

  // 未知类型
  if (isSelected || disablePress) {
    return (
      <View
        key={element.id}
        pointerEvents={disablePress ? 'none' : 'auto'}
        style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
        <View />
      </View>
    );
  }

  return (
    <Pressable
      key={element.id}
      disabled={!element.visible || !isInteractive}
      onPress={onPress}
      style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
      <View />
    </Pressable>
  );
};

/**
 * 使用 memo 优化，只在关键 props 变化时才重新渲染。
 */
export const DiyCanvasElement = memo(DiyCanvasElementBase, (prev, next) => {
  // 自定义比较函数，只比较影响渲染的关键属性
  return (
    prev.element.id === next.element.id &&
    prev.element.transform.x === next.element.transform.x &&
    prev.element.transform.y === next.element.transform.y &&
    prev.element.transform.width === next.element.transform.width &&
    prev.element.transform.height === next.element.transform.height &&
    prev.element.transform.rotation === next.element.transform.rotation &&
    prev.element.transform.flipX === next.element.transform.flipX &&
    prev.element.transform.flipY === next.element.transform.flipY &&
    prev.element.opacity === next.element.opacity &&
    prev.element.visible === next.element.visible &&
    prev.isSelected === next.isSelected &&
    prev.isInteractive === next.isInteractive &&
    prev.renderScale === next.renderScale &&
    prev.offsetX === next.offsetX &&
    prev.offsetY === next.offsetY &&
    prev.layerOpacity === next.layerOpacity &&
    prev.disablePress === next.disablePress &&
    prev.ignoreOpacity === next.ignoreOpacity &&
    prev.assetUri === next.assetUri &&
    // 文字元素特有属性
    (prev.element.type !== 'text' ||
      (prev.element.type === 'text' &&
        next.element.type === 'text' &&
        prev.element.text === next.element.text &&
        prev.element.color === next.element.color &&
        prev.element.fontSize === next.element.fontSize &&
        prev.element.fontWeight === next.element.fontWeight &&
        prev.element.fontFamily === next.element.fontFamily &&
        prev.element.align === next.element.align)) &&
    // 贴纸元素特有属性
    (prev.element.type !== 'sticker' ||
      (prev.element.type === 'sticker' &&
        next.element.type === 'sticker' &&
        prev.element.imageUri === next.element.imageUri))
  );
});

DiyCanvasElement.displayName = 'DiyCanvasElement';
