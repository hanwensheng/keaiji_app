import { useEffect, useRef, useState } from 'react';
import * as Device from 'expo-device';
import { Animated, Easing, Image, Pressable, Text, View, type ImageSourcePropType } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { PhoneCaseDesignPreview, PhoneCaseEffectStageViewer, type PhoneCaseEffectStageModel } from '@/components/phone-case';
import type { CatalogEffectMediaItem, CatalogEffectRenderMode } from '@/features/catalog';
import { getCatalogEffectMediaModelCounter } from '@/features/catalog';
import { CASE_3D_DEFAULT_RENDER_QUALITY } from '@/features/case-3d';
import { useDesignScale } from '@/hooks/use-design-scale';

const CENTER_MODEL_CAMERA_FIT_SCALE = 1.08;
const SIDE_MODEL_CAMERA_FIT_SCALE = 1.12;
const SIDE_MODEL_CLIP_RATIO = 0.08;
const SIDE_MODEL_HEIGHT_TO_WIDTH_RATIO = 0.42;
const CARD_STAGE_TRANSITION_MS = 360;

type EffectMediaStageProps = {
  items: CatalogEffectMediaItem[];
  mediaIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onDoublePressCenter?: () => void;
  showCounter?: boolean;
  stageHeight?: number;
  renderMode?: CatalogEffectRenderMode;
  sidePreviewMode?: 'image' | 'model';
  activeModelCacheStrategy?: ModelCacheStrategy;
  activeRenderQuality?: ModelRenderQuality;
  deferActiveModelMount?: boolean;
  renderActiveOnly?: boolean;
  preferStageViewer?: boolean;
  stagePreloadRadius?: number;
  layout?: {
    centerWidth: number;
    centerHeight: number;
    sideWidth: number;
    sideHeight: number;
    centerTop?: number;
    sideTop?: number;
    sideGap?: number;
    sideVisibleWidth?: number;
    sideInnerEdgeInset?: number;
    sideClipRatio?: number;
    centerCameraFitScale?: number;
    sideCameraFitScale?: number;
    arrowHorizontalInset?: number;
    counterGap?: number;
  };
};

type ModelPoolPlacement = 'center' | 'left' | 'right' | 'hidden';
type ModelRenderQuality = 'custom' | 'high' | 'balanced' | 'performance' | 'low';
type ModelCacheStrategy = 'fast' | 'cache-first' | 'smart';
const MODEL_STAGE_AUTO_ROTATE_DELAY_MS = 400;
const LOW_MEMORY_BYTES = 4 * 1024 * 1024 * 1024;

function shouldUseConservativeModelQuality(screenWidth: number) {
  const deviceYearClass = Device.deviceYearClass ?? new Date().getFullYear();
  const totalMemory = Device.totalMemory ?? Number.MAX_SAFE_INTEGER;

  return screenWidth <= 360 || deviceYearClass <= 2020 || totalMemory <= LOW_MEMORY_BYTES;
}

