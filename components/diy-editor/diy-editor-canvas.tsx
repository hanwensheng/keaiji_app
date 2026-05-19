import { forwardRef, memo } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import type { DiyElement, DiyScene } from '@/features/diy-editor/types';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy-editor/constants';
import { useDesignScale } from '@/hooks/use-design-scale';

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
  const cameraBlockWidth = scaleCanvasValue(198);
  const cameraBlockHeight = scaleCanvasValue(112);
  const hasCaseArtwork = Boolean(
    caseBackImageUri || caseBaseImageUri || caseMaterialImageUri || caseMaskImageUri
  );
  const caseBackSource = caseBackImageUri || caseBaseImageUri
    ? { uri: caseBackImageUri ?? caseBaseImageUri ?? '' }
    : PHONE_CASE_IMAGE;
  const caseMaterialSource = caseMaterialImageUri ? { uri: caseMaterialImageUri } : undefined;
  const caseMaskSource = caseMaskImageUri ? { uri: caseMaskImageUri } : undefined;
  const magSafeRingWidth = canvasWidth * 0.42;
  const magSafeRingHeight = magSafeRingWidth * (394 / 288);
  const magSafeRingLeft = (canvasWidth - magSafeRingWidth) / 2;
  const magSafeRingTop = canvasHeight * 0.47;
  /**
   * 渲染单个画布元素。
   */
  const renderElement = (element: DiyElement, layerOpacity = 1) => {
    const isSelected = selectedElement?.id === element.id;
    const isInteractive = !interactiveSceneKey || element.scene === interactiveSceneKey;
    const baseStyle = {
      position: 'absolute' as const,
      left: element.transform.x * renderScale,
      top: element.transform.y * renderScale,
      width: element.transform.width * renderScale,
      height: element.transform.height * renderScale,
      opacity: element.visible ? element.opacity : 0,
      transform: [
        { scaleX: element.transform.flipX ? -1 : 1 },
        { scaleY: element.transform.flipY ? -1 : 1 },
        { rotate: `${element.transform.rotation}deg` },
      ],
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    };

    if (element.type === 'image' || element.type === 'cutout') {
      const assetUri = assetUriMap[element.assetId];
      const imageSource = assetUri ? { uri: assetUri } : undefined;

      return (
        <Pressable
          key={element.id}
          disabled={!element.visible || isSelected || !isInteractive}
          onPress={isSelected ? undefined : () => onPressElement(element)}
          style={[baseStyle, { opacity: (element.visible ? element.opacity : 0) * layerOpacity }]}>
          {imageSource ? (
            <Image
              source={imageSource}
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

    if (element.type === 'text') {
      if (isSelected) {
        return (
          <View key={element.id} style={baseStyle}>
            <Text
              style={{
                width: '100%',
                fontSize: element.fontSize * renderScale,
                lineHeight: element.fontSize * renderScale * 1.25,
                color: element.color,
                textAlign: element.align,
                fontFamily: element.fontFamily,
                fontWeight: element.fontWeight,
              }}>
              {element.text}
            </Text>
          </View>
        );
      }

      return (
        <Pressable
          key={element.id}
          disabled={!element.visible || !isInteractive}
          onPress={() => onPressElement(element)}
          style={[baseStyle, { opacity: (element.visible ? element.opacity : 0) * layerOpacity }]}>
          <Text
            style={{
              width: '100%',
              fontSize: element.fontSize * renderScale,
              lineHeight: element.fontSize * renderScale * 1.25,
              color: element.color,
              textAlign: element.align,
              fontFamily: element.fontFamily,
              fontWeight: element.fontWeight,
            }}>
            {element.text}
          </Text>
        </Pressable>
      );
    }

    if (element.type === 'sticker') {
      if (!element.imageUri) {
        return null;
      }

      if (isSelected) {
        return (
          <View key={element.id} style={baseStyle}>
            <Image
              source={{ uri: element.imageUri }}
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
          onPress={() => onPressElement(element)}
          style={[baseStyle, { opacity: (element.visible ? element.opacity : 0) * layerOpacity }]}>
          <Image
            source={{ uri: element.imageUri }}
            resizeMode="contain"
            style={{
              width: '100%',
              height: '100%',
            }}
          />
        </Pressable>
      );
    }

    if (isSelected) {
      return (
        <View key={element.id} style={baseStyle}>
          <View />
        </View>
      );
    }

    return (
      <Pressable
        key={element.id}
        disabled={!element.visible}
        onPress={() => onPressElement(element)}
        style={baseStyle}>
        <View />
      </Pressable>
    );
  };

  const backgroundElements = backgroundScene.elements
    .filter((item) => item.visible)
    .sort((left, right) => left.zIndex - right.zIndex);
  const foregroundElements = foregroundScene.elements
    .filter((item) => item.visible)
    .sort((left, right) => left.zIndex - right.zIndex);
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
        backgroundColor: transparentBackground ? 'rgba(0,0,0,0)' : '#DDDDDD',
        borderWidth: transparentBackground ? 0 : 1,
        borderColor: '#CCCCCC',
        overflow: 'hidden',
      }}>
      {!transparentBackground ? (
        <View
          style={{
            position: 'absolute',
            inset: scaleCanvasValue(1),
            borderRadius: innerRadius,
            backgroundColor: 'rgba(255,255,255,0.6)',
          }}
        />
      ) : null}

      {!transparentBackground ? (
        <View
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: innerRadius,
            backgroundColor: '#FFFFFF',
          }}
        />
      ) : null}

      {showCaseOverlay ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          <Image
            source={caseBackSource}
            resizeMode="cover"
            style={{
              position: 'absolute',
              inset: 0,
              width: canvasWidth,
              height: canvasHeight,
            }}
          />
          {caseMaterialSource ? (
            <Image
              source={caseMaterialSource}
              resizeMode="cover"
              style={{
                position: 'absolute',
                inset: 0,
                width: canvasWidth,
                height: canvasHeight,
              }}
            />
          ) : null}
        </View>
      ) : null}

      <Pressable
        onPress={onPressEmpty}
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: 'transparent',
        }}
      />

      {!hasCaseArtwork ? (
        <>
          <View
            style={{
              position: 'absolute',
              left: scaleCanvasValue(10),
              top: scaleCanvasValue(10),
              width: cameraBlockWidth,
              height: cameraBlockHeight,
              borderRadius: scaleCanvasValue(28),
              backgroundColor: '#DDDDDD',
              borderWidth: 1,
              borderColor: '#CCCCCC',
            }}
          />

          <View
            style={{
              position: 'absolute',
              left: scaleCanvasValue(18),
              top: scaleCanvasValue(18),
              width: scaleCanvasValue(44),
              height: scaleCanvasValue(44),
              borderRadius: scaleCanvasValue(22),
              backgroundColor: '#FFFFFF',
              borderWidth: 1,
              borderColor: '#D0D0D0',
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: scaleCanvasValue(18),
              top: scaleCanvasValue(66),
              width: scaleCanvasValue(44),
              height: scaleCanvasValue(44),
              borderRadius: scaleCanvasValue(22),
              backgroundColor: '#FFFFFF',
              borderWidth: 1,
              borderColor: '#D0D0D0',
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: scaleCanvasValue(74),
              top: scaleCanvasValue(38),
              width: scaleCanvasValue(44),
              height: scaleCanvasValue(44),
              borderRadius: scaleCanvasValue(22),
              backgroundColor: '#FFFFFF',
              borderWidth: 1,
              borderColor: '#D0D0D0',
            }}
          />
          <View
            style={{
              position: 'absolute',
              right: scaleCanvasValue(20),
              top: scaleCanvasValue(20),
              width: scaleCanvasValue(18),
              height: scaleCanvasValue(18),
              borderRadius: scaleCanvasValue(9),
              backgroundColor: '#FFFFFF',
              borderWidth: 1,
              borderColor: '#D0D0D0',
            }}
          />
          <View
            style={{
              position: 'absolute',
              right: scaleCanvasValue(20),
              top: scaleCanvasValue(80),
              width: scaleCanvasValue(18),
              height: scaleCanvasValue(18),
              borderRadius: scaleCanvasValue(9),
              backgroundColor: '#FFFFFF',
              borderWidth: 1,
              borderColor: '#D0D0D0',
            }}
          />
        </>
      ) : null}

      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          inset: 0,
        }}>
        {showBackgroundLayer
          ? backgroundElements.map((element) => renderElement(element, backgroundLayerOpacity))
          : null}
      </View>

      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          inset: 0,
        }}>
        {showForegroundLayer ? foregroundElements.map((element) => renderElement(element, 1)) : null}
      </View>

      {showCaseOverlay && caseMaskSource ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          <Image
            source={caseMaskSource}
            resizeMode="cover"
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

      {selectedElement && selectedElement.visible ? (
        <DiyEditorSelectionOverlay
          element={selectedElement}
          renderScale={renderScale}
          gestureScale={interactionScale}
          disabled={
            selectedElement.locked ||
            (interactiveSceneKey ? selectedElement.scene !== interactiveSceneKey : false)
          }
          onBeginGesture={onBeginGesture}
          onUpdateTransform={onUpdateTransform}
          onFinishGesture={onFinishGesture}
          onDelete={onDeleteSelected}
          onDoubleTap={
            selectedElement.type === 'text' ? onDoubleTapSelectedText : undefined
          }
        />
      ) : null}
    </View>
  );
});

DiyEditorCanvasBase.displayName = 'DiyEditorCanvas';

export const DiyEditorCanvas = memo(DiyEditorCanvasBase);
