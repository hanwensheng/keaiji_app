import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg from 'react-native-svg';

import type { DiyElement } from '@/features/diy/document/types';
import { getDiyRenderedFontWeight, isRemoteDiyVariableFont } from '@/features/diy/font/variation';

import { DiyCutoutOutline } from '@/components/diy-canvas/cutout-outline';
import { DiyVariableFontText } from '@/components/diy-canvas/variable-font-text';
import { CanvasReadyImage } from './canvas-ready-image';
import { DiyCanvasSvgElement } from './canvas-svg-element';
import { getCanvasImageNodeKey, getCanvasOutlineNodeKey, type CanvasNodeStateChange } from './use-canvas-node-readiness';

type DiyCanvasElementProps = {
  /** 元素数据。 */
  element: DiyElement;
  /** 是否被选中。 */
  isSelected: boolean;
  /** 是否可交互。 */
  isInteractive: boolean;
  /** 渲染缩放系数。 */
  renderScale: number;
  /** 元素垂直方向渲染缩放系数,导出画布线稿图与逻辑画布比例不一致时独立提供。 */
  renderScaleY?: number;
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
  /** iOS 静态字体测得内容宽度后通知画布所有者，单位为逻辑画布坐标。 */
  onTextContentWidthChange?: (elementId: string, width: number) => void;
  onOutlineReady?: (uri: string) => void;
  onNodeState?: CanvasNodeStateChange;
};

/**
 * RN 原图绘制元素，供高清导出与未裁剪显示使用；不读取 SVG 预览变体。
 * 外层保持正向旋转，内层镜像内容；X/Y 独立比例保留导出坐标契约。
 */