function wrapIndex(index: number, length: number) {
  if (length <= 0) {
    return 0;
  }

  return (index + length) % length;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getEstimatedSideModelWidth(viewerWidth: number, viewerHeight: number) {
  return clamp(
    viewerHeight * SIDE_MODEL_HEIGHT_TO_WIDTH_RATIO,
    viewerWidth * 0.34,
    viewerWidth * 0.62
  );
}

function getSideModelTranslateX(
  placement: 'left' | 'right',
  viewerWidth: number,
  viewerHeight: number,
  clipWidth: number,
  innerEdgeInset: number
) {
  const estimatedModelWidth = getEstimatedSideModelWidth(viewerWidth, viewerHeight);
  const modelLeft = Math.max(0, (viewerWidth - estimatedModelWidth) / 2);
  const modelRight = Math.min(viewerWidth, modelLeft + estimatedModelWidth);

  return placement === 'left'
    ? clipWidth - innerEdgeInset - modelRight
    : innerEdgeInset - modelLeft;
}

function getSideClipRadiusStyle(placement: ModelPoolPlacement | 'left' | 'right', borderRadius: number) {
  if (placement === 'left') {
    return {
      borderTopLeftRadius: borderRadius,
      borderBottomLeftRadius: borderRadius,
      borderTopRightRadius: 0,
      borderBottomRightRadius: 0,
    };
  }

  if (placement === 'right') {
    return {
      borderTopLeftRadius: 0,
      borderBottomLeftRadius: 0,
      borderTopRightRadius: borderRadius,
      borderBottomRightRadius: borderRadius,
    };
  }

  return {
    borderRadius,
  };
}

function getMediaImageSource(item?: CatalogEffectMediaItem): ImageSourcePropType | undefined {
  return item?.imageUri ? { uri: item.imageUri } : undefined;
}

function getImageSideItem(item: CatalogEffectMediaItem | undefined, renderMode: CatalogEffectRenderMode) {
  if (!item || item.type === 'image') {
    return item;
  }

  if ((renderMode === 'mixed' || renderMode === 'model') && item.imageUri) {
    return {
      key: `${item.key}-image-side`,
      type: 'image' as const,
      imageUri: item.imageUri,
      modelSequenceIndex: item.modelSequenceIndex,
    };
  }

  return item;
}

function BackChevron({ direction, size, color = '#222222' }: { direction: 'left' | 'right'; size: number; color?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      style={{ transform: [{ scaleX: direction === 'left' ? 1 : -1 }] }}>
      <Path
        d="M20.5 11L14 18L20.5 25"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ArrowButton({
  direction,
  size,
  onPress,
  dark = false,
}: {
  direction: 'left' | 'right';
  size: number;
  onPress: () => void;
  dark?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={12}
      onPress={onPress}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: dark ? 'rgba(255,255,255,0.18)' : '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#15171E',
        shadowOpacity: 0.08,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 3,
      }}>
      <BackChevron direction={direction} size={size} color={dark ? '#FFFFFF' : '#222222'} />
    </Pressable>
  );
}

function SidePreview({
  item,
  clipWidth,
  viewerWidth,
  contentWidth,
  height,
  borderRadius,
  innerEdgeInset,
  renderQuality,
  sidePreviewMode,
  placement = 'left',
  opacity = 1,
}: {
  item?: CatalogEffectMediaItem;
  clipWidth: number;
  viewerWidth: number;
  contentWidth: number;
  height: number;
  borderRadius: number;
  innerEdgeInset: number;
  renderQuality: ModelRenderQuality;
  sidePreviewMode: 'image' | 'model';
  placement?: 'left' | 'right';
  opacity?: number;
}) {
  const source = getMediaImageSource(item);
  const modelTranslateX = getSideModelTranslateX(placement, viewerWidth, height, clipWidth, innerEdgeInset);
  const canShowModel = sidePreviewMode === 'model' && item?.type === 'model' && Boolean(item.modelUrl);
  const canShowImage = Boolean(source);
  const sideClipRadiusStyle = getSideClipRadiusStyle(placement, borderRadius);
  const imageTranslateX = placement === 'left' ? clipWidth - contentWidth : 0;

  return (
    <View
      pointerEvents="none"
      style={{
        width: clipWidth,
        height,
        alignItems: 'flex-start',
        justifyContent: 'center',
        backgroundColor: canShowImage ? 'transparent' : '#000000',
        overflow: 'hidden',
        opacity,
        ...sideClipRadiusStyle,
      }}>
      {canShowModel ? (
        <PhoneCaseDesignPreview
          modelUrl={item?.type === 'model' ? item.modelUrl : undefined}
          renderModelAsAuthored
          autoRotateOnReady={false}
          cameraFitScale={SIDE_MODEL_CAMERA_FIT_SCALE}
          backgroundColor="#000000"
          presentationMode="black"
          renderQuality={renderQuality}
          modelCacheStrategy="fast"
          suppressModelFallback
          allowZRotation={false}
          style={{
            width: viewerWidth,
            height: '100%',
            backgroundColor: '#000000',
            transform: [{ translateX: modelTranslateX }],
            ...sideClipRadiusStyle,
          }}
        />
      ) : canShowImage && source ? (
        <Image
          source={source}
          resizeMode="cover"
          style={{
            width: contentWidth,
            height: '100%',
            transform: [{ translateX: imageTranslateX }],
          }}
        />
      ) : (
        <View
          style={{
            width: '100%',
            height: '100%',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text style={{ color: 'rgba(255,255,255,0.62)', fontSize: 12 }}>暂无预览</Text>
        </View>
      )}
    </View>
  );
}

function FadingSidePreview({
  item,
  left,
  top,
  clipWidth,
  viewerWidth,
  contentWidth,
  height,
  borderRadius,
  innerEdgeInset,
  renderQuality,
  sidePreviewMode,
  placement,
}: {
  item?: CatalogEffectMediaItem;
  left: number;
  top: number;
  clipWidth: number;
  viewerWidth: number;
  contentWidth: number;
  height: number;
  borderRadius: number;
  innerEdgeInset: number;
  renderQuality: ModelRenderQuality;
  sidePreviewMode: 'image' | 'model';
  placement: 'left' | 'right';
}) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    opacity.setValue(0.7);
    Animated.timing(opacity, {
      toValue: 1,
      duration: CARD_STAGE_TRANSITION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [item?.key, opacity]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top,
        opacity,
        zIndex: 6,
        elevation: 6,
      }}>
      <SidePreview
        item={item}
        clipWidth={clipWidth}
        viewerWidth={viewerWidth}
        contentWidth={contentWidth}
        height={height}
        borderRadius={borderRadius}
        innerEdgeInset={innerEdgeInset}
        renderQuality={renderQuality}
        sidePreviewMode={sidePreviewMode}
        placement={placement}
      />
    </Animated.View>
  );
}

function FadingCenterPreview({
  item,
  width,
  height,
  cameraFitScale,
  renderQuality,
  modelCacheStrategy,
  deferModelMount,
  borderRadius,
  onDoublePress,
}: {
  item?: CatalogEffectMediaItem;
  width: number;
  height: number;
  cameraFitScale: number;
  renderQuality: ModelRenderQuality;
  modelCacheStrategy: ModelCacheStrategy;
  deferModelMount: boolean;
  borderRadius: number;
  onDoublePress?: () => void;
}) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    opacity.setValue(0);
    Animated.timing(opacity, {
      toValue: 1,
      duration: CARD_STAGE_TRANSITION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [item?.key, opacity]);

  return (
    <Animated.View style={{ opacity }}>
      <CenterPreview
        item={item}
        width={width}
        height={height}
        cameraFitScale={cameraFitScale}
        renderQuality={renderQuality}
        modelCacheStrategy={modelCacheStrategy}
        deferModelMount={deferModelMount}
        borderRadius={borderRadius}
        onDoublePress={onDoublePress}
      />
    </Animated.View>
  );
}

function CenterPreview({
  item,
  width,
  height,
  onDoublePress,
  renderQuality = CASE_3D_DEFAULT_RENDER_QUALITY,
  modelCacheStrategy = 'fast',
  deferModelMount = true,
  cameraFitScale = CENTER_MODEL_CAMERA_FIT_SCALE,
  borderRadius = 0,
}: {
  item?: CatalogEffectMediaItem;
  width: number;
  height: number;
  onDoublePress?: () => void;
  renderQuality?: ModelRenderQuality;
  modelCacheStrategy?: ModelCacheStrategy;
  deferModelMount?: boolean;
  cameraFitScale?: number;
  borderRadius?: number;
}) {
  const source = getMediaImageSource(item);

  if (item?.type === 'image') {
    return (
      <View
        style={{
          width,
          height,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius,
          overflow: 'hidden',
        }}>
        {source ? (
          <Image source={source} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        ) : (
          <Text style={{ color: 'rgba(255,255,255,0.62)', fontSize: 12 }}>暂无预览</Text>
        )}
      </View>
    );
  }

  return (
    <View
      style={{
        width,
        height,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius,
        overflow: 'hidden',
      }}>
      <PhoneCaseDesignPreview
        modelUrl={item?.type === 'model' ? item.modelUrl : undefined}
        renderModelAsAuthored
        autoRotateOnReady
        cameraFitScale={cameraFitScale}
        deferModelMount={deferModelMount}
        backgroundColor="#000000"
        presentationMode="blackGrid"
        renderQuality={renderQuality}
        modelCacheStrategy={modelCacheStrategy}
        expectModel={item?.type === 'model'}
        suppressModelFallback
        onDoublePress={onDoublePress}
        allowZRotation={false}
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: '#000000',
          borderRadius,
        }}
        imageStyle={{
          width: '100%',
          height: '100%',
        }}
      />
    </View>
  );
}

