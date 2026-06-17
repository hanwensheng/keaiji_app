import { useEffect, useRef, useState } from 'react';
import * as Device from 'expo-device';
import { Animated, Easing, Image, Pressable, Text, View, type ImageSourcePropType } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { PhoneCaseDesignPreview } from '@/components/phone-case';
import type { CatalogEffectMediaItem, CatalogEffectRenderMode } from '@/features/catalog';
import { getCatalogEffectMediaModelCounter } from '@/features/catalog';
import { useDesignScale } from '@/hooks/use-design-scale';

const CENTER_MODEL_CAMERA_FIT_SCALE = 1.12;
const SIDE_MODEL_CAMERA_FIT_SCALE = 1.28;

type EffectMediaStageProps = {
  items: CatalogEffectMediaItem[];
  mediaIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onDoublePressCenter?: () => void;
  showCounter?: boolean;
  stageHeight?: number;
  renderMode?: CatalogEffectRenderMode;
  layout?: {
    centerWidth: number;
    centerHeight: number;
    sideWidth: number;
    sideHeight: number;
    centerTop?: number;
    sideTop?: number;
    sideGap?: number;
    sideVisibleWidth?: number;
    arrowHorizontalInset?: number;
    counterGap?: number;
  };
};

type ModelPoolPlacement = 'center' | 'left' | 'right' | 'hidden';
type ModelRenderQuality = 'high' | 'balanced' | 'performance' | 'low';
const MODEL_STAGE_TRANSITION_MS = 320;
const MODEL_STAGE_AUTO_ROTATE_DELAY_MS = MODEL_STAGE_TRANSITION_MS + 80;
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

function getMediaImageSource(item?: CatalogEffectMediaItem): ImageSourcePropType | undefined {
  return item?.imageUri ? { uri: item.imageUri } : undefined;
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
  width,
  height,
  renderMode,
  opacity = 1,
}: {
  item?: CatalogEffectMediaItem;
  width: number;
  height: number;
  renderMode: CatalogEffectRenderMode;
  opacity?: number;
}) {
  const source = getMediaImageSource(item);
  const borderRadius = Math.min(width, height) * 0.08;

  return (
    <View
      pointerEvents="none"
      style={{
        width,
        height,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius,
        overflow: 'hidden',
        opacity,
      }}>
      {renderMode === 'model' && item?.type === 'model' && item.modelUrl ? (
        <PhoneCaseDesignPreview
          modelUrl={item.modelUrl}
          autoRotateOnReady={false}
          cameraFitScale={SIDE_MODEL_CAMERA_FIT_SCALE}
          backgroundColor="#000000"
          presentationMode="black"
          renderQuality="low"
          allowZRotation={false}
          style={{
            width: '100%',
            height: '100%',
            backgroundColor: '#000000',
          }}
        />
      ) : source ? (
        <Image source={source} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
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
  width,
  height,
  renderMode,
}: {
  item?: CatalogEffectMediaItem;
  left: number;
  top: number;
  width: number;
  height: number;
  renderMode: CatalogEffectRenderMode;
}) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    opacity.setValue(0.72);
    Animated.timing(opacity, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [item?.key, opacity]);

  return (
    <Animated.View style={{ position: 'absolute', left, top, opacity }}>
      <SidePreview item={item} width={width} height={height} renderMode={renderMode} />
    </Animated.View>
  );
}

function CenterPreview({
  item,
  width,
  height,
  onDoublePress,
  renderQuality = 'balanced',
}: {
  item?: CatalogEffectMediaItem;
  width: number;
  height: number;
  onDoublePress?: () => void;
  renderQuality?: ModelRenderQuality;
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
      }}>
      <PhoneCaseDesignPreview
        modelUrl={item?.type === 'model' ? item.modelUrl : undefined}
        fallbackImageUri={item?.imageUri}
        autoRotateOnReady
        cameraFitScale={CENTER_MODEL_CAMERA_FIT_SCALE}
        deferModelMount
        backgroundColor="#000000"
        presentationMode="blackGrid"
        renderQuality={renderQuality}
        onDoublePress={onDoublePress}
        allowZRotation={false}
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: '#000000',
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
  centerLeft,
  centerTop,
  centerWidth,
  centerHeight,
  leftSideLeft,
  rightSideLeft,
  sideTop,
  sideWidth,
  sideHeight,
  shouldAutoRotate,
  resetSignal,
  centerRenderQuality,
  onDoublePressCenter,
}: {
  item: CatalogEffectMediaItem;
  placement: ModelPoolPlacement;
  centerLeft: number;
  centerTop: number;
  centerWidth: number;
  centerHeight: number;
  leftSideLeft: number;
  rightSideLeft: number;
  sideTop: number;
  sideWidth: number;
  sideHeight: number;
  shouldAutoRotate: boolean;
  resetSignal: number;
  centerRenderQuality: ModelRenderQuality;
  onDoublePressCenter?: () => void;
}) {
  const isCenter = placement === 'center';
  const isVisibleSide = placement === 'left' || placement === 'right';
  const targetWidth = isCenter ? centerWidth : sideWidth;
  const targetHeight = isCenter ? centerHeight : sideHeight;
  const targetLeft =
    placement === 'left'
      ? leftSideLeft
      : placement === 'right'
        ? rightSideLeft
        : centerLeft;
  const targetTop = isCenter ? centerTop : sideTop;
  const targetOpacity = isCenter || isVisibleSide ? 1 : 0;
  const targetTranslateX = targetLeft;
  const targetTranslateY = targetTop;
  const translateX = useRef(new Animated.Value(targetTranslateX)).current;
  const translateY = useRef(new Animated.Value(targetTranslateY)).current;
  const opacity = useRef(new Animated.Value(targetOpacity)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateX, {
        toValue: targetTranslateX,
        duration: MODEL_STAGE_TRANSITION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: targetTranslateY,
        duration: MODEL_STAGE_TRANSITION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: targetOpacity,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [
    opacity,
    targetOpacity,
    targetTranslateX,
    targetTranslateY,
    translateX,
    translateY,
  ]);

  return (
    <Animated.View
      pointerEvents={isCenter ? 'auto' : 'none'}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: targetWidth,
        height: targetHeight,
        alignItems: 'center',
        justifyContent: 'center',
        opacity,
        zIndex: isCenter ? 3 : isVisibleSide ? 1 : 0,
        transform: [{ translateX }, { translateY }],
      }}>
      <PhoneCaseDesignPreview
        modelUrl={item.type === 'model' ? item.modelUrl : undefined}
        autoRotateOnReady={shouldAutoRotate}
        cameraFitScale={isCenter ? CENTER_MODEL_CAMERA_FIT_SCALE : SIDE_MODEL_CAMERA_FIT_SCALE}
        resetSignal={resetSignal}
        backgroundColor="#000000"
        presentationMode={isCenter ? 'blackGrid' : 'black'}
        renderQuality={isCenter ? centerRenderQuality : 'low'}
        onDoublePress={isCenter ? onDoublePressCenter : undefined}
        allowZRotation={false}
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: '#000000',
        }}
      />
    </Animated.View>
  );
}

