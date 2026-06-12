import type { ReactNode } from 'react';
import type { ImageSourcePropType, ImageStyle, ViewStyle } from 'react-native';
import { ActivityIndicator, Image, InteractionManager, Text, View } from 'react-native';
import { useEffect, useState } from 'react';

import { useDesignScale } from '@/hooks/use-design-scale';

import { PhoneCaseModelViewer } from './phone-case-model-viewer';

const FALLBACK_PHONE_SOURCE = require('@/assets/images/default-phone.png');

type PhoneCaseDesignPreviewProps = {
  modelUrl?: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  maskTextureUri?: string;
  fallbackImageUri?: string;
  allowZRotation?: boolean;
  autoRotateOnReady?: boolean;
  cameraFitScale?: number;
  resetSignal?: number;
  deferModelMount?: boolean;
  backgroundColor?: string;
  onDoublePress?: () => void;
  emptyText?: string;
  style?: ViewStyle;
  imageStyle?: ImageStyle;
  children?: ReactNode;
};

export function PhoneCaseDesignPreview({
  modelUrl,
  baseTextureUri,
  caseMaterialTextureUri,
  backgroundTextureUri,
  backgroundLayerOpacity = 1,
  foregroundTextureUri,
  maskTextureUri,
  fallbackImageUri,
  allowZRotation = false,
  autoRotateOnReady = false,
  cameraFitScale,
  resetSignal = 0,
  deferModelMount = false,
  backgroundColor = '#FFFFFF',
  onDoublePress,
  emptyText = '暂无可预览内容',
  style,
  imageStyle,
  children,
}: PhoneCaseDesignPreviewProps) {
  const { scaleSize } = useDesignScale();

  const shouldUseModel = Boolean(modelUrl?.trim());
  const [modelMountReady, setModelMountReady] = useState(!deferModelMount);
  const [modelFailed, setModelFailed] = useState(false);

  useEffect(() => {
    setModelFailed(false);

    if (!shouldUseModel) {
      setModelMountReady(false);
      return;
    }

    if (!deferModelMount) {
      setModelMountReady(true);
      return;
    }

    setModelMountReady(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        setModelMountReady(true);
      }, 80);
    });

    return () => {
      if (timer) {
        clearTimeout(timer);
      }
      task.cancel();
    };
  }, [
    deferModelMount,
    shouldUseModel,
    modelUrl,
    backgroundTextureUri,
    foregroundTextureUri,
    baseTextureUri,
    caseMaterialTextureUri,
    maskTextureUri,
  ]);

  if (shouldUseModel && !modelFailed && !modelMountReady) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor,
            overflow: 'hidden',
          },
          style,
        ]}>
        <ActivityIndicator size="small" color="#222222" />
        <Text
          style={{
            marginTop: scaleSize(8),
            color: '#222222',
            fontSize: scaleSize(12),
            textAlign: 'center',
          }}>
          模型加载中...
        </Text>
        {children}
      </View>
    );
  }

  if (shouldUseModel && modelUrl && modelMountReady && !modelFailed) {
    return (
      <PhoneCaseModelViewer
        modelUrl={modelUrl}
        baseTextureUri={baseTextureUri}
        caseMaterialTextureUri={caseMaterialTextureUri}
        backgroundTextureUri={backgroundTextureUri}
        backgroundLayerOpacity={backgroundLayerOpacity}
        foregroundTextureUri={foregroundTextureUri}
        allowZRotation={allowZRotation}
        autoRotateOnReady={autoRotateOnReady}
        cameraFitScale={cameraFitScale}
        resetSignal={resetSignal}
        backgroundColor={backgroundColor}
        onDoublePress={onDoublePress}
        style={style}
        onModelStateChange={(state) => {
          setModelFailed(state === 'failed');
        }}
      />
    );
  }

  const hasCompositeLayers = Boolean(
    baseTextureUri ||
      caseMaterialTextureUri ||
      backgroundTextureUri ||
      foregroundTextureUri ||
      maskTextureUri
  );
  const baseSource: ImageSourcePropType | undefined =
    baseTextureUri
      ? { uri: baseTextureUri }
      : fallbackImageUri
        ? { uri: fallbackImageUri }
        : FALLBACK_PHONE_SOURCE;
  const backgroundLayerSource: ImageSourcePropType | undefined = backgroundTextureUri
    ? { uri: backgroundTextureUri }
    : undefined;
  const caseMaterialLayerSource: ImageSourcePropType | undefined = caseMaterialTextureUri
    ? { uri: caseMaterialTextureUri }
    : undefined;
  const foregroundLayerSource: ImageSourcePropType | undefined = foregroundTextureUri
    ? { uri: foregroundTextureUri }
    : undefined;
  const maskLayerSource: ImageSourcePropType | undefined = maskTextureUri
    ? { uri: maskTextureUri }
    : undefined;
  const fullFallbackSource: ImageSourcePropType | undefined = fallbackImageUri
    ? { uri: fallbackImageUri }
    : undefined;

  if (modelFailed && fullFallbackSource) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor,
            overflow: 'hidden',
          },
          style,
        ]}>
        <Image
          source={fullFallbackSource}
          resizeMode="contain"
          style={[
            {
              width: '88%',
              height: '88%',
            },
            imageStyle,
          ]}
        />
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingBottom: scaleSize(14),
          }}>
          <Text
            style={{
              color: 'rgba(34,34,34,0.72)',
              fontSize: scaleSize(11),
              textAlign: 'center',
            }}>
            模型加载失败，已切换平面合成预览
          </Text>
        </View>
        {children}
      </View>
    );
  }

  if (modelFailed && hasCompositeLayers) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor,
            overflow: 'hidden',
          },
          style,
        ]}>
        {baseSource ? (
          <Image
            source={baseSource}
            resizeMode="contain"
            style={[
              {
                width: '88%',
                height: '88%',
              },
              imageStyle,
            ]}
          />
        ) : null}
        {caseMaterialLayerSource ? (
          <Image
            source={caseMaterialLayerSource}
            resizeMode="contain"
            style={[
              {
                position: 'absolute',
                width: '88%',
                height: '88%',
                opacity: backgroundLayerOpacity,
              },
              imageStyle,
            ]}
          />
        ) : null}
        {backgroundLayerSource ? (
          <Image
            source={backgroundLayerSource}
            resizeMode="contain"
            style={[
              {
                position: 'absolute',
                width: '88%',
                height: '88%',
              },
              imageStyle,
            ]}
          />
        ) : null}
        {foregroundLayerSource ? (
          <Image
            source={foregroundLayerSource}
            resizeMode="contain"
            style={[
              {
                position: 'absolute',
                width: '88%',
                height: '88%',
              },
              imageStyle,
            ]}
          />
        ) : null}
        {maskLayerSource ? (
          <Image
            source={maskLayerSource}
            resizeMode="contain"
            style={[
              {
                position: 'absolute',
                width: '88%',
                height: '88%',
              },
              imageStyle,
            ]}
          />
        ) : null}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingBottom: scaleSize(14),
          }}>
          <Text
            style={{
              color: 'rgba(34,34,34,0.72)',
              fontSize: scaleSize(11),
              textAlign: 'center',
            }}>
            模型加载失败，已切换平面合成预览
          </Text>
        </View>
        {children}
      </View>
    );
  }

  const imageSource: ImageSourcePropType | undefined = fallbackImageUri
    ? { uri: fallbackImageUri }
    : FALLBACK_PHONE_SOURCE;

  return (
    <View
      style={[
        {
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor,
          overflow: 'hidden',
        },
        style,
      ]}>
      {imageSource ? (
        <Image
          source={imageSource}
          resizeMode="contain"
          style={[
            {
              width: '88%',
              height: '88%',
            },
            imageStyle,
          ]}
        />
      ) : (
        <Text style={{ color: '#222222', fontSize: scaleSize(13), textAlign: 'center' }}>
          {emptyText}
        </Text>
      )}
      {children}
    </View>
  );
}