function getModelPoolPlacement(index: number, safeIndex: number, length: number): ModelPoolPlacement {
  if (index === safeIndex) {
    return 'center';
  }

  if (length === 2 && index !== safeIndex) {
    return 'right';
  }

  if (index === wrapIndex(safeIndex - 1, length)) {
    return 'left';
  }

  if (index === wrapIndex(safeIndex + 1, length)) {
    return 'right';
  }

  return 'hidden';
}

function ModelPreviewPoolItem({
  item,
  placement,
  poolPlacement,
  variant,
  centerWebViewLeft,
  centerTop,
  centerWebViewWidth,
  centerHeight,
  centerCameraFitScale,
  leftSideLeft,
  rightSideLeft,
  sideTop,
  sideHeight,
  sideClipWidth,
  borderRadius,
  sideInnerEdgeInset,
  sideCameraFitScale,
  shouldAutoRotate,
  centerRenderQuality,
  sideRenderQuality,
  onDoublePressCenter,
}: {
  item: CatalogEffectMediaItem;
  placement: ModelPoolPlacement;
  poolPlacement: ModelPoolPlacement;
  variant: 'center' | 'side';
  centerWebViewLeft: number;
  centerTop: number;
  centerWebViewWidth: number;
  centerHeight: number;
  centerCameraFitScale: number;
  leftSideLeft: number;
  rightSideLeft: number;
  sideTop: number;
  sideHeight: number;
  sideClipWidth: number;
  borderRadius: number;
  sideInnerEdgeInset: number;
  sideCameraFitScale: number;
  shouldAutoRotate: boolean;
  centerRenderQuality: ModelRenderQuality;
  sideRenderQuality: ModelRenderQuality;
  onDoublePressCenter?: () => void;
}) {
  const isCenter = variant === 'center' && placement === 'center';
  const isVisibleSide = placement === 'left' || placement === 'right';
  const isHidden = placement === 'hidden';
  const isSideVariant = variant === 'side';
  const viewerBackgroundColor = isSideVariant ? 'transparent' : '#000000';
  const targetWidth = variant === 'center' ? centerWebViewWidth : sideClipWidth;
  const targetHeight = variant === 'center' ? centerHeight : sideHeight;
  const sideInnerTranslateX = isVisibleSide
    ? getSideModelTranslateX(placement, centerWebViewWidth, sideHeight, sideClipWidth, sideInnerEdgeInset)
    : 0;
  const hiddenSideLeft = centerWebViewLeft + centerWebViewWidth / 2 - sideClipWidth / 2;
  const targetLeft =
    variant === 'center'
      ? centerWebViewLeft
      : placement === 'left'
        ? leftSideLeft
        : placement === 'right'
          ? rightSideLeft
          : hiddenSideLeft;
  const targetTop = variant === 'center' ? centerTop : sideTop;
  const targetOpacity = isCenter || (variant === 'side' && isVisibleSide) ? 1 : 0;
  const opacity = useRef(new Animated.Value(targetOpacity)).current;
  const clipRadiusStyle = variant === 'center'
    ? { borderRadius: 0 }
    : getSideClipRadiusStyle(placement, borderRadius);

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: targetOpacity,
      duration: CARD_STAGE_TRANSITION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [opacity, targetOpacity]);

  return (
    <Animated.View
      pointerEvents={isCenter ? 'auto' : 'none'}
      style={{
        position: 'absolute',
        left: targetLeft,
        top: targetTop,
        width: targetWidth,
        height: targetHeight,
        alignItems: variant === 'center' ? 'center' : 'flex-start',
        justifyContent: 'center',
        opacity,
        overflow: 'hidden',
        backgroundColor: isHidden || isSideVariant ? 'transparent' : '#000000',
        zIndex: variant === 'center' ? 2 : isVisibleSide ? 8 : 0,
        elevation: variant === 'center' ? 2 : isVisibleSide ? 8 : 0,
        ...clipRadiusStyle,
      }}>
      <PhoneCaseDesignPreview
        modelUrl={item.type === 'model' ? item.modelUrl : undefined}
        renderModelAsAuthored
        autoRotateOnReady={variant === 'center' && shouldAutoRotate}
        cameraFitScale={variant === 'center' ? centerCameraFitScale : sideCameraFitScale}
        backgroundColor={viewerBackgroundColor}
        presentationMode={variant === 'center' ? 'blackGrid' : 'transparent'}
        renderQuality={variant === 'center' ? centerRenderQuality : sideRenderQuality}
        modelCacheStrategy="fast"
        expectModel={item.type === 'model'}
        suppressModelFallback
        onDoublePress={variant === 'center' ? onDoublePressCenter : undefined}
        allowZRotation={false}
        style={{
          width: variant === 'center' ? '100%' : centerWebViewWidth,
          height: '100%',
          backgroundColor: viewerBackgroundColor,
          transform: variant === 'center' ? [] : [{ translateX: sideInnerTranslateX }],
          ...clipRadiusStyle,
        }}
      />
    </Animated.View>
  );
}

