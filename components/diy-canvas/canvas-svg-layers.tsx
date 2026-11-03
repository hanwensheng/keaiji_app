import { memo, useEffect, useId, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { getDiyRenderedElement, type DiyCanvasPreview } from './rendered-element';
import Svg, {
  ClipPath,
  Defs,
  G,
  Mask,
  Path,
  Rect,
} from 'react-native-svg';

import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy/document/constants';
import { getDiyFlippedImageVariantKey } from '@/features/diy/image/flipped-image-cache';
import type { DiyLineArtInnerClip } from '@/features/diy/image/line-art-inner-clip';
import type { DiyElement, DiyScene } from '@/features/diy/document/types';

import { useCanvasPreviewUris } from './use-canvas-preview-uris';
import { DiyCanvasSvgElement } from './canvas-svg-element';
import { DiyCanvasPreviewElement } from './canvas-preview-element';
import { CanvasReadySvgImage } from './canvas-ready-image';
import { getCanvasImageNodeKey, getCanvasOutlineNodeKey, getSvgImageRevision, useCanvasNodeReadiness } from './use-canvas-node-readiness';

type DiyCanvasSvgLayersProps = DiyCanvasPreview & {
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
  renderScaleY?: number;
  maskSource?: { uri: string } | number;
  /**
   * 导出时直接读取原图；普通编辑预览才使用受控的低清派生图。
   * 原图模式不能依赖翻转 PNG，否则高清印刷图会重新走预览尺寸。
   */
  usePreviewAssets?: boolean;
  innerClip?: DiyLineArtInnerClip;
  overflowPreviewElement?: DiyElement;
  overflowPreviewElements?: DiyElement[];
  backgroundLayerOpacity: number;
  showBackgroundLayer: boolean;
  showForegroundLayer: boolean;
  showRingLayer?: boolean;
  ringAboveForeground?: boolean;
  ringImageUri?: string;
  /** 将整批可见预览资源的准备状态交回宿主，避免页面提前结束加载。 */
  onPreviewReadyChange?: (ready: boolean) => void;
};

/**
 * 双端共用的二维 SVG 图层绘制面。
 *
 * MaskedView 在 Fabric 下会偶发丢失动态 Image 子树。这里把蒙版和所有视觉图层
 * 收敛到同一个 react-native-svg 原生节点中。
 *
 * ⚠️ 本绘制面是【纯渲染层】，不承担任何点击/responder 职责：元素选中由外层
 * DiyCanvasInteractionLayer 的常驻 RN Pressable 命中层负责，空白失焦由其下方 RNGH
 * empty-tap 负责。react-native-svg 的虚拟形状 onPress 依赖 SvgView 冷启动后
 * 首帧 draw 才 enableTouchEvents 的时序，会与下层 empty-tap 及上层 Pressable
 * 产生"同一点击多通道消费 / 首帧未命中"竞态（表现为安卓冷启动首传后失焦、
 * 取焦需多点、焦点闪现）。因此这里全部形状不设 onPress、整层 pointerEvents
 * = "none"，让触摸完全穿透到 RN 层处理。
 */
export const DiyCanvasSvgLayers = memo(function DiyCanvasSvgLayers({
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
  renderScaleY = renderScale,
  maskSource,
  usePreviewAssets = true,
  innerClip,
  overflowPreviewElement,
  overflowPreviewElements,
  activeTransformOverride,
  outlinePreview,
  textColorPreview,
  textStylePreview,
  backgroundLayerOpacity,
  showBackgroundLayer,
  showForegroundLayer,
  showRingLayer = false,
  ringAboveForeground = false,
  ringImageUri,
  onPreviewReadyChange,
}: DiyCanvasSvgLayersProps) {
  // 线稿异步解析期间使用矩形辅助边界；解析完成后优先使用线稿外轮廓。
  const overflowClip = innerClip ?? { x: 0, y: 0, width: DIY_CANVAS_WIDTH, height: DIY_CANVAS_HEIGHT, radius: 0 };
  const silhouettePath = innerClip?.silhouettePath;
  // 线稿外轮廓是几何裁切，不需要 Alpha 离屏合成。Android 在向带 Mask 的
  // 主树加入抠图 Path 时会出现整幅设计空白帧；使用同一轮廓的 ClipPath
  // 避开该合成边界，同时保留图层/描边/磁环的原有遮挡顺序。高清导出不变。
  const useSilhouetteClip = Platform.OS === 'android' && usePreviewAssets && Boolean(silhouettePath);
  // 有线稿时按同一张线稿的外轮廓裁切；modelImg 真机图的边框/透明度
  // 与线稿不一定匹配，不能继续参与主设计图的蒙版。
  const imageMaskSource = silhouettePath ? undefined : maskSource;
  const overflowElements = overflowPreviewElements ?? (overflowPreviewElement ? [overflowPreviewElement] : []);
  // 包括蒙版和实际翻转变体；不能只缩小用户原图而让其他大图继续挤出缓存。
  const visibleElements = [
    ...(showBackgroundLayer ? backgroundScene.elements : []),
    ...(showForegroundLayer ? foregroundScene.elements : []),
  ];
  const requestedPreviewUris = [
    ...visibleElements.filter((element) => element.visible).flatMap((sourceElement) => {
      const element = getDiyRenderedElement(sourceElement, { activeTransformOverride });
      const sourceUri = element.type === 'image' || element.type === 'cutout'
        ? assetUriMap[element.assetId] : undefined;
      if (!sourceUri) return [];
      const flipX = element.transform.flipX ?? false, flipY = element.transform.flipY ?? false;
      const uri = flipX || flipY
        ? (usePreviewAssets ? flippedAssetUriMap[getDiyFlippedImageVariantKey(sourceUri, flipX, flipY)] : sourceUri)
        : sourceUri;
      return uri ? [uri] : [];
    }),
    ...(typeof imageMaskSource === 'object' ? [imageMaskSource.uri] : []), ...(showRingLayer && ringImageUri ? [ringImageUri] : []),
  ];
  // Hook 始终调用；关闭预览准备时直接消费原图，不读取共享低清缓存。
  const previewUris = useCanvasPreviewUris(requestedPreviewUris, usePreviewAssets);
  const resolveElementUri = (element: DiyElement) => {
    const sourceUri = element.type === 'image' || element.type === 'cutout'
      ? assetUriMap[element.assetId] : undefined;
    const flipX = element.transform.flipX ?? false, flipY = element.transform.flipY ?? false;
    const uri = sourceUri && (flipX || flipY) && usePreviewAssets
      ? flippedAssetUriMap[getDiyFlippedImageVariantKey(sourceUri, flipX, flipY)] : sourceUri;
    return uri ? (usePreviewAssets ? previewUris[uri] : uri) : undefined;
  };
  const hasSources = visibleElements.every(element => !element.visible || element.type === 'text' ||
    Boolean(resolveElementUri(element)));
  const resourcesPrepared = hasSources && (!usePreviewAssets || requestedPreviewUris.every(uri => Boolean(previewUris[uri])));
  const hasPreparedFrameRef = useRef(false);
  // 资源齐备就挂载节点，之后等每个节点 onLoad；不能反过来等 onLoad 才挂载。
  if (resourcesPrepared) hasPreparedFrameRef.current = true;
  const maskUri = typeof maskSource === 'object'
    ? (usePreviewAssets ? previewUris[maskSource.uri] ?? maskSource.uri : maskSource.uri)
    : undefined;
  const boundedMaskSource = useMemo(() => maskUri ? { uri: maskUri } : maskSource, [maskUri, maskSource]);
  const ringUri = ringImageUri
    ? (usePreviewAssets ? previewUris[ringImageUri] ?? ringImageUri : ringImageUri)
    : undefined;
  const ringSource = useMemo(() => ringUri ? { uri: ringUri } : undefined, [ringUri]);
  const maskNodeKey = JSON.stringify(['mask', boundedMaskSource]);
  const ringNodeKey = JSON.stringify(['ring', ringAboveForeground, ringSource]);
  const requiredNodes = visibleElements.filter(element => element.visible).flatMap(source => {
    const element = getDiyRenderedElement(source, { activeTransformOverride, outlinePreview });
    if (element.type === 'text') return [];
    const uri = resolveElementUri(element);
    return [getCanvasImageNodeKey(element, uri, getSvgImageRevision(element, 'main')),
      ...(element.type === 'cutout' && element.outlineWidth && element.outlineColor
        ? [getCanvasOutlineNodeKey(element, uri)] : [])];
  });
  if (imageMaskSource) requiredNodes.push(maskNodeKey);
  if (showRingLayer && ringImageUri) requiredNodes.push(ringNodeKey);
  const { ready: nodesReady, onNodeState } = useCanvasNodeReadiness(requiredNodes);
  const arePreviewsReady = resourcesPrepared && nodesReady;
  useEffect(() => {
    onPreviewReadyChange?.(arePreviewsReady);
  }, [arePreviewsReady, onPreviewReadyChange]);
  const reactId = useId();
  const maskId = `diy-case-mask-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const outlineClipId = `diy-case-outline-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const overflowMaskId = `diy-case-overflow-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  // 所有元素和遮罩都使用领域常量定义的逻辑坐标；仅这一层映射到编辑视口。
  // 反向遮罩范围需反算偏移，避免越界副本在视口边缘被截断。
  // 导出保留独立 X/Y 比例及出血原点，不能按编辑视口的等比缩放近似。
  const canvasTransform = `translate(${canvasOffsetX} ${canvasOffsetY}) scale(${renderScale} ${renderScaleY})`;
  const viewportX = -canvasOffsetX / renderScale;
  const viewportY = -canvasOffsetY / renderScaleY;
  const viewportLogicalWidth = viewportWidth / renderScale;
  const viewportLogicalHeight = viewportHeight / renderScaleY;
  const renderElement = (
    sourceElement: DiyElement,
    layerOpacity: number,
    keyPrefix = 'main'
  ) => {
    if (!sourceElement.visible) {
      return null;
    }

    const element = getDiyRenderedElement(sourceElement, {
      activeTransformOverride, outlinePreview, textColorPreview, textStylePreview,
    });
    // 预览模式仅使用已就绪的烘焙变体；原图导出模式保留 SVG 负缩放，避免生成高清翻转副本。
    const Element = usePreviewAssets && element.type !== 'text' ? DiyCanvasPreviewElement : DiyCanvasSvgElement;
    return (
      <Element
        key={`${keyPrefix}:${element.id}`}
        element={element}
        layerOpacity={layerOpacity}
        keyPrefix={keyPrefix}
        uri={resolveElementUri(element)}
        // 固定绘制尺寸保障 iOS 预览清晰度；手势结束后也保留主图及越界节点。
        useStableImageViewport={usePreviewAssets}
        imageFlipBaked={usePreviewAssets}
        onNodeState={onNodeState}
      />
    );
  };

  // 首次统一准备可见资源后挂载；禁止先画大原图，逐张缺缓存后再替换预览。
  // 已显示后新增/更换素材只等待该素材，避免整张画布因单图准备重新隐藏。
  if (usePreviewAssets && !hasPreparedFrameRef.current) return null;

  return (
    <Svg
      pointerEvents="none"
      width={viewportWidth}
      height={viewportHeight}
      viewBox={`0 0 ${viewportWidth} ${viewportHeight}`}>
      <Defs>
        {innerClip ? (
          <ClipPath id={outlineClipId}>
            {useSilhouetteClip ? <Path d={silhouettePath} /> : <Rect
              x={innerClip.x}
              y={innerClip.y}
              width={innerClip.width}
              height={innerClip.height}
              rx={innerClip.radius}
              ry={innerClip.radius}
            />}
          </ClipPath>
        ) : null}
        {overflowElements.length ? (
          <Mask
            id={overflowMaskId}
            x={viewportX}
            y={viewportY}
            width={viewportLogicalWidth}
            height={viewportLogicalHeight}
            maskUnits="userSpaceOnUse"
            maskContentUnits="userSpaceOnUse"
            maskType="luminance">
            <Rect
              x={viewportX}
              y={viewportY}
              width={viewportLogicalWidth}
              height={viewportLogicalHeight}
              fill="#FFFFFF"
            />
            {silhouettePath ? <Path d={silhouettePath} fill="#000000" /> : <Rect
              x={overflowClip.x}
              y={overflowClip.y}
              width={overflowClip.width}
              height={overflowClip.height}
              rx={overflowClip.radius}
              ry={overflowClip.radius}
              fill="#000000"
            />}
          </Mask>
        ) : null}
        {!useSilhouetteClip && (maskSource || silhouettePath) ? <Mask
          id={maskId}
          x={0}
          y={0}
          width={DIY_CANVAS_WIDTH}
          height={DIY_CANVAS_HEIGHT}
          maskUnits="userSpaceOnUse"
          maskContentUnits="userSpaceOnUse"
          maskType="alpha">
          {silhouettePath ? <Path d={silhouettePath} fill="#FFFFFF" /> : <CanvasReadySvgImage
            nodeKey={maskNodeKey}
            onNodeState={onNodeState}
            href={boundedMaskSource}
            x={0}
            y={0}
            width={DIY_CANVAS_WIDTH}
            height={DIY_CANVAS_HEIGHT}
            preserveAspectRatio="none"
          />}
        </Mask> : null}
      </Defs>

      <G transform={canvasTransform}>
        {overflowElements.length ? (
          <G mask={`url(#${overflowMaskId})`}>
            {overflowElements.map((element) => renderElement(element, 0.3, 'overflow'))}
          </G>
        ) : null}
        {/* 主图与越界预览互补使用线稿外轮廓，避免双重裁切及边缘透明叠加。 */}
        <G
          clipPath={useSilhouetteClip ? `url(#${outlineClipId})` : undefined}
          mask={!useSilhouetteClip && (maskSource || silhouettePath) ? `url(#${maskId})` : undefined}>
            {showBackgroundLayer ? <G opacity={backgroundLayerOpacity}>
              {backgroundScene.elements.map(element => renderElement(element, 1))}
            </G> : null}
            {/* 磁环线稿是纯视觉参考，绝不能参与点击命中；否则整画布会被这块
                非交互的透明图占住，导致下层元素点选不到（RNSVG 命中会优先
                返回覆盖在上的形状）。pointerEvents=none 后点击穿透到元素/空白。 */}
            {!ringAboveForeground && showRingLayer && ringImageUri ? (
              <CanvasReadySvgImage
                nodeKey={ringNodeKey}
                onNodeState={onNodeState}
                pointerEvents="none"
                href={ringSource}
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
              <CanvasReadySvgImage
                nodeKey={ringNodeKey}
                onNodeState={onNodeState}
                pointerEvents="none"
                href={ringSource}
                x={0}
                y={0}
                width={DIY_CANVAS_WIDTH}
                height={DIY_CANVAS_HEIGHT}
                preserveAspectRatio="none"
              />
            ) : null}
          </G>
      </G>
    </Svg>
  );
});
