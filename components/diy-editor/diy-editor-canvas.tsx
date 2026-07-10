import { forwardRef, memo, useCallback, useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import type { DiyElement, DiyScene } from '@/features/diy-editor/types';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy-editor/constants';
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
  /** 画布视口缩放系数，用于把手势位移换算回逻辑坐标。 */
  viewportScale?: number;
  /** 视觉显示缩放，仅影响画布在页面里的展示大小。 */
  displayScale?: number;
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
  /** 手机壳材质图，固定覆盖在机型图上方，不参与编辑。 */
  caseMaterialImageUri?: string;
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
    viewportScale = 1,
    displayScale = 1,
    interactiveSceneKey,
    backgroundLayerOpacity = 1,
    showBackgroundLayer = true,
    showForegroundLayer = true,
    showCaseOverlay = true,
    caseBaseImageUri,
    caseBackImageUri,
    caseMaterialImageUri,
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
  const renderScale = canvasWidth / DIY_CANVAS_WIDTH;
  const interactionScale = renderScale * viewportScale;
  const scaleCanvasValue = (value: number) => scaleSize(value) * displayScale;
  const outerRadius = scaleCanvasValue(40);
  const innerRadius = scaleCanvasValue(38);
  const [resolvedCaseBaseImageUri, setResolvedCaseBaseImageUri] = useState(caseBaseImageUri);
  const [resolvedCaseBackImageUri, setResolvedCaseBackImageUri] = useState(caseBackImageUri);
  const [resolvedCaseMaterialImageUri, setResolvedCaseMaterialImageUri] = useState(caseMaterialImageUri);
  const [resolvedCaseMaskImageUri, setResolvedCaseMaskImageUri] = useState(caseMaskImageUri);
  const caseBackSource = resolvedCaseBackImageUri || resolvedCaseBaseImageUri
    ? { uri: resolvedCaseBackImageUri ?? resolvedCaseBaseImageUri ?? '' }
    : PHONE_CASE_IMAGE;
  const caseMaterialSource = resolvedCaseMaterialImageUri ? { uri: resolvedCaseMaterialImageUri } : undefined;
  const caseMaskSource = resolvedCaseMaskImageUri ? { uri: resolvedCaseMaskImageUri } : undefined;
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
      resolveCachedDeviceAssetUri(caseMaterialImageUri, { strategy: 'fast', priority: 'high' }),
      resolveCachedDeviceAssetUri(caseMaskImageUri, { strategy: 'fast', priority: 'high' }),
    ]).then(([baseUri, backUri, materialUri, maskUri]) => {
      if (cancelled) {
        return;
      }

      setResolvedCaseBaseImageUri(baseUri || caseBaseImageUri);
      setResolvedCaseBackImageUri(backUri || caseBackImageUri);
      setResolvedCaseMaterialImageUri(materialUri || caseMaterialImageUri);
      setResolvedCaseMaskImageUri(maskUri || caseMaskImageUri);
    });

    return () => {
      cancelled = true;
    };
  }, [caseBackImageUri, caseBaseImageUri, caseMaskImageUri, caseMaterialImageUri]);

  /**
   * 渲染单个画布元素，使用优化的 memo 组件。
   */
  const renderElement = useCallback(
    (element: DiyElement, layerOpacity = 1) => {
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
          key={element.id}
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

      return (
        <DiyCanvasElement
          key={`overflow-${element.id}`}
          element={renderElementValue}
          isSelected={false}
          isInteractive={false}
          renderScale={renderScale}
          layerOpacity={layerOpacity * 0.3}
          assetUri={assetUriMap[element.assetId]}
          scaleCanvasValue={stableScaleCanvasValue}
          onPress={() => {}}
          disablePress
          ignoreOpacity={ignoreElementOpacity}
        />
      );
    },
    [activeTransformOverride, assetUriMap, ignoreElementOpacity, renderScale, stableScaleCanvasValue]
  );

  const backgroundElements = backgroundScene.elements
    .filter((item) => item.visible)
    .sort((left, right) => left.zIndex - right.zIndex);
  const foregroundElements = foregroundScene.elements
    .filter((item) => item.visible)
    .sort((left, right) => left.zIndex - right.zIndex);
  const selectedElementForOverlay =
    selectedElement && activeTransformOverride?.elementId === selectedElement.id
      ? {
          ...selectedElement,
          transform: activeTransformOverride.transform,
        }
      : selectedElement;
  const emptyTapGesture = Gesture.Tap()
    .runOnJS(true)
    .maxDuration(260)
    .onEnd((_event, success) => {
      if (success) {
        onPressEmpty();
      }
    });

  return (
    <View
      ref={ref}
      collapsable={false}
      renderToHardwareTextureAndroid={transparentBackground}
      needsOffscreenAlphaCompositing={transparentBackground}
      style={{
        width: canvasWidth,
        height: canvasHeight,
        borderRadius: outerRadius,
        // backgroundColor: transparentBackground ? 'rgba(0,0,0,0)' : '#DDDDDD',
        // borderWidth: transparentBackground ? 0 : 1,
        // borderColor: '#CCCCCC',
        overflow: 'visible',
      }}>
      <GestureDetector gesture={emptyTapGesture}>
        <View
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'transparent',
          }}
        />
      </GestureDetector>

      {showOverflowPreview && !transparentBackground ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          <View style={{ position: 'absolute', inset: 0 }}>
            {showBackgroundLayer
              ? backgroundElements.map((element) => renderOverflowPreviewElement(element, backgroundLayerOpacity))
              : null}
          </View>
          <View style={{ position: 'absolute', inset: 0 }}>
            {showForegroundLayer
              ? foregroundElements.map((element) => renderOverflowPreviewElement(element, 1))
              : null}
          </View>
        </View>
      ) : null}

      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: outerRadius,
          overflow: 'hidden',
        }}>
        {!transparentBackground ? (
        <View
          style={{
            position: 'absolute',
            inset: scaleCanvasValue(1),
            borderRadius: innerRadius,
            // backgroundColor: 'rgba(255,255,255,0.6)',
          }}
        />
        ) : null}

        {!transparentBackground ? (
        <View
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: innerRadius,
            // backgroundColor: '#FFFFFF',
          }}
        />
        ) : null}

      {showCaseOverlay ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', inset: 0 }}>
          <Image
            source={caseBackSource}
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

      {showCaseOverlay && caseMaterialSource ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', inset: 0 }}>
          <Image
            source={caseMaterialSource}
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

      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', inset: 0 }}>
        {showBackgroundLayer
          ? backgroundElements.map((element) => renderElement(element, backgroundLayerOpacity))
          : null}
      </View>

      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', inset: 0 }}>
        {showForegroundLayer ? foregroundElements.map((element) => renderElement(element, 1)) : null}
      </View>

      {showCaseOverlay && caseMaskSource ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', inset: 0 }}>
          <Image
              source={caseMaskSource}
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
        <View
          pointerEvents="none"
          style={{ position: 'absolute', inset: 0 }}>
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
          style={{ position: 'absolute', inset: 0 }}>
          <DiyEditorSelectionOverlay
            element={selectedElementForOverlay}
            renderScale={renderScale}
            gestureScale={interactionScale}
            disabled={
              selectedElementForOverlay.locked ||
              (interactiveSceneKey ? selectedElementForOverlay.scene !== interactiveSceneKey : false)
            }
            onBeginGesture={onBeginGesture}
            onUpdateTransform={onUpdateTransform}
            onFinishGesture={onFinishGesture}
            onDelete={onDeleteSelected}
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