function ModelPreviewPool({
  items,
  safeIndex,
  centerWebViewLeft,
  centerTop,
  centerWebViewWidth,
  centerHeight,
  centerCameraFitScale,
  leftSideLeft,
  rightSideLeft,
  sideTop,
  sideHeight,
  sideClipWidth,
  borderRadius,
  sideInnerEdgeInset,
  sideCameraFitScale,
  centerRenderQuality,
  sideRenderQuality,
  onDoublePressCenter,
}: {
  items: CatalogEffectMediaItem[];
  safeIndex: number;
  centerWebViewLeft: number;
  centerTop: number;
  centerWebViewWidth: number;
  centerHeight: number;
  centerCameraFitScale: number;
  leftSideLeft: number;
  rightSideLeft: number;
  sideTop: number;
  sideHeight: number;
  sideClipWidth: number;
  borderRadius: number;
  sideInnerEdgeInset: number;
  sideCameraFitScale: number;
  centerRenderQuality: ModelRenderQuality;
  sideRenderQuality: ModelRenderQuality;
  onDoublePressCenter?: () => void;
}) {
  const [settledIndex, setSettledIndex] = useState(safeIndex);
  const previousSafeIndexRef = useRef(safeIndex);

  useEffect(() => {
    if (previousSafeIndexRef.current === safeIndex) {
      return;
    }

    previousSafeIndexRef.current = safeIndex;
    setSettledIndex(-1);

    const settleTimer = setTimeout(() => {
      setSettledIndex(safeIndex);
    }, MODEL_STAGE_AUTO_ROTATE_DELAY_MS);

    return () => {
      clearTimeout(settleTimer);
    };
  }, [safeIndex]);

  return (
    <>
      {items.map((item, index) => {
        const placement = getModelPoolPlacement(index, safeIndex, items.length);

        return (
          <ModelPreviewPoolItem
            key={`${item.key}-center`}
            item={item}
            placement={index === safeIndex ? 'center' : 'hidden'}
            poolPlacement={placement}
            variant="center"
            centerWebViewLeft={centerWebViewLeft}
            centerTop={centerTop}
            centerWebViewWidth={centerWebViewWidth}
            centerHeight={centerHeight}
            centerCameraFitScale={centerCameraFitScale}
            leftSideLeft={leftSideLeft}
            rightSideLeft={rightSideLeft}
            sideTop={sideTop}
            sideHeight={sideHeight}
            sideClipWidth={sideClipWidth}
            borderRadius={borderRadius}
            sideInnerEdgeInset={sideInnerEdgeInset}
            sideCameraFitScale={sideCameraFitScale}
            shouldAutoRotate={placement === 'center' && index === settledIndex}
            centerRenderQuality={centerRenderQuality}
            sideRenderQuality={sideRenderQuality}
            onDoublePressCenter={onDoublePressCenter}
          />
        );
      })}
      {items.map((item, index) => {
        const placement = getModelPoolPlacement(index, safeIndex, items.length);

        return (
          <ModelPreviewPoolItem
            key={`${item.key}-side`}
            item={item}
            placement={placement === 'center' ? 'hidden' : placement}
            poolPlacement={placement}
            variant="side"
            centerWebViewLeft={centerWebViewLeft}
            centerTop={centerTop}
            centerWebViewWidth={centerWebViewWidth}
            centerHeight={centerHeight}
            centerCameraFitScale={centerCameraFitScale}
            leftSideLeft={leftSideLeft}
            rightSideLeft={rightSideLeft}
            sideTop={sideTop}
            sideHeight={sideHeight}
            sideClipWidth={sideClipWidth}
            borderRadius={borderRadius}
            sideInnerEdgeInset={sideInnerEdgeInset}
            sideCameraFitScale={sideCameraFitScale}
            shouldAutoRotate={false}
            centerRenderQuality={centerRenderQuality}
            sideRenderQuality={sideRenderQuality}
            onDoublePressCenter={onDoublePressCenter}
          />
        );
      })}
      {items.length === 2
        ? items.map((item, index) => {
            const duplicatePlacement = index === wrapIndex(safeIndex - 1, items.length) ? 'left' : 'hidden';

            return (
            <ModelPreviewPoolItem
              key={`${item.key}-side-left-duplicate`}
              item={item}
              placement={duplicatePlacement}
              poolPlacement={duplicatePlacement}
              variant="side"
              centerWebViewLeft={centerWebViewLeft}
              centerTop={centerTop}
              centerWebViewWidth={centerWebViewWidth}
              centerHeight={centerHeight}
              centerCameraFitScale={centerCameraFitScale}
              leftSideLeft={leftSideLeft}
              rightSideLeft={rightSideLeft}
              sideTop={sideTop}
              sideHeight={sideHeight}
              sideClipWidth={sideClipWidth}
              borderRadius={borderRadius}
              sideInnerEdgeInset={sideInnerEdgeInset}
              sideCameraFitScale={sideCameraFitScale}
              shouldAutoRotate={false}
              centerRenderQuality={centerRenderQuality}
              sideRenderQuality={sideRenderQuality}
              onDoublePressCenter={onDoublePressCenter}
            />
            );
          })
        : null}
    </>
  );
}

