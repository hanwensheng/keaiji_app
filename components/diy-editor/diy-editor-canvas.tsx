import { forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MaskedView from '@react-native-masked-view/masked-view';
import { Image, Platform, Pressable, View } from 'react-native';

import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import {
  getDiyFlippedImageVariantKey,
  resolveDiyFlippedImageUri,
} from '@/features/diy-editor/flipped-image-cache';
import {
  resolveDiyLineArtInnerClip,
  toLineArtPreviewUri,
  type DiyLineArtInnerClip,
} from '@/features/diy-editor/line-art-inner-clip';
import type { DiyElement, DiyScene } from '@/features/diy-editor/types';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy-editor/constants';
import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyCanvasElement } from './diy-canvas-element';
import { DiyCanvasSvgLayers } from './diy-canvas-svg-layers';
import { DiyEditorSelectionOverlay } from './diy-editor-selection-overlay';

// Catalog case assets are exported at different pixel sizes and, for some models,
// slightly different aspect ratios. They all describe the same 230 x 474 logical
// editor canvas, so mapping each asset with `contain` creates separate visible and
// clipping frames. Stretching only these template assets keeps modelImg,
// modelDrawImg and modelEditImg on one coordinate system; user artwork keeps its
// own aspect ratio in DiyCanvasElement.
const CASE_TEMPLATE_RESIZE_MODE = 'stretch' as const;

const PHONE_CASE_IMAGE = require('@/assets/images/default-phone.png');

type DiyEditorCanvasProps = {
  /** 背景场景。 */
  backgroundScene: DiyScene;
  /** 前景场景。 */
  foregroundScene: DiyScene;
  /** 当前选中的元素。 */
  selectedElement?: DiyElement;
  /** 手势中的临时变换，只用于视觉显示，不写入草稿。 */
  activeTransformOverride?: {
    elementId: string;
    transform: DiyElement['transform'];
  };
  /** 描边面板打开期间的临时样式，只参与当前画布预览，绝不能传给隐藏导出画布。 */
  outlinePreview?: {
    elementId: string;
    outlineColor: string;
    outlineWidth: number;
  };
  /** 文字颜色编辑期间的临时预览，只参与当前可见画布。 */
  textColorPreview?: {
    elementId: string;
    color: string;
  };
  /** 文字字体编辑期间的临时预览，只参与当前可见画布。 */
  textStylePreview?: {
    elementId: string;
    fontPresetKey: string;
    fontFamily?: string;
    fontWeight: '250' | '300' | '350' | '400' | '500' | '600' | '700' | '900';
  };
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
  /** 是否把交互和选中浮层限制在中间编辑视口，避免覆盖页头和底部功能区。 */
  clipInteractionToViewport?: boolean;
  /** 是否显示选中图片在线稿轮廓外的 30% 透明预览，仅用于精调页。 */
  showOverflowPreview?: boolean;
  /** 导出贴图时忽略编辑态透明度，预览/下单/tiff 均需要 100% 贴图。 */
  ignoreElementOpacity?: boolean;
  /** 当前画布的异步图片变体是否已经可以安全截图。 */
  onRenderReadyChange?: (ready: boolean) => void;
  /** iOS 静态字体测得单行内容宽度后更新当前文字图层。 */
  onTextContentWidthChange?: (elementId: string, width: number) => void;
};