const DiyCanvasElementBase = ({
  element,
  isSelected,
  isInteractive,
  renderScale,
  renderScaleY,
  offsetX = 0,
  offsetY = 0,
  layerOpacity,
  assetUri,
  scaleCanvasValue,
  onPress,
  disablePress = false,
  ignoreOpacity = false,
  onTextContentWidthChange,
  onOutlineReady,
  onNodeState,
}: DiyCanvasElementProps) => {
  const elementOpacity = element.visible ? (ignoreOpacity ? 1 : element.opacity) : 0;
  const pressDisabled = disablePress || isSelected || !element.visible || !isInteractive;
  // disabled 的 Pressable 仍参与原生命中；非活动场景和已选元素必须穿透，
  // 让常驻选中浮层承接双端拖动、缩放与旋转，不能只设置 disabled。
  const pointerEvents = disablePress || isSelected || !isInteractive ? 'none' : 'auto';
  const elementScaleY = renderScaleY ?? renderScale;
  const baseStyle = {
    position: 'absolute' as const,
    left: offsetX + element.transform.x * renderScale,
    top: offsetY + element.transform.y * elementScaleY,
    width: element.transform.width * renderScale,
    height: element.transform.height * elementScaleY,
    transform: [{ rotate: `${element.transform.rotation}deg` }],
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
  const contentStyle = {
    width: '100%' as const,
    height: '100%' as const,
    transform: [
      { scaleX: element.transform.flipX ? -1 : 1 },
      { scaleY: element.transform.flipY ? -1 : 1 },
    ],
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };

  // 图片/抠图元素
  if (element.type === 'image' || element.type === 'cutout') {
    const imageSource = assetUri ? { uri: assetUri } : undefined;
    // 先按逻辑宽高比适配图片/轮廓，再整体映射至导出比例，与 SVG viewBox 一致。
    // 若先拉伸容器再 contain，图片会新增留白并露出更多某一侧的边框。
    const imageContentStyle = {
      ...contentStyle,
      height: element.transform.height * renderScale,
      transform: [
        { scaleX: element.transform.flipX ? -1 : 1 },
        { scaleY: (element.transform.flipY ? -1 : 1) * elementScaleY / renderScale },
      ],
    };
    // 草稿粗细是逻辑画布单位，RN 原生 Image 分支必须换算为当前实际渲染像素。
    const outlineWidth = Math.max(0, element.outlineWidth ?? 0) * renderScale;
    const showOutline = Boolean(imageSource && outlineWidth > 0 && element.outlineColor);

    return (
      <Pressable
        disabled={pressDisabled}
        pointerEvents={pointerEvents}
        onPress={onPress}
        style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
        <View pointerEvents="none" style={imageContentStyle}>
          {showOutline && element.type === 'image' ? (
            // 普通图片没有透明 alpha 轮廓，因此保持可预期的矩形边框。
            <View
              style={{
                position: 'absolute',
                // SVG 矩形 stroke 的内缘位于图片边界；RN border 向内绘制，需外扩完整宽度。
                inset: -outlineWidth,
                borderWidth: outlineWidth,
                borderColor: element.outlineColor,
                // Fabric iOS 非裁剪边框会拉伸边框位图，离屏截图可能把半透明色带拉进内部。
                // 此节点仅绘制边框、没有子节点；裁剪让 iOS 用原生实线边框，不裁剪兄弟图片。
                overflow: 'hidden',
              }}
            />
          ) : null}
          {showOutline && element.type === 'cutout' ? (
            // 路径先绘制、原 PNG 后绘制，只保留 alpha 外侧和孔洞内侧的描边。
            <DiyCutoutOutline
              uri={assetUri}
              width={element.transform.width * renderScale}
              height={element.transform.height * renderScale}
              outlineWidth={outlineWidth}
              color={element.outlineColor!}
              contentMode={element.contentMode}
              onReady={onOutlineReady}
              nodeKey={getCanvasOutlineNodeKey(element, assetUri)}
              onNodeState={onNodeState}
            />
          ) : null}
          {imageSource ? (
            <CanvasReadyImage
              nodeKey={getCanvasImageNodeKey(element, assetUri)}
              onNodeState={onNodeState}
              source={imageSource}
              fadeDuration={0}
              style={{
                width: '100%',
                height: '100%',
              }}
              resizeMode={element.contentMode}
            />
          ) : null}
        </View>
      </Pressable>
    );
  }

  // 文字元素
  if (element.type === 'text') {
    const textWidth = element.transform.width * renderScale;
    const textHeight = element.transform.height * elementScaleY;
    const renderFontSize = element.fontSize * (element.textScale ?? 1);
    const textStyle = {
      width: '100%' as const,
      fontSize: renderFontSize * renderScale,
      lineHeight: renderFontSize * renderScale * 1.2,
      color: element.color,
      textAlign: element.align,
      textAlignVertical: 'center' as const,
      includeFontPadding: false,
      fontFamily: element.fontFamily,
      fontWeight: getDiyRenderedFontWeight(element.fontFamily, element.fontWeight),
    };
    // 使用已确认的分行结果，避免文本框缩放后 RN 按新宽度重新换行。
    const textContent = element.layoutLines?.join('\n') ?? element.text;
    const hasOutline = Boolean(element.outlineColor && (element.outlineWidth ?? 0) > 0);
    const nativeText = isRemoteDiyVariableFont(element.fontFamily) ? (
      <DiyVariableFontText text={textContent} lines={element.layoutLines} fontFamily={element.fontFamily}
        fontWeight={element.fontWeight} fontSize={renderFontSize * renderScale} color={element.color}
        align={element.align} width={textWidth} height={textHeight}
        onContentWidthChange={(width) => onTextContentWidthChange?.(element.id, width / renderScale)} />
    ) : <Text style={textStyle}>{textContent}</Text>;

    return (
      <Pressable
        disabled={pressDisabled}
        pointerEvents={pointerEvents}
        onPress={onPress}
        style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
        <View pointerEvents="none" style={{ ...contentStyle, overflow: hasOutline ? 'visible' : 'hidden' }}>
          {hasOutline ? (
            // 外层 RN 已应用位移/旋转/镜像；共享 SVG 只在局部逻辑框内绘字，避免重复变换。
            <Svg width={textWidth} height={textHeight} viewBox={'0 0 ' + element.transform.width + ' ' + element.transform.height}
              style={{ overflow: 'visible' }}>
              <DiyCanvasSvgElement element={{ ...element, transform: { ...element.transform, x: 0, y: 0,
                rotation: 0, flipX: false, flipY: false } }} keyPrefix="native-text" layerOpacity={1} />
            </Svg>
          ) : nativeText}
          {hasOutline && isRemoteDiyVariableFont(element.fontFamily) ? (
            // 描边由 SVG 显示，透明原生文字仅保留字体实际宽度回报，不参与成品字面绘制。
            <View style={{ position: 'absolute', opacity: 0 }} pointerEvents="none">{nativeText}</View>
          ) : null}
        </View>
      </Pressable>
    );
  }

  // 贴纸元素
  if (element.type === 'sticker') {
    if (!element.imageUri) {
      return null;
    }

    return (
      <Pressable
        disabled={pressDisabled}
        pointerEvents={pointerEvents}
        onPress={onPress}
        style={[baseStyle, { opacity: elementOpacity * layerOpacity }]}>
        <View pointerEvents="none" style={contentStyle}>
          <CanvasReadyImage
            nodeKey={getCanvasImageNodeKey(element, element.imageUri)}
            onNodeState={onNodeState}
            source={{ uri: element.imageUri }}
            fadeDuration={0}
            resizeMode="contain"
            style={{
              width: '100%',
              height: '100%',
            }}
          />
        </View>
      </Pressable>
    );
  }

  // 未知类型
  return (
    <Pressable
      disabled={pressDisabled}
      pointerEvents={pointerEvents}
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
    prev.element.type === next.element.type &&
    prev.element.scene === next.element.scene &&
    prev.element.locked === next.element.locked &&
    (prev.element.type !== 'image' && prev.element.type !== 'cutout'
      ? true
      : (next.element.type === 'image' || next.element.type === 'cutout') &&
      prev.element.assetId === next.element.assetId &&
      prev.element.contentMode === next.element.contentMode &&
      // memo 比较必须包含描边字段；否则面板实时预览只会在其他图层变化时才刷新。
      prev.element.outlineColor === next.element.outlineColor &&
      prev.element.outlineWidth === next.element.outlineWidth) &&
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
    prev.renderScaleY === next.renderScaleY &&
    prev.offsetX === next.offsetX &&
    prev.offsetY === next.offsetY &&
    prev.layerOpacity === next.layerOpacity &&
    prev.disablePress === next.disablePress &&
    prev.ignoreOpacity === next.ignoreOpacity &&
    prev.onTextContentWidthChange === next.onTextContentWidthChange &&
    prev.onOutlineReady === next.onOutlineReady &&
    prev.onNodeState === next.onNodeState &&
    prev.assetUri === next.assetUri &&
    // 文字元素特有属性
    (prev.element.type !== 'text' ||
      (prev.element.type === 'text' &&
        next.element.type === 'text' &&
        prev.element.text === next.element.text &&
        prev.element.color === next.element.color &&
        prev.element.fontSize === next.element.fontSize &&
        prev.element.textScale === next.element.textScale &&
        prev.element.outlineColor === next.element.outlineColor &&
        prev.element.outlineWidth === next.element.outlineWidth &&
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