export function EffectMediaStage({
  items,
  mediaIndex,
  onChangeIndex,
  onDoublePressCenter,
  showCounter = true,
  stageHeight: stageHeightOverride,
  renderMode = 'mixed',
  sidePreviewMode = 'image',
  activeModelCacheStrategy = 'smart',
  activeRenderQuality,
  deferActiveModelMount = true,
  renderActiveOnly = true,
  preferStageViewer = false,
  stagePreloadRadius = 1,
  layout,
}: EffectMediaStageProps) {
  const { width: windowWidth, scaleSize } = useDesignScale();
  const safeIndex = wrapIndex(mediaIndex, items.length);
  const currentItem = items[safeIndex];
  const previousItem = items[wrapIndex(safeIndex - 1, items.length)];
  const nextItem = items[wrapIndex(safeIndex + 1, items.length)];
  const requestedCenterHeight = scaleSize(layout?.centerHeight ?? 430);
  const requestedSideHeight = scaleSize(layout?.sideHeight ?? 342);
  const counterGap = scaleSize(layout?.counterGap ?? 24);
  const requestedContentHeight = requestedCenterHeight + (showCounter ? counterGap + scaleSize(12) : 0);
  const stageHeight = stageHeightOverride ?? requestedContentHeight;
  const counterReserveHeight = showCounter ? counterGap + scaleSize(12) : 0;
  const maxPreviewHeight = Math.max(0, stageHeight - counterReserveHeight);
  const centerHeight = Math.min(requestedCenterHeight, maxPreviewHeight);
  const centerHeightRatio = requestedCenterHeight > 0 ? centerHeight / requestedCenterHeight : 1;
  const sideHeight = Math.min(requestedSideHeight * centerHeightRatio, maxPreviewHeight);
  const sideWidth = scaleSize(layout?.sideWidth ?? windowWidth);
  const contentHeight = centerHeight + counterReserveHeight;
  const centeredContentTop = Math.max(0, (stageHeight - contentHeight) / 2);
  const centerTop = layout?.centerTop === undefined ? centeredContentTop : scaleSize(layout.centerTop);
  const sideTop =
    layout?.sideTop === undefined
      ? centerTop + Math.max(0, (centerHeight - sideHeight) / 2)
      : scaleSize(layout.sideTop);
  const centerWebViewLeft = 0;
  const centerWebViewWidth = windowWidth;
  const centerCameraFitScale = layout?.centerCameraFitScale ?? CENTER_MODEL_CAMERA_FIT_SCALE;
  const sideCameraFitScale = layout?.sideCameraFitScale ?? SIDE_MODEL_CAMERA_FIT_SCALE;
  const sideInnerEdgeInset = scaleSize(layout?.sideInnerEdgeInset ?? 4);
  const sideVisibleClipWidth =
    layout?.sideVisibleWidth === undefined
      ? clamp(
          getEstimatedSideModelWidth(sideWidth, sideHeight) * (layout?.sideClipRatio ?? SIDE_MODEL_CLIP_RATIO),
          scaleSize(18),
          scaleSize(24)
        )
      : scaleSize(layout.sideVisibleWidth);
  const sideClipWidth = sideVisibleClipWidth + sideInnerEdgeInset;
  const leftSideLeft = 0;
  const rightSideLeft = windowWidth - sideClipWidth;
  const arrowSize = scaleSize(28);
  const sidePreviewBorderRadius = scaleSize(22);
  const arrowTop = centerTop + centerHeight / 2 - arrowSize / 2;
  const counter = getCatalogEffectMediaModelCounter(items, safeIndex);
  const isConservativeModelDevice = shouldUseConservativeModelQuality(windowWidth);
  const hasModelItems = items.length > 1 && items.every((item) => item.type === 'model' && item.modelUrl);
  const shouldUseModelPool =
    !renderActiveOnly &&
    sidePreviewMode === 'model' &&
    (renderMode === 'model' || renderMode === 'mixed') &&
    !isConservativeModelDevice &&
    hasModelItems;
  const shouldRenderSidePreviews = items.length > 1;
  const shouldUseImageSidePreviews = sidePreviewMode === 'image' || (renderMode === 'mixed' && !shouldUseModelPool);
  const previousSideItem = shouldUseImageSidePreviews ? getImageSideItem(previousItem, renderMode) : previousItem;
  const nextSideItem = shouldUseImageSidePreviews ? getImageSideItem(nextItem, renderMode) : nextItem;
  // 设备能力只决定是否并发驻留多个模型，不得静默降低用户正在查看的中心模型画质。
  const centerRenderQuality: ModelRenderQuality =
    activeRenderQuality ?? CASE_3D_DEFAULT_RENDER_QUALITY;
  const sideRenderQuality: ModelRenderQuality = isConservativeModelDevice
    ? 'balanced'
    : CASE_3D_DEFAULT_RENDER_QUALITY;
  const stageViewerModels = hasModelItems
    ? items.map(
        (item): PhoneCaseEffectStageModel => ({
          key: item.key,
          modelUrl: item.type === 'model' ? item.modelUrl ?? '' : '',
          fallbackImageUri: item.type === 'model' ? item.imageUri : undefined,
        })
      )
    : [];
  const shouldUseStageViewer =
    preferStageViewer &&
    !shouldUseModelPool &&
    renderActiveOnly &&
    hasModelItems &&
    currentItem?.type === 'model';

  return (
    <View
      style={{
        width: windowWidth,
        height: stageHeight,
        backgroundColor: '#000000',
        overflow: 'hidden',
      }}>
      {shouldUseModelPool ? (
        <ModelPreviewPool
          items={items}
          safeIndex={safeIndex}
          centerWebViewLeft={centerWebViewLeft}
          centerTop={centerTop}
          centerWebViewWidth={centerWebViewWidth}
          centerHeight={centerHeight}
          centerCameraFitScale={centerCameraFitScale}
          leftSideLeft={leftSideLeft}
          rightSideLeft={rightSideLeft}
          sideTop={sideTop}
          sideHeight={sideHeight}
          sideClipWidth={sideClipWidth}
          borderRadius={sidePreviewBorderRadius}
          sideInnerEdgeInset={sideInnerEdgeInset}
          sideCameraFitScale={sideCameraFitScale}
          centerRenderQuality={centerRenderQuality}
          sideRenderQuality={sideRenderQuality}
          onDoublePressCenter={onDoublePressCenter}
        />
      ) : shouldRenderSidePreviews ? (
        <>
          <FadingSidePreview
            item={previousSideItem}
            left={leftSideLeft}
            top={sideTop}
            clipWidth={sideClipWidth}
            viewerWidth={sideWidth}
            contentWidth={sideWidth}
            height={sideHeight}
            borderRadius={sidePreviewBorderRadius}
            innerEdgeInset={sideInnerEdgeInset}
            renderQuality={sideRenderQuality}
            sidePreviewMode={sidePreviewMode}
            placement="left"
          />
          <FadingSidePreview
            item={nextSideItem}
            left={rightSideLeft}
            top={sideTop}
            clipWidth={sideClipWidth}
            viewerWidth={sideWidth}
            contentWidth={sideWidth}
            height={sideHeight}
            borderRadius={sidePreviewBorderRadius}
            innerEdgeInset={sideInnerEdgeInset}
            renderQuality={sideRenderQuality}
            sidePreviewMode={sidePreviewMode}
            placement="right"
          />
        </>
      ) : null}

      {shouldUseModelPool ? null : shouldUseStageViewer ? (
        <View style={{ position: 'absolute', left: centerWebViewLeft, top: centerTop, zIndex: 2, elevation: 2 }}>
          <PhoneCaseEffectStageViewer
            models={stageViewerModels}
            activeIndex={safeIndex}
            cameraFitScale={centerCameraFitScale}
            renderQuality={centerRenderQuality}
            presentationMode="blackGrid"
            preloadRadius={stagePreloadRadius}
            showNeighborModels={false}
            onDoublePressCenter={onDoublePressCenter}
            style={{
              width: centerWebViewWidth,
              height: centerHeight,
              backgroundColor: '#000000',
            }}
          />
        </View>
      ) : (
        <View style={{ position: 'absolute', left: centerWebViewLeft, top: centerTop, zIndex: 2, elevation: 2 }}>
          <FadingCenterPreview
            item={currentItem}
            width={centerWebViewWidth}
            height={centerHeight}
            cameraFitScale={centerCameraFitScale}
            renderQuality={centerRenderQuality}
            modelCacheStrategy={activeModelCacheStrategy}
            deferModelMount={deferActiveModelMount}
            borderRadius={0}
            onDoublePress={onDoublePressCenter}
          />
        </View>
      )}

      {items.length > 1 ? (
        <>
          <View
            style={{
              position: 'absolute',
              left: scaleSize(layout?.arrowHorizontalInset ?? 12),
              top: arrowTop,
              zIndex: 20,
              elevation: 20,
            }}>
            <ArrowButton
              direction="left"
              size={arrowSize}
              onPress={() => onChangeIndex(wrapIndex(safeIndex - 1, items.length))}
            />
          </View>
          <View
            style={{
              position: 'absolute',
              right: scaleSize(layout?.arrowHorizontalInset ?? 12),
              top: arrowTop,
              zIndex: 20,
              elevation: 20,
            }}>
            <ArrowButton
              direction="right"
              size={arrowSize}
              onPress={() => onChangeIndex(wrapIndex(safeIndex + 1, items.length))}
            />
          </View>
        </>
      ) : null}

      {showCounter && counter ? (
        <Text
          style={{
            position: 'absolute',
            right: scaleSize(20),
            top: centerTop + centerHeight + counterGap,
            color: 'rgba(255,255,255,0.72)',
            fontSize: scaleSize(12),
            fontWeight: '400',
          }}>
          {counter}
        </Text>
      ) : null}
    </View>
  );
}
