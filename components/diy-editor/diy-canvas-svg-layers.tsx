import { useId } from 'react';
import Svg, {
  ClipPath,
  Defs,
  G,
  Image as SvgImage,
  Mask,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy-editor/constants';
import { getDiyFlippedImageVariantKey } from '@/features/diy-editor/flipped-image-cache';
import {
  getDiyRenderedFontWeight,
} from '@/features/diy-editor/font-variation';
import type { DiyLineArtInnerClip } from '@/features/diy-editor/line-art-inner-clip';
import type { DiyElement, DiyScene } from '@/features/diy-editor/types';

import { DiyCutoutOutline } from './diy-cutout-outline';

type DiyCanvasSvgLayersProps = {
  backgroundScene: DiyScene;
  foregroundScene: DiyScene;
  assetUriMap: Record<string, string>;
  flippedAssetUriMap: Record<string, string>;
  width: number;
  height: number;
  viewportWidth?: number;
  viewportHeight?: number;
  canvasOffsetX?: number;
  canvasOffsetY?: number;
  renderScale?: number;
  maskSource: { uri: string } | number;
  innerClip?: DiyLineArtInnerClip;
  overflowPreviewElement?: DiyElement;
  activeTransformOverride?: {
    elementId: string;
    transform: DiyElement['transform'];
  };
  outlinePreview?: {
    elementId: string;
    outlineColor: string;
    outlineWidth: number;
  };
  textColorPreview?: {
    elementId: string;
    color: string;
  };
  textStylePreview?: {
    elementId: string;
    fontPresetKey: string;
    fontFamily?: string;
    fontWeight: '250' | '300' | '350' | '400' | '500' | '600' | '700' | '900';
  };
  interactiveSceneKey?: DiyElement['scene'];
  backgroundLayerOpacity: number;
  showBackgroundLayer: boolean;
  showForegroundLayer: boolean;
  showRingLayer?: boolean;
  ringAboveForeground?: boolean;
  ringImageUri?: string;
  onPressElement: (element: DiyElement) => void;
};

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

/**
 * Android 专用的二维图层绘制面。
 *
 * MaskedView 在 Fabric 下会偶发丢失动态 Image 子树。这里把蒙版和所有视觉图层
 * 收敛到同一个 react-native-svg 原生节点中，选中态只影响上层操作框，不再改变
 * 壳内主图的宿主节点。
 */
export function DiyCanvasSvgLayers({
  backgroundScene,
  foregroundScene,
  assetUriMap,
  flippedAssetUriMap,
  width,
  height,
  viewportWidth = width,
  viewportHeight = height,
  canvasOffsetX = 0,
  canvasOffsetY = 0,
  renderScale = width / DIY_CANVAS_WIDTH,
  maskSource,
  innerClip,
  overflowPreviewElement,
  activeTransformOverride,
  outlinePreview,
  textColorPreview,
  textStylePreview,
  interactiveSceneKey,
  backgroundLayerOpacity,
  showBackgroundLayer,
  showForegroundLayer,
  showRingLayer = false,
  ringAboveForeground = false,
  ringImageUri,
  onPressElement,
}: DiyCanvasSvgLayersProps) {
  const reactId = useId();
  const maskId = `diy-case-mask-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const outlineClipId = `diy-case-outline-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const overflowMaskId = `diy-case-overflow-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const canvasTransform = `translate(${canvasOffsetX} ${canvasOffsetY}) scale(${renderScale})`;
  const viewportX = -canvasOffsetX / renderScale;
  const viewportY = -canvasOffsetY / renderScale;
  const viewportLogicalWidth = viewportWidth / renderScale;
  const viewportLogicalHeight = viewportHeight / renderScale;
  const getRenderedElement = (sourceElement: DiyElement) => {
    // Android 主画布及其导出画布都可能传入手势变换；先合并变换，再叠加未持久化的描边预览。
    const elementWithTransform =
      activeTransformOverride?.elementId === sourceElement.id
        ? { ...sourceElement, transform: activeTransformOverride.transform }
        : sourceElement;

    const outlinePreviewElement = outlinePreview?.elementId === sourceElement.id &&
      (elementWithTransform.type === 'image' || elementWithTransform.type === 'cutout')
      ? {
          ...elementWithTransform,
          outlineColor: outlinePreview.outlineColor,
          outlineWidth: outlinePreview.outlineWidth,
        }
      : elementWithTransform;

    if (outlinePreviewElement.type !== 'text') {
      return outlinePreviewElement;
    }

    return {
      ...outlinePreviewElement,
      ...(textColorPreview?.elementId === sourceElement.id ? { color: textColorPreview.color } : null),
      ...(textStylePreview?.elementId === sourceElement.id
        ? {
            fontPresetKey: textStylePreview.fontPresetKey,
            fontFamily: textStylePreview.fontFamily,
            fontWeight: textStylePreview.fontWeight,
          }
        : null),
    };
  };
  const renderRevisionKey = [backgroundScene, foregroundScene]
    .flatMap((scene) => scene.elements)
    .map((element) => {
      const renderedElement = getRenderedElement(element);
      return `${element.id}:${element.transform.flipX ? 1 : 0}:${element.transform.flipY ? 1 : 0}:${renderedElement.type === 'image' || renderedElement.type === 'cutout' ? renderedElement.outlineColor ?? '' : ''}:${renderedElement.type === 'image' || renderedElement.type === 'cutout' ? renderedElement.outlineWidth ?? 0 : 0}:${renderedElement.type === 'text' ? `${renderedElement.color}:${renderedElement.fontFamily ?? ''}:${renderedElement.fontWeight}` : ''}`;
    })
    .join('|');

  const renderElement = (
    sourceElement: DiyElement,
    layerOpacity: number,
    keyPrefix = 'main',
    allowPress = true
  ) => {
    if (!sourceElement.visible) {
      return null;
    }

    const element = getRenderedElement(sourceElement);
    const { x, y, width: elementWidth, height: elementHeight } = element.transform;
    // 与现有画布 renderLayerContent(forceOpaque=true) 保持一致：编辑画布和成品
    // 贴图不继承素材节点自身透明度，双层背景淡化只由场景透明度控制。
    const opacity = layerOpacity;
    const canPress =
      allowPress && (!interactiveSceneKey || element.scene === interactiveSceneKey);
    const onPress = canPress ? () => onPressElement(sourceElement) : undefined;
    if (element.type === 'image' || element.type === 'cutout') {
      const sourceUri = assetUriMap[element.assetId];

      if (!sourceUri) {
        return null;
      }

      const flipX = element.transform.flipX ?? false;
      const flipY = element.transform.flipY ?? false;
      const flipAlreadyBaked = flipX || flipY;
      const uri = flipAlreadyBaked
        ? flippedAssetUriMap[getDiyFlippedImageVariantKey(sourceUri, flipX, flipY)]
        : sourceUri;

      if (!uri) {
        return null;
      }

      const outlineWidth = element.outlineWidth ?? 0;
      const outlineColor = element.outlineColor;

      return (
        <G
          key={`${keyPrefix}:${sourceElement.id}:${flipX ? 1 : 0}:${flipY ? 1 : 0}:${uri}`}
          opacity={opacity}
          transform={getElementTransform(element, flipAlreadyBaked)}
          onPress={onPress}>
          {outlineWidth > 0 && outlineColor && element.type === 'image' ? (
            // 不透明图片仅渲染矩形 stroke；透明轮廓逻辑只适用于 cutout 元素。
            <Rect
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
              contentMode={element.contentMode}
              asSvgLayer
            />
          ) : null}
          <SvgImage
            href={{ uri }}
            x={x}
            y={y}
            width={elementWidth}
            height={elementHeight}
            preserveAspectRatio={element.contentMode === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'}
          />
        </G>
      );
    }

    if (element.type === 'sticker') {
      const sourceUri = element.imageUri;
      if (!sourceUri) {
        return null;
      }

      const flipX = element.transform.flipX ?? false;
      const flipY = element.transform.flipY ?? false;
      const flipAlreadyBaked = flipX || flipY;
      const uri = flipAlreadyBaked
        ? flippedAssetUriMap[getDiyFlippedImageVariantKey(sourceUri, flipX, flipY)]
        : sourceUri;

      if (!uri) {
        return null;
      }

      return (
        <G
          key={`${keyPrefix}:${sourceElement.id}:${flipX ? 1 : 0}:${flipY ? 1 : 0}:${uri}`}
          opacity={opacity}
          transform={getElementTransform(element, flipAlreadyBaked)}
          onPress={onPress}>
          <SvgImage
            href={{ uri }}
            x={x}
            y={y}
            width={elementWidth}
            height={elementHeight}
            preserveAspectRatio="xMidYMid meet"
          />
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

    return (
      <G
        key={`${keyPrefix}:${sourceElement.id}:${element.transform.flipX ? 1 : 0}:${element.transform.flipY ? 1 : 0}`}
        opacity={opacity}
        transform={getElementTransform(element)}>
        <SvgText
          x={textX}
          y={y + elementHeight / 2 + element.fontSize * 0.35}
          fill={element.color}
          fontFamily={element.fontFamily}
          fontSize={element.fontSize}
          fontWeight={getDiyRenderedFontWeight(element.fontFamily, element.fontWeight)}
          textAnchor={getTextAnchor(element.align)}>
          {element.text}
        </SvgText>
      </G>
    );
  };

  const renderTextHitTarget = (element: DiyElement) => {
    if (
      element.type !== 'text' ||
      !element.visible ||
      !interactiveSceneKey ||
      element.scene !== interactiveSceneKey
    ) {
      return null;
    }

    return (
      <G key={`text-hit-target:${element.id}`} transform={getElementTransform(element)}>
        <Rect
          x={element.transform.x}
          y={element.transform.y}
          width={element.transform.width}
          height={element.transform.height}
          // A nearly transparent fill keeps the complete text box in Android SVG hit testing.
          fill="rgba(0,0,0,0.001)"
          onPress={() => onPressElement(element)}
        />
      </G>
    );
  };

  return (
    <Svg
      key={renderRevisionKey}
      pointerEvents="box-none"
      width={viewportWidth}
      height={viewportHeight}
      viewBox={`0 0 ${viewportWidth} ${viewportHeight}`}>
      <Defs>
        {innerClip ? (
          <ClipPath id={outlineClipId}>
            <Rect
              x={innerClip.x}
              y={innerClip.y}
              width={innerClip.width}
              height={innerClip.height}
              rx={innerClip.radius}
              ry={innerClip.radius}
            />
          </ClipPath>
        ) : null}
        {innerClip ? (
          <Mask
            id={overflowMaskId}
            x={viewportX}
            y={viewportY}
            width={viewportLogicalWidth}
            height={viewportLogicalHeight}
            maskUnits="userSpaceOnUse"
            maskContentUnits="userSpaceOnUse"
            maskType="alpha">
            <Rect
              x={viewportX}
              y={viewportY}
              width={viewportLogicalWidth}
              height={viewportLogicalHeight}
              fill="#FFFFFF"
            />
            <Rect
              x={innerClip.x}
              y={innerClip.y}
              width={innerClip.width}
              height={innerClip.height}
              rx={innerClip.radius}
              ry={innerClip.radius}
              fill="#000000"
            />
          </Mask>
        ) : null}
        <Mask
          id={maskId}
          x={0}
          y={0}
          width={DIY_CANVAS_WIDTH}
          height={DIY_CANVAS_HEIGHT}
          maskUnits="userSpaceOnUse"
          maskContentUnits="userSpaceOnUse"
          maskType="alpha">
          <SvgImage
            href={maskSource}
            x={0}
            y={0}
            width={DIY_CANVAS_WIDTH}
            height={DIY_CANVAS_HEIGHT}
            preserveAspectRatio="none"
          />
        </Mask>
      </Defs>

      <G transform={canvasTransform}>
        {innerClip && overflowPreviewElement ? (
          <G mask={`url(#${overflowMaskId})`}>
            {renderElement(overflowPreviewElement, 0.3, 'overflow', false)}
          </G>
        ) : null}
        <G clipPath={innerClip ? `url(#${outlineClipId})` : undefined}>
          <G mask={`url(#${maskId})`}>
            {showBackgroundLayer
              ? backgroundScene.elements.map((element) =>
                  renderElement(element, backgroundLayerOpacity)
                )
              : null}
            {/* 磁环线稿是纯视觉参考，绝不能参与点击命中；否则整画布会被这块
                非交互的透明图占住，导致下层元素点选不到（RNSVG 命中会优先
                返回覆盖在上的形状）。pointerEvents=none 后点击穿透到元素/空白。 */}
            {!ringAboveForeground && showRingLayer && ringImageUri ? (
              <SvgImage
                pointerEvents="none"
                href={{ uri: ringImageUri }}
                x={0}
                y={0}
                width={DIY_CANVAS_WIDTH}
                height={DIY_CANVAS_HEIGHT}
                preserveAspectRatio="none"
              />
            ) : null}
            {showForegroundLayer
              ? foregroundScene.elements.map((element) => renderElement(element, 1))
              : null}
            {ringAboveForeground && showRingLayer && ringImageUri ? (
              <SvgImage
                pointerEvents="none"
                href={{ uri: ringImageUri }}
                x={0}
                y={0}
                width={DIY_CANVAS_WIDTH}
                height={DIY_CANVAS_HEIGHT}
                preserveAspectRatio="none"
              />
            ) : null}
            {showBackgroundLayer
              ? backgroundScene.elements.map(renderTextHitTarget)
              : null}
            {showForegroundLayer
              ? foregroundScene.elements.map(renderTextHitTarget)
              : null}
          </G>
        </G>
      </G>
    </Svg>
  );
}
