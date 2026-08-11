import { forwardRef, memo, useCallback, useEffect, useState } from 'react';
import MaskedView from '@react-native-masked-view/masked-view';
import { Image, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import type { DiyElement, DiyScene } from '@/features/diy-editor/types';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy-editor/constants';
import { getSortedElements } from '@/features/diy-editor/utils';
import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyCanvasElement } from './diy-canvas-element';
import { DiyEditorSelectionOverlay } from './diy-editor-selection-overlay';

const PHONE_CASE_IMAGE = require('@/assets/images/default-phone.png');
const MAGSAFE_RING_IMAGE = require('@/assets/images/magsafe-ring.png');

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
  /** 双击当前选中的文字元素时触发。 */
  onDoubleTapSelectedText?: () => void;
  /** 选中框缩放/旋转控制点操作时同步底部刻度尺模式。 */
  onSelectTransformMode?: (mode: 'scale' | 'rotate') => void;
  /** 画布视口缩放系数，用于把手势位移换算回逻辑坐标。 */
  viewportScale?: number;
  /** 视觉显示缩放，仅影响画布在页面里的展示大小。 */
  displayScale?: number;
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
  /** 是否显示手机壳模板覆盖层。 */
  showCaseOverlay?: boolean;
  /** 手机壳模板底图，优先取机型接口配置，没有时使用默认图。 */
  caseBaseImageUri?: string;
  /** 手机真图/背图，显示在用户图层下方。 */
  caseBackImageUri?: string;
  /** 有设计内容时展示的手机壳线稿图，不参与用户图层裁切。 */
  caseLineImageUri?: string;
  /** 手机壳遮罩透明图，显示在最顶层。 */
  caseMaskImageUri?: string;
  /** 是否显示磁吸环覆盖层。 */
  showMagSafeRing?: boolean;
  /** 是否使用透明画布背景，导出 3D 贴图时启用。 */
  transparentBackground?: boolean;
  /** 是否显示编辑区外的半透明素材预览，仅用于主编辑画布。 */
  showOverflowPreview?: boolean;
  /** 导出贴图时忽略编辑态透明度，预览/下单/tiff 均需要 100% 贴图。 */
  ignoreElementOpacity?: boolean;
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
    assetUriMap,
    onPressElement,
    onPressEmpty,
    onBeginGesture,
    onUpdateTransform,
    onFinishGesture,
    onDeleteSelected,
    onDoubleTapSelectedText,
    onSelectTransformMode,
    viewportScale = 1,
    displayScale = 1,
    interactionWidth,
    interactionHeight,
    canvasOffsetX = 0,
    canvasOffsetY = 0,
    interactiveSceneKey,
    backgroundLayerOpacity = 1,
    showBackgroundLayer = true,
    showForegroundLayer = true,
    showCaseOverlay = true,
    caseBaseImageUri,
    caseBackImageUri,
    caseLineImageUri,
    caseMaskImageUri,
    showMagSafeRing = false,
    transparentBackground = false,
    showOverflowPreview = false,
    ignoreElementOpacity = false,
  },
  ref
) {
  const { scaleSize } = useDesignScale();
  const canvasWidth = scaleSize(DIY_CANVAS_WIDTH) * displayScale;
  const canvasHeight = scaleSize(DIY_CANVAS_HEIGHT) * displayScale;
  const rootWidth = interactionWidth ?? canvasWidth;
  const rootHeight = interactionHeight ?? canvasHeight;
  const renderScale = canvasWidth / DIY_CANVAS_WIDTH;
  const interactionScale = renderScale * viewportScale;
  const scaleCanvasValue = (value: number) => scaleSize(value) * displayScale;
  const [resolvedCaseBaseImageUri, setResolvedCaseBaseImageUri] = useState(caseBaseImageUri);
  const [resolvedCaseBackImageUri, setResolvedCaseBackImageUri] = useState(caseBackImageUri);
  const [resolvedCaseLineImageUri, setResolvedCaseLineImageUri] = useState(caseLineImageUri);
  const [resolvedCaseMaskImageUri, setResolvedCaseMaskImageUri] = useState(caseMaskImageUri);
  const caseBackSource = resolvedCaseBackImageUri || resolvedCaseBaseImageUri
    ? { uri: resolvedCaseBackImageUri ?? resolvedCaseBaseImageUri ?? '' }
    : PHONE_CASE_IMAGE;
  const caseDisplaySource = resolvedCaseLineImageUri
    ? { uri: resolvedCaseLineImageUri }
    : caseBackSource;
  // In the fine editor the line drawing is the visible frame. The edit-mask
  // image is only a fallback for older models that do not provide modelDrawImg.
  const caseOverlaySource = resolvedCaseLineImageUri
    ? { uri: resolvedCaseLineImageUri }
    : resolvedCaseMaskImageUri
      ? { uri: resolvedCaseMaskImageUri }
      : undefined;
  const magSafeRingWidth = canvasWidth * 0.42;
  const magSafeRingHeight = magSafeRingWidth * (394 / 288);
  const magSafeRingLeft = (canvasWidth - magSafeRingWidth) / 2;
  const magSafeRingTop = canvasHeight * 0.47;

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
      resolveCachedDeviceAssetUri(caseLineImageUri, { strategy: 'fast', priority: 'high' }),
      resolveCachedDeviceAssetUri(caseMaskImageUri, { strategy: 'fast', priority: 'high' }),
    ]).then(([baseUri, backUri, lineUri, maskUri]) => {
      if (cancelled) {
        return;
      }

      setResolvedCaseBaseImageUri(baseUri || caseBaseImageUri);
      setResolvedCaseBackImageUri(backUri || caseBackImageUri);
      setResolvedCaseLineImageUri(lineUri || caseLineImageUri);
      setResolvedCaseMaskImageUri(maskUri || caseMaskImageUri);
    });

    return () => {
      cancelled = true;
    };
  }, [caseBackImageUri, caseBaseImageUri, caseLineImageUri, caseMaskImageUri]);

  /**
   * 渲染单个画布元素，使用优化的 memo 组件。
   */
  const renderElement = useCallback(
    (element: DiyElement, layerOpacity = 1, stableSlotKey = element.id) => {
      const isSelected = selectedElement?.id === element.id;
      const isInteractive = !interactiveSceneKey || element.scene === interactiveSceneKey;
      const renderElementValue =
        activeTransformOverride?.elementId === element.id
          ? {
              ...element,
              transform: activeTransformOverride.transform,
            }
          : element;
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
          layerOpacity={layerOpacity}
          assetUri={assetUri}
          scaleCanvasValue={stableScaleCanvasValue}
          onPress={() => onPressElement(element)}
          ignoreOpacity={ignoreElementOpacity}
        />
      );
    },
    [
      selectedElement?.id,
      activeTransformOverride,
      interactiveSceneKey,
      assetUriMap,
      renderScale,
      stableScaleCanvasValue,
      onPressElement,
      ignoreElementOpacity,
    ]
  );

  const renderOverflowPreviewElement = useCallback(
    (element: DiyElement, layerOpacity = 1) => {
      if (element.type !== 'image' && element.type !== 'cutout') {
        return null;
      }

      const renderElementValue =
        activeTransformOverride?.elementId === element.id
          ? {
              ...element,
              transform: activeTransformOverride.transform,
            }
          : element;
      const isSelected = selectedElement?.id === element.id;
      const isInteractive = !interactiveSceneKey || element.scene === interactiveSceneKey;

      return (
        <DiyCanvasElement
          key={`overflow-${element.id}`}
          element={renderElementValue}
          isSelected={isSelected}
          isInteractive={isInteractive}
          renderScale={renderScale}
          offsetX={canvasOffsetX}
          offsetY={canvasOffsetY}
          layerOpacity={layerOpacity * 0.3}
          assetUri={assetUriMap[element.assetId]}
          scaleCanvasValue={stableScaleCanvasValue}
          onPress={() => onPressElement(element)}
          disablePress={!isInteractive}
          ignoreOpacity={ignoreElementOpacity}
        />
      );
    },
    [
      activeTransformOverride,
      assetUriMap,
      canvasOffsetX,
      canvasOffsetY,
      ignoreElementOpacity,
      interactiveSceneKey,
      onPressElement,
      renderScale,
      selectedElement?.id,
      stableScaleCanvasValue,
    ]
  );

  // Keep the native child tree stable under MaskedView. Fabric can crash or
  // drop a layer when sibling order/zIndex changes, so ordering is represented
  // by fixed render slots: zIndex changes only replace slot props.
  // Keep hidden elements in their slots as transparent, non-interactive nodes.
  // Filtering them would shift every following native child and reintroduce the
  // same Fabric/MaskedView identity mismatch during visibility changes.
  const backgroundElements = getSortedElements(backgroundScene);
  const foregroundElements = getSortedElements(foregroundScene);
  const selectedElementForOverlay =
    selectedElement && activeTransformOverride?.elementId === selectedElement.id
      ? {
          ...selectedElement,
          transform: activeTransformOverride.transform,
        }
      : selectedElement;
  const selectedOverflowElement =
    showOverflowPreview &&
    !transparentBackground &&
    selectedElementForOverlay &&
    selectedElementForOverlay.visible &&
    (selectedElementForOverlay.type === 'image' || selectedElementForOverlay.type === 'cutout') &&
    (!interactiveSceneKey || selectedElementForOverlay.scene === interactiveSceneKey)
      ? selectedElementForOverlay
      : undefined;
  const emptyTapGesture = Gesture.Tap()
    .runOnJS(true)
    .maxDuration(260)
    .onEnd((_event, success) => {
      if (success) {
        onPressEmpty();
      }
    });
  const shouldClipLayersToCase = showCaseOverlay && !transparentBackground;
  const renderLayerContent = () => (
    <>
      <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0 }}>
        {showBackgroundLayer
          ? backgroundElements.map((element, index) =>
              renderElement(element, backgroundLayerOpacity, `background-layer-slot-${index}`)
            )
          : null}
      </View>

      <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0 }}>
        {showForegroundLayer
          ? foregroundElements.map((element, index) =>
              renderElement(element, 1, `foreground-layer-slot-${index}`)
            )
          : null}
      </View>
    </>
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
        overflow: 'visible',
      }}>
      <GestureDetector gesture={emptyTapGesture}>
        <View
          style={{
            position: 'absolute',
            left: canvasOffsetX,
            top: canvasOffsetY,
            width: canvasWidth,
            height: canvasHeight,
            backgroundColor: 'transparent',
          }}
        />
      </GestureDetector>

      {selectedOverflowElement ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0 }}>
          {renderOverflowPreviewElement(
            selectedOverflowElement,
            selectedOverflowElement.scene === 'background' ? backgroundLayerOpacity : 1
          )}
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
          overflow: transparentBackground ? 'visible' : 'hidden',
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
              resizeMode="contain"
              style={{
                position: 'absolute',
                inset: 0,
                width: canvasWidth,
                height: canvasHeight,
              }}
            />
          </View>
        ) : null}

        {shouldClipLayersToCase ? (
          <MaskedView
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: canvasWidth,
              height: canvasHeight,
            }}
            maskElement={
              <View style={{ width: canvasWidth, height: canvasHeight }}>
                <Image
                  source={caseBackSource}
                  resizeMode="contain"
                  style={{
                    width: canvasWidth,
                    height: canvasHeight,
                  }}
                />
              </View>
            }>
            {renderLayerContent()}
          </MaskedView>
        ) : (
          renderLayerContent()
        )}

        {showCaseOverlay && caseOverlaySource ? (
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
            <Image
              source={caseOverlaySource}
              resizeMode="contain"
              style={{
                position: 'absolute',
                inset: 0,
                width: canvasWidth,
                height: canvasHeight,
              }}
            />
          </View>
        ) : null}

        {showMagSafeRing ? (
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
            <Image
              source={MAGSAFE_RING_IMAGE}
              resizeMode="contain"
              style={{
                position: 'absolute',
                left: magSafeRingLeft,
                top: magSafeRingTop,
                width: magSafeRingWidth,
                height: magSafeRingHeight,
              }}
            />
          </View>
        ) : null}
      </View>

      {selectedElementForOverlay && selectedElementForOverlay.visible ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            inset: 0,
          }}>
          <DiyEditorSelectionOverlay
            element={selectedElementForOverlay}
            renderScale={renderScale}
            gestureScale={interactionScale}
            offsetX={canvasOffsetX}
            offsetY={canvasOffsetY}
            disabled={
              selectedElementForOverlay.locked ||
              (interactiveSceneKey ? selectedElementForOverlay.scene !== interactiveSceneKey : false)
            }
            onBeginGesture={onBeginGesture}
            onUpdateTransform={onUpdateTransform}
            onFinishGesture={onFinishGesture}
            onDelete={onDeleteSelected}
            onSelectTransformMode={onSelectTransformMode}
            onDoubleTap={
              selectedElementForOverlay.type === 'text' ? onDoubleTapSelectedText : undefined
            }
          />
        </View>
      ) : null}
    </View>
  );
});

DiyEditorCanvasBase.displayName = 'DiyEditorCanvas';

export const DiyEditorCanvas = memo(DiyEditorCanvasBase);