function ModelPreviewPool({
  items,
  safeIndex,
  centerLeft,
  centerTop,
  centerWidth,
  centerHeight,
  leftSideLeft,
  rightSideLeft,
  sideTop,
  sideWidth,
  sideHeight,
  centerRenderQuality,
  onDoublePressCenter,
}: {
  items: CatalogEffectMediaItem[];
  safeIndex: number;
  centerLeft: number;
  centerTop: number;
  centerWidth: number;
  centerHeight: number;
  leftSideLeft: number;
  rightSideLeft: number;
  sideTop: number;
  sideWidth: number;
  sideHeight: number;
  centerRenderQuality: ModelRenderQuality;
  onDoublePressCenter?: () => void;
}) {
  const [settledIndex, setSettledIndex] = useState(safeIndex);
  const [resetSignal, setResetSignal] = useState(0);
  const previousSafeIndexRef = useRef(safeIndex);

  useEffect(() => {
    if (previousSafeIndexRef.current === safeIndex) {
      return;
    }

    previousSafeIndexRef.current = safeIndex;
    setSettledIndex(-1);
    setResetSignal((current) => current + 1);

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

        if (placement === 'hidden') {
          return null;
        }

        return (
          <ModelPreviewPoolItem
            key={item.key}
            item={item}
            placement={placement}
            centerLeft={centerLeft}
            centerTop={centerTop}
            centerWidth={centerWidth}
            centerHeight={centerHeight}
            leftSideLeft={leftSideLeft}
            rightSideLeft={rightSideLeft}
            sideTop={sideTop}
            sideWidth={sideWidth}
            sideHeight={sideHeight}
            shouldAutoRotate={placement === 'center' && index === settledIndex}
            resetSignal={resetSignal}
            centerRenderQuality={centerRenderQuality}
            onDoublePressCenter={onDoublePressCenter}
          />
        );
      })}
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
  layout,
}: EffectMediaStageProps) {
  const { width: windowWidth, scaleSize } = useDesignScale();
  const safeIndex = wrapIndex(mediaIndex, items.length);
  const currentItem = items[safeIndex];
  const previousItem = items[wrapIndex(safeIndex - 1, items.length)];
  const nextItem = items[wrapIndex(safeIndex + 1, items.length)];
  const requestedCenterWidth = scaleSize(layout?.centerWidth ?? 212);
  const requestedCenterHeight = scaleSize(layout?.centerHeight ?? 430);
  const requestedSideWidth = scaleSize(layout?.sideWidth ?? 168);
  const requestedSideHeight = scaleSize(layout?.sideHeight ?? 342);
  const counterGap = scaleSize(layout?.counterGap ?? 24);
  const requestedContentHeight = requestedCenterHeight + (showCounter ? counterGap + scaleSize(12) : 0);
  const stageHeight = stageHeightOverride ?? requestedContentHeight;
  const counterReserveHeight = showCounter ? counterGap + scaleSize(12) : 0;
  const maxPreviewHeight = Math.max(0, stageHeight - counterReserveHeight);
  const centerHeight = Math.min(requestedCenterHeight, maxPreviewHeight);
  const centerHeightRatio = requestedCenterHeight > 0 ? centerHeight / requestedCenterHeight : 1;
  const centerWidth = requestedCenterWidth * centerHeightRatio;
  const sideHeight = Math.min(requestedSideHeight * centerHeightRatio, maxPreviewHeight);
  const sideHeightRatio = requestedSideHeight > 0 ? sideHeight / requestedSideHeight : 1;
  const sideWidth = requestedSideWidth * sideHeightRatio;
  const contentHeight = centerHeight + counterReserveHeight;
  const centeredContentTop = Math.max(0, (stageHeight - contentHeight) / 2);
  const centerTop = layout?.centerTop === undefined ? centeredContentTop : scaleSize(layout.centerTop);
  const sideTop =
    layout?.sideTop === undefined
      ? centerTop + Math.max(0, (centerHeight - sideHeight) / 2)
      : scaleSize(layout.sideTop);
  const centerLeft = (windowWidth - centerWidth) / 2;
  const sideGap = layout?.sideGap === undefined ? undefined : scaleSize(layout.sideGap);
  const sideVisibleWidth = scaleSize(layout?.sideVisibleWidth ?? Math.max(20, sideWidth * 0.2));
  const leftSideLeft = sideGap === undefined ? -sideWidth + sideVisibleWidth : centerLeft - sideGap - sideWidth;
  const rightSideLeft = sideGap === undefined ? windowWidth - sideVisibleWidth : centerLeft + centerWidth + sideGap;
  const arrowSize = scaleSize(28);
  const arrowTop = centerTop + centerHeight / 2 - arrowSize / 2;
  const counter = getCatalogEffectMediaModelCounter(items, safeIndex);
  const shouldUseModelPool = items.length > 1 && items.every((item) => item.type === 'model' && item.modelUrl);
  const centerRenderQuality: ModelRenderQuality = shouldUseConservativeModelQuality(windowWidth)
    ? 'performance'
    : 'high';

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
          centerLeft={centerLeft}
          centerTop={centerTop}
          centerWidth={centerWidth}
          centerHeight={centerHeight}
          leftSideLeft={leftSideLeft}
          rightSideLeft={rightSideLeft}
          sideTop={sideTop}
          sideWidth={sideWidth}
          sideHeight={sideHeight}
          centerRenderQuality={centerRenderQuality}
          onDoublePressCenter={onDoublePressCenter}
        />
      ) : items.length > 1 ? (
        <>
          <FadingSidePreview
            item={previousItem}
            left={leftSideLeft}
            top={sideTop}
            width={sideWidth}
            height={sideHeight}
            renderMode={renderMode}
          />
          <FadingSidePreview
            item={nextItem}
            left={rightSideLeft}
            top={sideTop}
            width={sideWidth}
            height={sideHeight}
            renderMode={renderMode}
          />
        </>
      ) : null}

      {shouldUseModelPool ? null : (
        <View style={{ position: 'absolute', left: centerLeft, top: centerTop }}>
          <CenterPreview
            item={currentItem}
            width={centerWidth}
            height={centerHeight}
            renderQuality={centerRenderQuality}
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
              dark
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
              dark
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
            lineHeight: scaleSize(12),
            fontWeight: '400',
          }}>
          {counter}
        </Text>
      ) : null}
    </View>
  );
}
