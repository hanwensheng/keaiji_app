import { forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { debugLog } from '@/api';
import { useCanvasResources } from './use-canvas-resources';
import { CanvasReadyImage } from './canvas-ready-image';
import { useCanvasNodeReadiness } from './use-canvas-node-readiness';
import { useCanvasCommittedReady } from './use-canvas-committed-ready';
import { getDiyRenderedElement, type DiyCanvasPreview } from './rendered-element';
import { DiyCanvasInteractionLayer } from './canvas-interaction-layer';
import type { DiyElement, DiyScene } from '@/features/diy/document/types';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy/document/constants';
import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyCanvasNativeLayers, DiyCanvasNativeOverflow } from './canvas-native-layers';
import { DiyCanvasSvgLayers } from './canvas-svg-layers';

// 机型底图、线稿与镜头遮罩必须映射到同一逻辑画布，模板单独 contain 会造成错位。
// 仅模板资源使用 stretch；用户素材的比例仍由元素绘制器处理。
const CASE_TEMPLATE_RESIZE_MODE = 'stretch' as const;

type DiyEditorCanvasProps = DiyCanvasPreview & {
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
  /** 删除当前选中元素。 */
  onDeleteSelected?: () => void;
  /** 单击当前选中的文字元素时触发。 */
  onPressSelectedText?: () => void;
  /** 双击当前选中的图片时触发，用于一键铺满画布/还原。 */
  onDoubleTapFillImage?: (elementId: string) => void;
  /** 选中框缩放/旋转控制点操作时同步底部刻度尺模式。 */
  onSelectTransformMode?: (mode: 'scale' | 'rotate') => void;
  /** 画布视口缩放系数，用于把手势位移换算回逻辑坐标。 */
  viewportScale?: number;
  /** 视觉显示缩放，仅影响画布在页面里的展示大小。 */
  displayScale?: number;
  /** 导出画布渲染宽度(像素)，覆盖 displayScale 计算，用于高分辨率导出。 */
  renderWidth?: number;
  /** 导出画布渲染高度(像素)，覆盖 displayScale 计算，用于高分辨率导出。 */
  renderHeight?: number;
  /** 导出内容区像素宽度(线稿区，不含出血)。提供时元素按内容区对齐缩放，
   * 而不是铺满整个画布，保证与编辑画布“线稿铺满”的所见即所得一致。 */
  renderContentWidth?: number;
  /** 导出内容区像素高度(线稿区，不含出血)，与 renderContentWidth 配套。 */
  renderContentHeight?: number;
  /** 内容区在导出画布内的水平偏移(出血像素)，作为元素渲染原点。 */
  renderContentOffsetX?: number;
  /** 内容区在导出画布内的垂直偏移(出血像素)。 */
  renderContentOffsetY?: number;
  /** 主编辑态交互承载区宽度，默认等于手机壳画布宽度。 */
  interactionWidth?: number;
  /** 主编辑态交互承载区高度，默认等于手机壳画布高度。 */
  interactionHeight?: number;
  /** 手机壳画布在交互承载区内的水平偏移。 */
  canvasOffsetX?: number;
  /** 手机壳画布在交互承载区内的垂直偏移。 */
  canvasOffsetY?: number;
  /** 当前允许操作的场景。 */
  interactiveSceneKey?: DiyElement['scene'];
  /** 背景场景显示透明度。 */
  backgroundLayerOpacity?: number;
  /** 是否显示背景场景。 */
  showBackgroundLayer?: boolean;
  /** 是否显示前景场景。 */
  showForegroundLayer?: boolean;
  /** 是否显示磁环线稿。 */
  showRingLayer?: boolean;
  /** 是否将磁环置于前景场景上方。 */
  ringAboveForeground?: boolean;
  /** 是否显示手机壳模板覆盖层。 */
  showCaseOverlay?: boolean;
  /** 手机壳模板底图，优先取机型接口配置，没有时使用默认图。 */
  caseBaseImageUri?: string;
  /** modelImg 真机图，显示在用户图层下方。 */
  caseBackImageUri?: string;
  /** modelDrawImg 线稿图，用于精调页显示并识别壳体内侧裁剪边界，不参与最终合成。 */
  caseLineImageUri?: string;
  /** modelRingImg 磁环线稿，仅带磁吸规格时显示。 */
  caseRingImageUri?: string;
  /** modelEditImg 镜头编辑图，显示在最终合成最顶层。 */
  caseMaskImageUri?: string;
  /** 是否使用透明画布背景，导出 3D 贴图时启用。 */
  transparentBackground?: boolean;
  /** 透明 SVG 原图导出的验收开关；双端镜像/Alpha 对照通过前保留 RN 默认路径。 */
  transparentExportRenderer?: 'native' | 'svg';
  /** 是否把交互和选中浮层限制在中间编辑视口，避免覆盖页头和底部功能区。 */
  clipInteractionToViewport?: boolean;
  /** 是否显示选中图片在线稿轮廓外的 30% 透明预览，仅用于精调页。 */
  showOverflowPreview?: boolean;
  /** 原生矩形命中失败时可切换到单画布几何命中。 */
  hitTestVariant?: 'pressable' | 'geometry';
  /** 导出贴图时忽略编辑态透明度，预览/下单/tiff 均需要 100% 贴图。 */
  ignoreElementOpacity?: boolean;
  /** 当前资源与 SVG 副本均已准备；原生像素绘制仍需截图调度等待布局。 */
  onRenderReadyChange?: (ready: boolean) => void;
  /** iOS 静态字体测得单行内容宽度后更新当前文字图层。 */
  onTextContentWidthChange?: (elementId: string, width: number) => void;
};

