import { memo, useMemo, useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import { G, Rect, Text as SvgText, TSpan } from 'react-native-svg';

import { debugLog } from '@/api';
import type { DiyElement } from '@/features/diy/document/types';
import { getDiyRenderedFontWeight } from '@/features/diy/font/variation';
import { DiyCutoutOutline } from '@/components/diy-canvas/cutout-outline';
import { getDiyTextLayout } from '@/features/diy/document/text-layout';
import { CanvasReadySvgImage } from './canvas-ready-image';
import { getCanvasImageNodeKey, getCanvasOutlineNodeKey, getSvgImageRevision, type CanvasNodeStateChange } from './use-canvas-node-readiness';

// SVG 局部坐标单位，与草稿尺寸无关；iOS 会结合屏幕倍率请求解码尺寸。
const IOS_PREVIEW_IMAGE_VIEWPORT_EDGE = 2048;

function getElementTransform(element: DiyElement, flipAlreadyBaked = false) {
  const { x, y, width, height, rotation, flipX, flipY } = element.transform;
  const centerX = x + width / 2;
  const centerY = y + height / 2;

  return [
    `translate(${centerX} ${centerY})`,
    `rotate(${rotation})`,
    `scale(${!flipAlreadyBaked && flipX ? -1 : 1} ${!flipAlreadyBaked && flipY ? -1 : 1})`,
    `translate(${-centerX} ${-centerY})`,
  ].join(' ');
}

function getTextAnchor(align: 'left' | 'center' | 'right') {
  if (align === 'left') {
    return 'start' as const;
  }

  if (align === 'right') {
    return 'end' as const;
  }

  return 'middle' as const;
}

export type CanvasSvgElementProps = {
  /** 已合并临时预览的显示副本；不修改草稿。 */
  element: DiyElement;
  layerOpacity: number;
  keyPrefix: string;
  /** 仅当前元素的最终 URI，不传整张资源表，避免其他素材更新穿透 memo。 */
  uri?: string;
  /** 预览图片已烘焙镜像；高清原图仍由 SVG 变换负责镜像。 */
  imageFlipBaked?: boolean;
  /** iOS 编辑预览采用固定图片坐标系；不参与节点身份，松手提交也不重建。 */
  useStableImageViewport?: boolean;
  onImageReady?: (uri: string) => void;
  onOutlineReady?: (uri: string) => void;
  onNodeState?: CanvasNodeStateChange;
};

/** 单个 SVG 元素的纯绘制边界；不接收点击，不准备图片、不写回状态。 */
export const DiyCanvasSvgElement = memo(function DiyCanvasSvgElement({
  element, layerOpacity, keyPrefix, uri, useStableImageViewport = false, imageFlipBaked = true, onImageReady, onOutlineReady, onNodeState,
}: CanvasSvgElementProps) {
  const loadsRef = useRef({ uri, count: 0 });
  // 记录原生重复解码次数及像素尺寸，不记录素材 URI；用于区分 JS 更新与缓存抖动。
  const handleImageLoad = useCallback((event: { nativeEvent: { source: { width: number; height: number } } }) => {
    if (uri) onImageReady?.(uri);
    if (loadsRef.current.uri !== uri) loadsRef.current = { uri, count: 0 };
    const count = ++loadsRef.current.count;
    if (count === 1 || count % 10 === 0) debugLog('DIY画布', 'SVG素材原生加载', {
      elementId: element.id, keyPrefix, count,
      width: event.nativeEvent.source.width, height: event.nativeEvent.source.height,
    });
  }, [element.id, keyPrefix, uri, onImageReady]);
  // 与外层预览及画布门禁使用同一身份：尺寸、位置和提交状态都不重建图片。
  const imageNodeKey = getCanvasImageNodeKey(element, uri, getSvgImageRevision(element, keyPrefix));
  const imageSource = useMemo(() => uri ? { uri } : undefined, [uri]);
  // 预览图片的镜像已烘焙到 PNG，不能再次负缩放；原图导出与文字由 SVG 镜像。
  // 旋转始终采用草稿的正向角度，与选中框一致。
  const flipAlreadyBaked = imageFlipBaked && Boolean(element.transform.flipX || element.transform.flipY);
  // 图片身份不随描边变化，避免重挂原图并再次解码。
  // 镜像保留原生刷新保护；文字保留字体/颜色刷新。
  const layerRevisionKey = `${keyPrefix}:${element.id}:${element.transform.flipX ? 1 : 0}:${element.transform.flipY ? 1 : 0}:${element.type === 'text' ? `${element.color}:${element.fontFamily ?? ''}:${element.fontWeight}` : ''}`;
  const { x, y, width: elementWidth, height: elementHeight } = element.transform;
  // 与 RN 绘制面 forceOpaque=true 保持一致：编辑画布和成品
  // 贴图不继承素材节点自身透明度，双层背景淡化只由场景透明度控制。
  const opacity = layerOpacity;
  // 待切换副本必须在绘制节点自身隐藏，不能只依赖父 G 的离屏透明度。
  // 普通场景透明度仍由 G 一次合成，叶子只负责 0/1 可见性，避免重复淡化。
  const contentOpacity = opacity === 0 ? 0 : 1;
  if (element.type === 'image' || element.type === 'cutout') {
    if (!uri) {
      return null;
    }

    const outlineWidth = element.outlineWidth ?? 0;
    const outlineColor = element.outlineColor;
    // Fabric iOS 按 Image 的布局尺寸请求位图，动态 width/height 会使小尺寸
    // 解码结果在放大过程中继续被复用。预览改用固定长边的图片坐标系，
    // 实际尺寸由外层 SVG 矩阵映射；图片节点、URI 和解码尺寸不随手势变化。
    // 只作用于 iOS 编辑预览；Android 和高清导出沿用既有几何。
    const stableImageViewport = Platform.OS === 'ios' && useStableImageViewport;
    const viewportScale = stableImageViewport ? IOS_PREVIEW_IMAGE_VIEWPORT_EDGE / Math.max(elementWidth, elementHeight) : 1;
    // 等比缩放的浮点尾差不能变成原生布局尺寸变化，触发重复图片请求。
    const imageWidth = stableImageViewport ? Number((elementWidth * viewportScale).toFixed(6)) : elementWidth;
    const imageHeight = stableImageViewport ? Number((elementHeight * viewportScale).toFixed(6)) : elementHeight;
    const image = (
      <CanvasReadySvgImage
        opacity={contentOpacity}
        nodeKey={imageNodeKey}
        onNodeState={onNodeState}
        onLoad={handleImageLoad}
        href={imageSource}
        x={stableImageViewport ? 0 : x}
        y={stableImageViewport ? 0 : y}
        width={imageWidth}
        height={imageHeight}
        preserveAspectRatio={element.contentMode === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'}
      />
    );

    return (
      <G
        key={`${layerRevisionKey}:${uri}`}
        opacity={opacity}
        transform={getElementTransform(element, flipAlreadyBaked)}>
        {outlineWidth > 0 && outlineColor && element.type === 'image' ? (
          // 不透明图片仅渲染矩形 stroke；透明轮廓逻辑只适用于 cutout 元素。
          <Rect
            opacity={contentOpacity}
            x={x - outlineWidth / 2}
            y={y - outlineWidth / 2}
            width={elementWidth + outlineWidth}
            height={elementHeight + outlineWidth}
            fill="none"
            stroke={outlineColor}
            strokeWidth={outlineWidth}
          />
        ) : null}
        {outlineWidth > 0 && outlineColor && element.type === 'cutout' ? (
          // 与 iOS/RN 分支共用 alpha 路径，避免 Android 再使用偏移图片近似描边。
          <DiyCutoutOutline
            uri={uri}
            width={elementWidth}
            height={elementHeight}
            x={x}
            y={y}
            outlineWidth={outlineWidth}
            color={outlineColor}
            opacity={contentOpacity}
            contentMode={element.contentMode}
            asSvgLayer
            onReady={onOutlineReady}
            nodeKey={getCanvasOutlineNodeKey(element, uri, keyPrefix)}
            onNodeState={onNodeState}
          />
        ) : null}
        {stableImageViewport ? (
          <G transform={`translate(${x} ${y}) scale(${elementWidth / imageWidth} ${elementHeight / imageHeight})`}>
            {image}
          </G>
        ) : image}
      </G>
    );
  }

  if (element.type !== 'text') {
    return null;
  }

  const textX =
    element.align === 'left'
      ? x
      : element.align === 'right'
        ? x + elementWidth
        : x + elementWidth / 2;
  const renderFontSize = element.fontSize * (element.textScale ?? 1);
  const textOutlineWidth = Math.max(0, element.outlineWidth ?? 0) * (element.textScale ?? 1);
  // 先描边再绘制同布局的填充，保留字面和孔洞，只在字形外侧显示用户选择的粗细。
  // SVG stroke 沿字形边界居中，填充盖住内侧一半，因此 strokeWidth 取两倍。
  const renderText = (outline: boolean) => (
      <SvgText
        key={outline ? 'outline' : 'fill'}
        x={textX}
        y={y + elementHeight / 2 + renderFontSize * 0.35}
        fill={outline ? element.outlineColor : element.color}
        stroke={outline ? element.outlineColor : undefined}
        strokeWidth={outline ? textOutlineWidth * 2 : 0}
        strokeLinejoin="round"
        fontFamily={element.fontFamily}
        fontSize={renderFontSize}
        fontWeight={getDiyRenderedFontWeight(element.fontFamily, element.fontWeight)}
        textAnchor={getTextAnchor(element.align)}>
        {getDiyTextLayout(element).lines.map((line, index, lines) => {
          const lineHeight = renderFontSize * 1.2;
          const firstBaseline = y + elementHeight / 2 + renderFontSize * 0.35 - ((lines.length - 1) * lineHeight) / 2;
          return <TSpan key={index} x={textX} y={firstBaseline + index * lineHeight}>{line}</TSpan>;
        })}
      </SvgText>
  );
  return (
    <G
      key={layerRevisionKey + ':' + (element.outlineColor ?? '') + ':' + textOutlineWidth}
      opacity={opacity}
      transform={getElementTransform(element)}>
      {textOutlineWidth > 0 && element.outlineColor ? renderText(true) : null}
      {renderText(false)}
    </G>
  );
});
