import { memo, useCallback } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';

import type { DiyElement } from '@/features/diy/document/types';
import { DiyCanvasElement } from './canvas-native-element';
import { getDiyRenderedElement, type DiyCanvasPreview } from './rendered-element';

// 机型模板统一拉伸到逻辑画布；用户素材仍由元素自己的 contain/cover 决定。
const CASE_TEMPLATE_RESIZE_MODE = 'stretch' as const;

type NativeCanvasGeometry = {
  renderScale: number;
  renderScaleY: number;
  stableScaleCanvasValue: (value: number) => number;
};

type NativeLayersProps = NativeCanvasGeometry & DiyCanvasPreview & {
  backgroundElements: DiyElement[];
  foregroundElements: DiyElement[];
  selectedElement?: DiyElement;
  interactiveSceneKey?: DiyElement['scene'];
  assetUriMap: Record<string, string>;
  canvasWidth: number;
  canvasHeight: number;
  /** 出血区域偏移；不能使用编辑视口偏移替代。 */
  renderContentOffsetX: number;
  renderContentOffsetY: number;
  backgroundLayerOpacity: number;
  showBackgroundLayer: boolean;
  showForegroundLayer: boolean;
  showRingLayer: boolean;
  ringAboveForeground: boolean;
  caseRingSource?: ImageSourcePropType;
  ignoreElementOpacity: boolean;
  onPressElement: (element: DiyElement) => void;
  onTextContentWidthChange?: (elementId: string, width: number) => void;
};

/**
 * RN 高清导出及未裁剪绘制面：读取原图 URI，保留独立 X/Y 缩放与出血偏移。
 * 背景/磁环/前景顺序沿用既有契约，不消费 SVG 的低清翻转 PNG。
 * 图层插槽 key 保持原行为，字体临时预览不向草稿回写测量结果。
 */
export const DiyCanvasNativeLayers = memo(function DiyCanvasNativeLayers({
  backgroundElements, foregroundElements, selectedElement, interactiveSceneKey,
  assetUriMap, canvasWidth, canvasHeight, renderScale, renderScaleY,
  renderContentOffsetX, renderContentOffsetY, stableScaleCanvasValue,
  activeTransformOverride, outlinePreview, textColorPreview, textStylePreview,
  backgroundLayerOpacity, showBackgroundLayer, showForegroundLayer,
  showRingLayer, ringAboveForeground, caseRingSource, ignoreElementOpacity,
  onPressElement, onTextContentWidthChange,
}: NativeLayersProps) {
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
      const renderElementValue = getDiyRenderedElement(element, {
        activeTransformOverride, outlinePreview, textColorPreview, textStylePreview,
      });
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
            textStylePreview?.elementId === element.id || activeTransformOverride?.elementId === element.id
              ? undefined
              : onTextContentWidthChange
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

  return (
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
});


type NativeOverflowProps = NativeCanvasGeometry & Pick<DiyCanvasPreview, 'outlinePreview'> & {
  element: DiyElement;
  assetUriMap: Record<string, string>;
  canvasOffsetX: number;
  canvasOffsetY: number;
};

/** 未裁剪编辑态的 30% 越界副本；不进入隐藏导出，也不接收触摸。 */
export const DiyCanvasNativeOverflow = memo(function DiyCanvasNativeOverflow({
  element, assetUriMap, canvasOffsetX, canvasOffsetY, outlinePreview,
  renderScale, renderScaleY, stableScaleCanvasValue,
}: NativeOverflowProps) {
  // 越界副本沿用描边预览；变换已由 selectedElementForOverlay 合并。
  const renderedElement = getDiyRenderedElement(element, { outlinePreview });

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
      assetUri={element.type === 'image' || element.type === 'cutout' ? assetUriMap[element.assetId] : undefined}
      scaleCanvasValue={stableScaleCanvasValue}
      onPress={() => undefined}
      disablePress
      ignoreOpacity
    />
  );
});