/**
 * DIY 编辑器主画布。
 * 这里同时渲染背景图层和前景图层，场景切换只影响“当前编辑对象”，不会隐藏另一层。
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
    clipInteractionToViewport = false,
    showOverflowPreview = false,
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
  const [resolvedCaseBaseImageUri, setResolvedCaseBaseImageUri] = useState(caseBaseImageUri);
  const [resolvedCaseBackImageUri, setResolvedCaseBackImageUri] = useState(caseBackImageUri);
  // 线稿图仅用于展示与圆角检测，统一走 OSS 缩略图(低清)，避免纯 JS 解码高清线稿
  // 阻塞主线程；尺寸读取与合成链路在 workspace 侧仍使用原始高清 URL。
  const lineArtPreviewUri = useMemo(
    () => (caseLineImageUri ? toLineArtPreviewUri(caseLineImageUri) : undefined),
    [caseLineImageUri]
  );
  const [resolvedCaseLineImageUri, setResolvedCaseLineImageUri] = useState(lineArtPreviewUri);
  const [resolvedCaseRingImageUri, setResolvedCaseRingImageUri] = useState(caseRingImageUri);
  const [resolvedCaseMaskImageUri, setResolvedCaseMaskImageUri] = useState(caseMaskImageUri);
  const [lineArtClipState, setLineArtClipState] = useState<{
    uri?: string;
    clip?: DiyLineArtInnerClip;
    resolved: boolean;
  }>({ resolved: !caseLineImageUri });
  const [flippedAssetUriMap, setFlippedAssetUriMap] = useState<Record<string, string>>({});
  const caseBackSource = resolvedCaseBackImageUri || resolvedCaseBaseImageUri
    ? { uri: resolvedCaseBackImageUri ?? resolvedCaseBaseImageUri ?? '' }
    : PHONE_CASE_IMAGE;
  const caseDisplaySource = resolvedCaseLineImageUri
    ? { uri: resolvedCaseLineImageUri }
    : caseBackSource;
  // 精调页使用 modelDrawImg 线稿；总览与导出不传线稿，改由 modelEditImg 覆盖镜头区域。
  const caseOverlaySource = resolvedCaseLineImageUri
    ? { uri: resolvedCaseLineImageUri }
    : resolvedCaseMaskImageUri
      ? { uri: resolvedCaseMaskImageUri }
      : undefined;
  const caseRingSource = resolvedCaseRingImageUri ? { uri: resolvedCaseRingImageUri } : undefined;
  const isLineArtClipReady =
    !resolvedCaseLineImageUri ||
    (lineArtClipState.resolved && lineArtClipState.uri === resolvedCaseLineImageUri);
  const lineArtInnerClip = isLineArtClipReady ? lineArtClipState.clip : undefined;

  /**
   * 使用 useCallback 稳定化 scaleCanvasValue 函数引用。
   */
  const stableScaleCanvasValue = useCallback(
    (value: number) => scaleSize(value) * displayScale,
    [scaleSize, displayScale]
  );

  useEffect(() => {
    let cancelled = false;

    void Promise.all([
      resolveCachedDeviceAssetUri(caseBaseImageUri, { strategy: 'fast', priority: 'high' }),
      resolveCachedDeviceAssetUri(caseBackImageUri, { strategy: 'fast', priority: 'high' }),
      // 线稿图仅用于展示与圆角检测，走 OSS 缩略图(低清)即可；
      // 尺寸读取与合成链路在 workspace 侧仍使用原始高清 URL。
      resolveCachedDeviceAssetUri(lineArtPreviewUri, { strategy: 'fast', priority: 'high' }),
      resolveCachedDeviceAssetUri(caseRingImageUri, { strategy: 'fast', priority: 'high' }),
      resolveCachedDeviceAssetUri(caseMaskImageUri, { strategy: 'fast', priority: 'high' }),
    ]).then(([baseUri, backUri, lineUri, ringUri, maskUri]) => {
      if (cancelled) {
        return;
      }

      setResolvedCaseBaseImageUri(baseUri || caseBaseImageUri);
      setResolvedCaseBackImageUri(backUri || caseBackImageUri);
      setResolvedCaseLineImageUri(lineUri || lineArtPreviewUri);
      setResolvedCaseRingImageUri(ringUri || caseRingImageUri);
      setResolvedCaseMaskImageUri(maskUri || caseMaskImageUri);
    });

    return () => {
      cancelled = true;
    };
  }, [caseBackImageUri, caseBaseImageUri, caseLineImageUri, caseMaskImageUri, caseRingImageUri, lineArtPreviewUri]);

  useEffect(() => {
    let cancelled = false;

    setLineArtClipState({ uri: resolvedCaseLineImageUri, resolved: !resolvedCaseLineImageUri });
    void resolveDiyLineArtInnerClip(resolvedCaseLineImageUri).then((clip) => {
      if (!cancelled) {
        setLineArtClipState({ uri: resolvedCaseLineImageUri, clip, resolved: true });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [resolvedCaseLineImageUri]);

  // 图层数组顺序就是从底到顶的视觉顺序，不再通过 zIndex 或原生遮罩重排。
  const backgroundElements = backgroundScene.elements;
  const foregroundElements = foregroundScene.elements;
  const selectedElementForOverlay = useMemo(
    () =>
      selectedElement && activeTransformOverride?.elementId === selectedElement.id
        ? {
          ...selectedElement,
          transform: activeTransformOverride.transform,
        }
        : selectedElement,
    [activeTransformOverride, selectedElement]
  );
  const androidFlipVariantState = useMemo(() => {
    if (Platform.OS !== 'android' || !showCaseOverlay || transparentBackground) {
      return { requests: [], requiredKeys: [] };
    }

    const requests = new Map<
      string,
      { key: string; uri: string; flipX: boolean; flipY: boolean }
    >();
    const requiredKeys = new Set<string>();
    const allElements = [...backgroundElements, ...foregroundElements];

    const getElementUri = (element: DiyElement) => {
      if (element.type === 'image' || element.type === 'cutout') {
        return assetUriMap[element.assetId];
      }
      return element.type === 'sticker' ? element.imageUri : undefined;
    };
    const addRequest = (uri: string, flipX: boolean, flipY: boolean, required: boolean) => {
      if (!flipX && !flipY) {
        return;
      }
      const key = getDiyFlippedImageVariantKey(uri, flipX, flipY);
      requests.set(key, { key, uri, flipX, flipY });
      if (required) {
        requiredKeys.add(key);
      }
    };

    allElements.forEach((sourceElement) => {
      const element =
        activeTransformOverride?.elementId === sourceElement.id
          ? { ...sourceElement, transform: activeTransformOverride.transform }
          : sourceElement;
      const uri = getElementUri(element);
      if (!uri || element.type === 'text') {
        return;
      }
      addRequest(
        uri,
        element.transform.flipX ?? false,
        element.transform.flipY ?? false,
        true
      );
    });

    if (selectedElementForOverlay && selectedElementForOverlay.type !== 'text') {
      const uri = getElementUri(selectedElementForOverlay);
      if (uri) {
        addRequest(uri, true, false, false);
        addRequest(uri, false, true, false);
        addRequest(uri, true, true, false);
      }
    }

    return {
      requests: [...requests.values()],
      requiredKeys: [...requiredKeys],
    };
  }, [
    activeTransformOverride,
    assetUriMap,
    backgroundElements,
    foregroundElements,
    selectedElementForOverlay,
    showCaseOverlay,
    transparentBackground,
  ]);
  const androidFlipVariantRequestKey = androidFlipVariantState.requests
    .map((item) => item.key)
    .sort()
    .join('|');

  useEffect(() => {
    let cancelled = false;

    void Promise.all(
      androidFlipVariantState.requests.map(async (request) => ({
        key: request.key,
        uri: await resolveDiyFlippedImageUri(
          request.uri,
          request.flipX,
          request.flipY
        ),
      }))
    )
      .then((resolvedVariants) => {
        if (cancelled || resolvedVariants.length === 0) {
          return;
        }
        setFlippedAssetUriMap((current) => {
          const next = { ...current };
          resolvedVariants.forEach((item) => {
            next[item.key] = item.uri;
          });
          return next;
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [androidFlipVariantRequestKey, androidFlipVariantState.requests]);

  const areAndroidFlipVariantsReady = androidFlipVariantState.requiredKeys.every(
    (key) => Boolean(flippedAssetUriMap[key])
  );
  const isCanvasRenderReady = isLineArtClipReady && areAndroidFlipVariantsReady;

  useEffect(() => {
    onRenderReadyChange?.(isCanvasRenderReady);
  }, [isCanvasRenderReady, onRenderReadyChange]);

  /**
   * 渲染单个画布元素，使用优化的 memo 组件。
   */
  const renderElement = useCallback(
    (
      element: DiyElement,
      layerOpacity = 1,
      forceOpaque = false,
      stableSlotKey = element.id
    ) => {
      const isSelected = selectedElement?.id === element.id;
      const isInteractive = !interactiveSceneKey || element.scene === interactiveSceneKey;
      const elementWithTransform =
        activeTransformOverride?.elementId === element.id
          ? {
            ...element,
            transform: activeTransformOverride.transform,
          }
          : element;
      const outlinePreviewElement =
        // 把临时样式覆写到渲染副本，不修改 draft 中的元素；取消面板后自然恢复原样。
        outlinePreview?.elementId === element.id &&
        (elementWithTransform.type === 'image' || elementWithTransform.type === 'cutout')
          ? {
              ...elementWithTransform,
              outlineColor: outlinePreview.outlineColor,
              outlineWidth: outlinePreview.outlineWidth,
            }
          : elementWithTransform;
      const renderElementValue = outlinePreviewElement.type !== 'text'
        ? outlinePreviewElement
        : {
            ...outlinePreviewElement,
            ...(textColorPreview?.elementId === element.id ? { color: textColorPreview.color } : null),
            ...(textStylePreview?.elementId === element.id
              ? {
                  fontPresetKey: textStylePreview.fontPresetKey,
                  fontFamily: textStylePreview.fontFamily,
                  fontWeight: textStylePreview.fontWeight,
                }
              : null),
          };
      const assetUri =
        element.type === 'image' || element.type === 'cutout'
          ? assetUriMap[element.assetId]
          : undefined;
      return (
        <DiyCanvasElement
          key={stableSlotKey}
          element={renderElementValue}
          isSelected={isSelected}
          isInteractive={isInteractive}
          renderScale={renderScale}
          renderScaleY={renderScaleY}
          offsetX={renderContentOffsetX}
          offsetY={renderContentOffsetY}
          layerOpacity={layerOpacity}
          assetUri={assetUri}
          scaleCanvasValue={stableScaleCanvasValue}
          onPress={() => onPressElement(element)}
          ignoreOpacity={ignoreElementOpacity || forceOpaque}
          onTextContentWidthChange={
            textStylePreview?.elementId === element.id ? undefined : onTextContentWidthChange
          }
        />
      );
    },
    [
      selectedElement?.id,
      activeTransformOverride,
      outlinePreview,
      textColorPreview,
      textStylePreview,
      interactiveSceneKey,
      assetUriMap,
      renderScale,
      renderScaleY,
      renderContentOffsetX,
      renderContentOffsetY,
      stableScaleCanvasValue,
      onPressElement,
      ignoreElementOpacity,
      onTextContentWidthChange,
    ]
  );

  const selectedOverflowElement =
    showOverflowPreview &&
      isLineArtClipReady &&
      !transparentBackground &&
      selectedElementForOverlay?.visible &&
      (selectedElementForOverlay.type === 'image' || selectedElementForOverlay.type === 'cutout') &&
      (!interactiveSceneKey || selectedElementForOverlay.scene === interactiveSceneKey)
      ? selectedElementForOverlay
      : undefined;
  const shouldClipLayersToCase = showCaseOverlay && !transparentBackground;

  const renderOverflowPreviewElement = useCallback(
    (element: DiyElement) => {
      if (element.type !== 'image' && element.type !== 'cutout') {
        return null;
      }

      const renderedElement =
        // 越界 30% 预览也是同一图层的视觉副本，必须带上描边以避免内外边缘不一致。
        outlinePreview?.elementId === element.id
          ? {
              ...element,
              outlineColor: outlinePreview.outlineColor,
              outlineWidth: outlinePreview.outlineWidth,
            }
          : element;

      return (
        <DiyCanvasElement
          key={`overflow-${element.id}`}
          element={renderedElement}
          isSelected
          isInteractive={false}
          renderScale={renderScale}
          renderScaleY={renderScaleY}
          offsetX={canvasOffsetX}
          offsetY={canvasOffsetY}
          layerOpacity={0.3}
          assetUri={assetUriMap[element.assetId]}
          scaleCanvasValue={stableScaleCanvasValue}
          onPress={() => undefined}
          disablePress
          ignoreOpacity
        />
      );
    },
    [assetUriMap, canvasOffsetX, canvasOffsetY, outlinePreview, renderScale, renderScaleY, stableScaleCanvasValue]
  );

  const renderLayerContent = () => (
    <>
      <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0 }}>
        {showBackgroundLayer
          ? backgroundElements.map((element, index) =>
            renderElement(
              element,
              backgroundLayerOpacity,
              true,
              `background-layer-slot-${index}`
            )
          )
          : null}
      </View>

      {/* 磁环线稿是纯视觉参考，pointerEvents=none 让它绝不参与点击命中；
          否则这块整画布大小的透明图会盖在元素之上拦截触摸。 */}
      {!ringAboveForeground && showRingLayer && caseRingSource ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          <Image
            source={caseRingSource}
            resizeMode={CASE_TEMPLATE_RESIZE_MODE}
            style={{ position: 'absolute', inset: 0, width: canvasWidth, height: canvasHeight }}
          />
        </View>
      ) : null}

      <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0 }}>
        {showForegroundLayer
          ? foregroundElements.map((element, index) =>
            renderElement(element, 1, true, `foreground-layer-slot-${index}`)
          )
          : null}
      </View>

      {ringAboveForeground && showRingLayer && caseRingSource ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          <Image
            source={caseRingSource}
            resizeMode={CASE_TEMPLATE_RESIZE_MODE}
            style={{ position: 'absolute', inset: 0, width: canvasWidth, height: canvasHeight }}
          />
        </View>
      ) : null}
    </>
  );
  const interactiveTextElements = useMemo(
    () => [
      ...(showBackgroundLayer ? backgroundElements : []),
      ...(showForegroundLayer ? foregroundElements : []),
    ].filter(
      (element): element is Extract<DiyElement, { type: 'text' }> =>
        element.type === 'text' &&
        element.visible &&
        element.scene === interactiveSceneKey,
    ),
    [backgroundElements, foregroundElements, interactiveSceneKey, showBackgroundLayer, showForegroundLayer],
  );
  // Android 端画布由 react-native-svg 单一绘制面承载，元素的 onPress 依赖
  // SVG 虚拟形状命中 + RN Responder，状态切换后常出现"第一次点不到、第二次才能选中"。
  // 与 iOS 一致，由真实 Pressable 命中层覆盖每个可见元素，让"点空白失焦→点图片恢复"
  // 和"切换焦点"行为与 iOS 完全一致。
  //
  // 命中层必须对当前场景全部可见元素【常驻渲染】：iOS 的 DiyCanvasElement 在元素首次
  // 加入后一直挂在树上，仅用 pointerEvents 区分是否参与点击；若这里按"当前选中元素"
  // 排除挂载，首次上传的图片在"失焦→点回"时节点是现场新建的，Fabric 提交未落定前
  // 这一下命中会落在旧层级上被吞掉（表现为首传后偶发像卡住、多点几次恢复）。
  // 因此选中与否只切换 pointerEvents，不卸载节点。命中层只对应 shouldClipLayersToCase
  // 的 SVG 分支；若 showCaseOverlay 关闭元素会退回 DiyCanvasElement Pressable 渲染。
  const androidHitTargetElements = useMemo(() => {
    if (Platform.OS !== 'android' || !interactiveSceneKey || !shouldClipLayersToCase) {
      return [];
    }

    const allElements: DiyElement[] = [];
    if (showBackgroundLayer) {
      allElements.push(...backgroundElements);
    }
    if (showForegroundLayer) {
      allElements.push(...foregroundElements);
    }

    return allElements.filter(
      (element) => element.visible && element.scene === interactiveSceneKey,
    );
  }, [
    backgroundElements,
    foregroundElements,
    showBackgroundLayer,
    showForegroundLayer,
    interactiveSceneKey,
    shouldClipLayersToCase,
  ]);

  // 选中浮层常驻：用 ref 记录最近一次"可见选中"的元素。失焦/重新选中只切换 hidden
  // 与 geometry，不卸载/重建浮层原生子树与 RNGH handler，避免冷启动后首次取焦时
  // 现场创建原生节点（Android 明显慢一拍）以及每次切换的挂载/卸载抖动。
  const persistedOverlayElementRef = useRef<DiyElement | undefined>(undefined);
  if (
    selectedElementForOverlay &&
    selectedElementForOverlay.visible &&
    persistedOverlayElementRef.current?.id !== selectedElementForOverlay.id
  ) {
    persistedOverlayElementRef.current = selectedElementForOverlay;
  }
  const overlayHasSelection = Boolean(selectedElementForOverlay && selectedElementForOverlay.visible);
  const overlayElement = overlayHasSelection
    ? selectedElementForOverlay
    : persistedOverlayElementRef.current;

  const renderCaseClipMask = () => (
    <View
      collapsable={false}
      style={{ width: canvasWidth, height: canvasHeight }}>
      <View
        style={lineArtInnerClip
          ? {
            position: 'absolute',
            left: scaleCanvasValue(lineArtInnerClip.x),
            top: scaleCanvasValue(lineArtInnerClip.y),
            width: scaleCanvasValue(lineArtInnerClip.width),
            height: scaleCanvasValue(lineArtInnerClip.height),
            borderRadius: scaleCanvasValue(lineArtInnerClip.radius),
            overflow: 'hidden',
          }
          : { position: 'absolute', inset: 0 }}>
        <Image
          source={caseBackSource}
          fadeDuration={0}
          resizeMode={CASE_TEMPLATE_RESIZE_MODE}
          style={{
            position: 'absolute',
            left: lineArtInnerClip ? -scaleCanvasValue(lineArtInnerClip.x) : 0,
            top: lineArtInnerClip ? -scaleCanvasValue(lineArtInnerClip.y) : 0,
            width: canvasWidth,
            height: canvasHeight,
          }}
        />
      </View>
    </View>
  );

  return (
    <View
      ref={ref}
      collapsable={false}
      pointerEvents="box-none"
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
      <Pressable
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
      />

      {selectedOverflowElement && Platform.OS !== 'android' ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          {renderOverflowPreviewElement(selectedOverflowElement)}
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
              (Platform.OS === 'android' && shouldClipLayersToCase && Boolean(lineArtInnerClip))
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

        {showCaseOverlay ? (
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
            <Image
              source={caseDisplaySource}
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

        {shouldClipLayersToCase && Platform.OS === 'android' ? (
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: -canvasOffsetX,
              top: -canvasOffsetY,
              width: androidLayerViewportWidth,
              height: androidLayerViewportHeight,
            }}>
            <DiyCanvasSvgLayers
              backgroundScene={backgroundScene}
              foregroundScene={foregroundScene}
              assetUriMap={assetUriMap}
              flippedAssetUriMap={flippedAssetUriMap}
              width={canvasWidth}
              height={canvasHeight}
              viewportWidth={androidLayerViewportWidth}
              viewportHeight={androidLayerViewportHeight}
              canvasOffsetX={canvasOffsetX}
              canvasOffsetY={canvasOffsetY}
              renderScale={renderScale}
              maskSource={caseBackSource}
              innerClip={lineArtInnerClip}
              overflowPreviewElement={selectedOverflowElement}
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
        ) : shouldClipLayersToCase ? (
          <MaskedView
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: canvasWidth,
              height: canvasHeight,
            }}
            maskElement={renderCaseClipMask()}>
            {renderLayerContent()}
          </MaskedView>
        ) : (
          renderLayerContent()
        )}

        {showCaseOverlay && caseOverlaySource ? (
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
            <Image
              source={caseOverlaySource}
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

      {Platform.OS !== 'android' && interactiveSceneKey && !transparentBackground ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: canvasOffsetX,
            top: canvasOffsetY,
            width: canvasWidth,
            height: canvasHeight,
            zIndex: 2,
          }}>
          {interactiveTextElements.map((element) => (
            <Pressable
              key={`text-hit-target-${element.id}`}
              accessibilityRole="button"
              accessibilityLabel={element.text}
              onPress={() => onPressElement(element)}
              style={{
                position: 'absolute',
                left: element.transform.x * renderScale,
                top: element.transform.y * renderScaleY,
                width: element.transform.width * renderScale,
                height: element.transform.height * renderScaleY,
                transform: [{ rotate: `${element.transform.rotation}deg` }],
              }}
            />
          ))}
        </View>
      ) : null}

      {Platform.OS === 'android' && androidHitTargetElements.length > 0 ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: canvasOffsetX,
            top: canvasOffsetY,
            width: canvasWidth,
            height: canvasHeight,
            zIndex: 2,
          }}>
          {androidHitTargetElements.map((element) => {
            const elementScaleY = renderScaleY ?? renderScale;
            const isSelected = element.id === selectedElementForOverlay?.id;
            const accessibilityLabel =
              element.type === 'text'
                ? element.text
                : element.type === 'sticker'
                  ? element.label
                  : element.name;
            return (
              <Pressable
                key={`android-hit-target-${element.id}`}
                collapsable={false}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                disabled={isSelected}
                // Android 首次点选若等抬手"点击识别"会慢一拍，改为按下即选中；
                // 本命中层只用于点选，拖拽/缩放/旋转由选中浮层手势接管，无
                // "按住直接拖拽"语义，按下选中安全。
                onPressIn={() => onPressElement(element)}
                style={[
                  {
                    position: 'absolute',
                    left: element.transform.x * renderScale,
                    top: element.transform.y * elementScaleY,
                    width: element.transform.width * renderScale,
                    height: element.transform.height * elementScaleY,
                    transform: [{ rotate: `${element.transform.rotation}deg` }],
                    backgroundColor: 'rgba(0,0,0,0.001)',
                  },
                  isSelected ? { pointerEvents: 'none' as const } : null,
                ]}
              />
            );
          })}
        </View>
      ) : null}

      {overlayElement ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 10000,
            elevation: 10000,
            overflow: 'visible',
          }}>
          <DiyEditorSelectionOverlay
            element={overlayElement}
            renderScale={renderScale}
            gestureScale={interactionScale}
            offsetX={canvasOffsetX}
            offsetY={canvasOffsetY}
            hidden={!overlayHasSelection}
            disabled={
              !overlayHasSelection ||
              overlayElement.locked ||
              (interactiveSceneKey ? overlayElement.scene !== interactiveSceneKey : false)
            }
            onBeginGesture={onBeginGesture}
            onUpdateTransform={onUpdateTransform}
            onFinishGesture={onFinishGesture}
            onDelete={onDeleteSelected}
            onSelectTransformMode={onSelectTransformMode}
            onPressSelectedText={
              overlayElement.type === 'text'
                ? onPressSelectedText
                : undefined
            }
            onDoubleTap={
              overlayElement.type === 'image'
                ? () => onDoubleTapFillImage?.(overlayElement.id)
                : undefined
            }
          />
        </View>
      ) : null}
    </View>
  );
});

DiyEditorCanvasBase.displayName = 'DiyEditorCanvas';

export const DiyEditorCanvas = memo(DiyEditorCanvasBase);