/**
 * DIY 编辑器主画布：只持有布局、资源与绘制/交互接线。
 * ref 始终指向同一个原生根 View；可见裁剪走 SVG，透明导出默认 RN，可显式切 SVG 验收。
 * 可见场景由 showBackgroundLayer/showForegroundLayer 决定，资源与 SVG 副本共同决定就绪。
 */
const DiyEditorCanvasBase = forwardRef<View, DiyEditorCanvasProps>(function DiyEditorCanvas(
  {
    backgroundScene,
    foregroundScene,
    selectedElement,
    activeTransformOverride,
    outlinePreview,
    textColorPreview,
    textStylePreview,
    assetUriMap,
    onPressElement,
    onPressEmpty,
    onBeginGesture,
    onUpdateTransform,
    onFinishGesture,
    onDeleteSelected,
    onPressSelectedText,
    onDoubleTapFillImage,
    onSelectTransformMode,
    viewportScale = 1,
    displayScale = 1,
    renderWidth,
    renderHeight,
    renderContentWidth,
    renderContentHeight,
    renderContentOffsetX = 0,
    renderContentOffsetY = 0,
    interactionWidth,
    interactionHeight,
    canvasOffsetX = 0,
    canvasOffsetY = 0,
    interactiveSceneKey,
    backgroundLayerOpacity = 1,
    showBackgroundLayer = true,
    showForegroundLayer = true,
    showRingLayer = false,
    ringAboveForeground = false,
    showCaseOverlay = true,
    caseBaseImageUri,
    caseBackImageUri,
    caseLineImageUri,
    caseRingImageUri,
    caseMaskImageUri,
    transparentBackground = false,
    transparentExportRenderer = 'native',
    clipInteractionToViewport = false,
    showOverflowPreview = false,
    hitTestVariant = 'pressable',
    ignoreElementOpacity = false,
    onRenderReadyChange,
    onTextContentWidthChange,
  },
  ref
) {
  const { scaleSize } = useDesignScale();
  const canvasWidth = renderWidth ?? scaleSize(DIY_CANVAS_WIDTH) * displayScale;
  const canvasHeight = renderHeight ?? scaleSize(DIY_CANVAS_HEIGHT) * displayScale;
  const rootWidth = interactionWidth ?? canvasWidth;
  const rootHeight = interactionHeight ?? canvasHeight;
  // Android 的 SVG 图层既要覆盖交互视口，也要覆盖完整手机壳画布。
  // 概览页的固定容器高度可能略小于按宽度等比缩放后的画布高度；如果只用
  // rootHeight，用户图层会先于壳体底图被截断，从而在底部露出一条壳体白边。
  const androidLayerViewportWidth = Math.max(rootWidth, canvasOffsetX + canvasWidth);
  const androidLayerViewportHeight = Math.max(rootHeight, canvasOffsetY + canvasHeight);
  // 工厂图导出时画布 = 线稿区 + 四周出血;元素必须与线稿区(编辑所见的内容边界)
  // 对齐,而不是铺满含出血的画布——否则设计内容相对壳体整体放大约一个出血位,
  // 编辑时贴边的内容在合成图上会超出壳体可见区。
  const renderScale = renderContentWidth
    ? renderContentWidth / DIY_CANVAS_WIDTH
    : canvasWidth / DIY_CANVAS_WIDTH;
  // 线稿图与逻辑画布(220×460)比例不完全一致时，导出画布允许 X/Y 独立缩放，
  // 与编辑画布中线稿图拉伸铺满的所见即所得保持一致。
  const renderScaleY = renderContentHeight
    ? renderContentHeight / DIY_CANVAS_HEIGHT
    : renderHeight
      ? canvasHeight / DIY_CANVAS_HEIGHT
      : renderScale;
  const interactionScale = renderScale * viewportScale;
  const scaleCanvasValue = (value: number) => scaleSize(value) * displayScale;
  const backgroundElements = backgroundScene.elements;
  const foregroundElements = foregroundScene.elements;
  const [resourcesReady, setResourcesReady] = useState(false);
  const [svgPreviewsReady, setSvgPreviewsReady] = useState(false);
  const [nativeLayersReady, setNativeLayersReady] = useState(false);
  const shouldClipLayersToCase = showCaseOverlay && !transparentBackground;
  const useSvgLayers = shouldClipLayersToCase ||
    (transparentBackground && transparentExportRenderer === 'svg');
  const {
    caseBackSource, caseDisplaySource, caseOverlaySource, caseRingSource,
    resolvedCaseRingImageUri, flippedAssetUriMap, lineArtInnerClip, isCaseTemplateReady,
  } = useCanvasResources({
    backgroundElements, foregroundElements, assetUriMap, activeTransformOverride,
    showCaseOverlay, transparentBackground, caseBaseImageUri, caseBackImageUri,
    caseLineImageUri, caseRingImageUri, caseMaskImageUri, onRenderReadyChange: setResourcesReady,
  });
  const baseNodeKey = JSON.stringify(['base', caseDisplaySource]);
  // 正确模板立即展示；只有设计图等待完整轮廓，避免整张画布白屏。
  const waitingForCaseTemplate = shouldClipLayersToCase && !isCaseTemplateReady;
  const overlayNodeKey = JSON.stringify(['overlay', caseOverlaySource]);
  const { ready: templatesReady, onNodeState: onTemplateNodeState } = useCanvasNodeReadiness(
    shouldClipLayersToCase ? [baseNodeKey, ...(caseOverlaySource ? [overlayNodeKey] : [])] : [],
  );
  const visibleElements = [...(showBackgroundLayer ? backgroundElements : []), ...(showForegroundLayer ? foregroundElements : [])];
  const renderRevision = JSON.stringify([useSvgLayers, showBackgroundLayer, showForegroundLayer,
    showBackgroundLayer ? backgroundScene : null, showForegroundLayer ? foregroundScene : null,
    visibleElements.filter(element => element.visible).map(element =>
      element.type === 'image' || element.type === 'cutout' ? assetUriMap[element.assetId] : undefined),
    canvasWidth, canvasHeight, renderScale, renderScaleY, canvasOffsetX, canvasOffsetY,
    renderContentOffsetX, renderContentOffsetY, lineArtInnerClip,
    baseNodeKey, overlayNodeKey, caseRingSource, showRingLayer, ringAboveForeground,
    backgroundLayerOpacity, activeTransformOverride, outlinePreview, textColorPreview, textStylePreview]);
  const isCanvasReady = useCanvasCommittedReady(
    resourcesReady && templatesReady && (useSvgLayers ? svgPreviewsReady : nativeLayersReady), renderRevision,
  );
  useEffect(() => { onRenderReadyChange?.(isCanvasReady); }, [isCanvasReady, onRenderReadyChange]);
  const gestureStartedAtRef = useRef<number | undefined>(undefined);

  /**
   * 使用 useCallback 稳定化 scaleCanvasValue 函数引用。
   */
  const stableScaleCanvasValue = useCallback(
    (value: number) => scaleSize(value) * displayScale,
    [scaleSize, displayScale]
  );

  // 图层数组顺序就是从底到顶的视觉顺序，不再通过 zIndex 或原生遮罩重排。
  const selectedElementForOverlay = useMemo(
    () => selectedElement ? getDiyRenderedElement(selectedElement, { activeTransformOverride }) : undefined,
    [activeTransformOverride, selectedElement]
  );
  const handleBeginGesture = useCallback(() => {
    const startedAt = Date.now();
    gestureStartedAtRef.current = startedAt;
    debugLog('DIY画布', '手势开始', { platform: Platform.OS });
    onBeginGesture();
    requestAnimationFrame(() => {
      debugLog('DIY画布', '手势开始后的调度帧', {
        platform: Platform.OS,
        durationMs: Date.now() - startedAt,
      });
    });
  }, [onBeginGesture]);

  const handleFinishGesture = useCallback(() => {
    const startedAt = gestureStartedAtRef.current;
    gestureStartedAtRef.current = undefined;
    debugLog('DIY画布', '手势提交完成', {
      platform: Platform.OS,
      durationMs: startedAt ? Date.now() - startedAt : undefined,
    });
    onFinishGesture();
  }, [onFinishGesture]);

  // 越界辅助只属于当前选中元素；文字与图片使用同一边界，不等待线稿解析。
  const overflowPreviewElements = showOverflowPreview && !transparentBackground &&
    selectedElementForOverlay?.visible &&
    (!interactiveSceneKey || selectedElementForOverlay.scene === interactiveSceneKey)
    ? [selectedElementForOverlay] : [];

  return (
    <View
      ref={ref}
      collapsable={false}
      pointerEvents={waitingForCaseTemplate ? "none" : "box-none"}
      renderToHardwareTextureAndroid={transparentBackground}
      needsOffscreenAlphaCompositing={transparentBackground}
      style={{
        width: rootWidth,
        height: rootHeight,
        // backgroundColor: transparentBackground ? 'rgba(0,0,0,0)' : '#DDDDDD',
        // borderWidth: transparentBackground ? 0 : 1,
        // borderColor: '#CCCCCC',
        overflow: clipInteractionToViewport ? 'hidden' : 'visible',
      }}>
      {/* 空白区失焦：用 RN Pressable 而不是 RNGH Tap，并在按下（onPressIn）即触发。
          元素选中由上层 Pressable 命中层负责；RN Responder 保证一次触摸只交给
          命中点上最上层的那一个 Pressable，因此"点元素"与"点空白"天然互斥，
          不会出现同一物理点击既选中又失焦的"焦点闪现"。
          空白区无拖拽语义，按下即失焦可绕过"抬手点击识别"的首击延迟，两端一致。 */}
      {!transparentBackground ? <Pressable
        collapsable={false}
        accessibilityRole="button"
        accessibilityLabel="画布空白"
        onPressIn={onPressEmpty}
        style={{
          position: 'absolute',
          left: canvasOffsetX,
          top: canvasOffsetY,
          width: canvasWidth,
          height: canvasHeight,
          // Keep an explicit native hit target on Android. A fully
          // transparent, collapsable view can disappear from hit testing.
          backgroundColor: 'rgba(0,0,0,0.001)',
        }}
      /> : null}

      {overflowPreviewElements.length > 0 && !shouldClipLayersToCase ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          {overflowPreviewElements.map((element) => <DiyCanvasNativeOverflow
            key={element.id}
            element={getDiyRenderedElement(element, { activeTransformOverride, textColorPreview, textStylePreview })}
            assetUriMap={assetUriMap}
            canvasOffsetX={canvasOffsetX}
            canvasOffsetY={canvasOffsetY}
            outlinePreview={outlinePreview}
            renderScale={renderScale}
            renderScaleY={renderScaleY}
            stableScaleCanvasValue={stableScaleCanvasValue}
          />)}
        </View>
      ) : null}

      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: canvasOffsetX,
          top: canvasOffsetY,
          width: canvasWidth,
          height: canvasHeight,
          // 机型轮廓由底图和遮罩资源决定，统一圆角会错误裁掉不同机型的四周。
          overflow:
            transparentBackground ||
              shouldClipLayersToCase
              ? 'visible'
              : 'hidden',
        }}>
        {!transparentBackground ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              inset: scaleCanvasValue(1),
              // backgroundColor: 'rgba(255,255,255,0.6)',
            }}
          />
        ) : null}

        {!transparentBackground ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              inset: 0,
              // backgroundColor: '#FFFFFF',
            }}
          />
        ) : null}

        {shouldClipLayersToCase ? (
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
            <CanvasReadyImage
              nodeKey={baseNodeKey}
              onNodeState={onTemplateNodeState}
              source={caseDisplaySource}
              // Android 默认淡入会被快速离屏截图捕获，模板必须直接以最终透明度绘制。
              fadeDuration={0}
              resizeMode={CASE_TEMPLATE_RESIZE_MODE}
              style={{
                position: 'absolute',
                inset: 0,
                width: canvasWidth,
                height: canvasHeight,
              }}
            />
          </View>
        ) : null}

        {useSvgLayers ? (
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: -canvasOffsetX,
              top: -canvasOffsetY,
              width: androidLayerViewportWidth,
              height: androidLayerViewportHeight,
              opacity: waitingForCaseTemplate ? 0 : 1,
            }}>
            <DiyCanvasSvgLayers
              onPreviewReadyChange={setSvgPreviewsReady}
              backgroundScene={backgroundScene}
              foregroundScene={foregroundScene}
              assetUriMap={assetUriMap}
              flippedAssetUriMap={flippedAssetUriMap}
              width={canvasWidth}
              height={canvasHeight}
              viewportWidth={androidLayerViewportWidth}
              viewportHeight={androidLayerViewportHeight}
              canvasOffsetX={transparentBackground ? renderContentOffsetX : canvasOffsetX}
              canvasOffsetY={transparentBackground ? renderContentOffsetY : canvasOffsetY}
              renderScale={renderScale}
              renderScaleY={transparentBackground ? renderScaleY : renderScale}
              usePreviewAssets={!transparentBackground}
              maskSource={shouldClipLayersToCase ? caseBackSource : undefined}
              innerClip={shouldClipLayersToCase ? lineArtInnerClip : undefined}
              overflowPreviewElements={overflowPreviewElements}
              activeTransformOverride={activeTransformOverride}
              outlinePreview={outlinePreview}
              textColorPreview={textColorPreview}
              textStylePreview={textStylePreview}
              backgroundLayerOpacity={backgroundLayerOpacity}
              showBackgroundLayer={showBackgroundLayer}
              showForegroundLayer={showForegroundLayer}
              showRingLayer={showRingLayer}
              ringAboveForeground={ringAboveForeground}
              ringImageUri={resolvedCaseRingImageUri}
            />
          </View>
        ) : (
          <DiyCanvasNativeLayers
            onRenderReadyChange={setNativeLayersReady}
            backgroundElements={backgroundElements}
            foregroundElements={foregroundElements}
            selectedElement={selectedElement}
            interactiveSceneKey={interactiveSceneKey}
            assetUriMap={assetUriMap}
            canvasWidth={canvasWidth}
            canvasHeight={canvasHeight}
            renderScale={renderScale}
            renderScaleY={renderScaleY}
            renderContentOffsetX={renderContentOffsetX}
            renderContentOffsetY={renderContentOffsetY}
            stableScaleCanvasValue={stableScaleCanvasValue}
            activeTransformOverride={activeTransformOverride}
            outlinePreview={outlinePreview}
            textColorPreview={textColorPreview}
            textStylePreview={textStylePreview}
            backgroundLayerOpacity={backgroundLayerOpacity}
            showBackgroundLayer={showBackgroundLayer}
            showForegroundLayer={showForegroundLayer}
            showRingLayer={showRingLayer}
            ringAboveForeground={ringAboveForeground}
            caseRingSource={caseRingSource}
            ignoreElementOpacity={ignoreElementOpacity}
            onPressElement={onPressElement}
            onTextContentWidthChange={onTextContentWidthChange}
          />
        )}

        {shouldClipLayersToCase && caseOverlaySource ? (
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
            <CanvasReadyImage
              nodeKey={overlayNodeKey}
              onNodeState={onTemplateNodeState}
              source={caseOverlaySource}
              fadeDuration={0}
              resizeMode={CASE_TEMPLATE_RESIZE_MODE}
              style={{
                position: 'absolute',
                inset: 0,
                width: canvasWidth,
                height: canvasHeight,
              }}
            />
          </View>
        ) : null}

      </View>

      {!waitingForCaseTemplate ? <DiyCanvasInteractionLayer
        backgroundElements={backgroundElements}
        foregroundElements={foregroundElements}
        selectedElementForOverlay={selectedElementForOverlay}
        interactiveSceneKey={interactiveSceneKey}
        showBackgroundLayer={showBackgroundLayer}
        showForegroundLayer={showForegroundLayer}
        transparentBackground={transparentBackground}
        renderScale={renderScale}
        renderScaleY={renderScaleY}
        interactionScale={interactionScale}
        canvasOffsetX={canvasOffsetX}
        canvasOffsetY={canvasOffsetY}
        onPressElement={onPressElement}
        onPressEmpty={onPressEmpty}
        onBeginGesture={handleBeginGesture}
        onUpdateTransform={onUpdateTransform}
        onFinishGesture={handleFinishGesture}
        onDeleteSelected={onDeleteSelected}
        onSelectTransformMode={onSelectTransformMode}
        onPressSelectedText={onPressSelectedText}
        onDoubleTapFillImage={onDoubleTapFillImage}
        hitTestVariant={hitTestVariant}
      /> : null}
    </View>
  );
});

DiyEditorCanvasBase.displayName = 'DiyEditorCanvas';

export const DiyEditorCanvas = memo(DiyEditorCanvasBase);
