import type { ReactNode } from 'react';
import type { ImageSourcePropType, ImageStyle, ViewStyle } from 'react-native';
import { ActivityIndicator, Image, InteractionManager, Pressable, Text, View } from 'react-native';
import { useEffect, useState } from 'react';

import { debugLog } from '@/api';
import { refreshCachedModelUri } from '@/features/app-cache/model-cache';
import { loadDefaultPhoneCaseModelUri } from '@/features/phone-case/default-model';
import { useDesignScale } from '@/hooks/use-design-scale';

import { hasLoadedPhoneCaseViewerPreview, PhoneCaseModelViewer } from './phone-case-model-viewer';
import {
  PhoneCasePreviewParallaxLayer,
  PhoneCasePreviewParallaxShadow,
  usePhoneCasePreviewParallax,
} from './phone-case-preview-parallax';

const FALLBACK_PHONE_SOURCE = require('@/assets/images/default-phone.png');

function isTransparentBackgroundColor(color: string) {
  const normalized = color.replace(/\s+/g, '').toLowerCase();

  return normalized === 'transparent' || normalized === 'rgba(0,0,0,0)';
}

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
  modelViewportOffsetX?: number;
  resetSignal?: number;
  deferModelMount?: boolean;
  backgroundColor?: string;
  presentationMode?: 'default' | 'black' | 'blackGrid' | 'transparent';
  renderQuality?: 'high' | 'balanced' | 'performance' | 'low';
  modelCacheStrategy?: 'fast' | 'cache-first' | 'smart';
  expectModel?: boolean;
  parallaxEnabled?: boolean;
  suppressModelFallback?: boolean;
  hideModelFallbackMessage?: boolean;
  onModelStateChange?: (state: 'loading' | 'loaded' | 'failed') => void;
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
  modelViewportOffsetX,
  resetSignal = 0,
  deferModelMount = false,
  backgroundColor = '#FFFFFF',
  presentationMode = 'default',
  renderQuality = 'balanced',
  modelCacheStrategy = 'fast',
  expectModel = false,
  parallaxEnabled = true,
  suppressModelFallback = false,
  hideModelFallbackMessage = false,
  onModelStateChange,
  onDoublePress,
  emptyText = '暂无可预览内容',
  style,
  imageStyle,
  children,
}: PhoneCaseDesignPreviewProps) {
  const { scaleSize } = useDesignScale();

  const [defaultModelUrl, setDefaultModelUrl] = useState<string>();
  const normalizedModelUrl = modelUrl?.trim();
  const shouldUseDefaultModel = !normalizedModelUrl && expectModel;
  const effectiveModelUrl = normalizedModelUrl || (shouldUseDefaultModel ? defaultModelUrl : undefined);
  const shouldUseModel = Boolean(effectiveModelUrl?.trim());
  const hasWarmModelPreview =
    shouldUseModel &&
    hasLoadedPhoneCaseViewerPreview({
      modelUrl: effectiveModelUrl as string,
      baseTextureUri,
      caseMaterialTextureUri,
      backgroundTextureUri,
      backgroundLayerOpacity,
      foregroundTextureUri,
    });
  const [modelMountReady, setModelMountReady] = useState(!deferModelMount || hasWarmModelPreview);
  const [modelFailed, setModelFailed] = useState(false);
  const [retryingModel, setRetryingModel] = useState(false);
  const [modelRetrySignal, setModelRetrySignal] = useState(0);
  const isBlackPresentation = presentationMode === 'black' || presentationMode === 'blackGrid';
  const isTransparentPresentation = presentationMode === 'transparent';
  const isTransparentBackground = !isBlackPresentation && isTransparentBackgroundColor(backgroundColor);
  const resolvedBackgroundColor = isTransparentPresentation ? 'transparent' : backgroundColor;
  const loadingIndicatorColor = isTransparentBackground || isTransparentPresentation || isBlackPresentation ? '#FFFFFF' : '#222222';
  const helperTextColor = isTransparentBackground || isTransparentPresentation || isBlackPresentation ? 'rgba(255,255,255,0.72)' : 'rgba(34,34,34,0.72)';
  const parallax = usePhoneCasePreviewParallax(parallaxEnabled);

  useEffect(() => {
    let cancelled = false;

    if (!shouldUseDefaultModel) {
      setDefaultModelUrl(undefined);
      return () => {
        cancelled = true;
      };
    }

    void loadDefaultPhoneCaseModelUri()
      .then((uri) => {
        if (!cancelled) {
          setDefaultModelUrl(uri);
        }
      })
      .catch((error) => {
        debugLog(
          'phone-case-design-preview',
          'load default model failed',
          { message: error instanceof Error ? error.message : String(error) },
          'error'
        );
        if (!cancelled) {
          setDefaultModelUrl(undefined);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shouldUseDefaultModel]);

  useEffect(() => {
    setModelFailed(false);

    if (!shouldUseModel) {
      setModelMountReady(false);
      return;
    }

    if (!deferModelMount || hasWarmModelPreview) {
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
    hasWarmModelPreview,
    shouldUseModel,
    modelUrl,
    backgroundTextureUri,
    foregroundTextureUri,
    baseTextureUri,
    caseMaterialTextureUri,
    maskTextureUri,
    presentationMode,
    effectiveModelUrl,
  ]);

  const handleRetryModel = () => {
    if (!effectiveModelUrl || retryingModel) {
      return;
    }

    setRetryingModel(true);
    void refreshCachedModelUri(effectiveModelUrl, 'high')
      .then(() => {
        setModelFailed(false);
        setModelMountReady(true);
        setModelRetrySignal((current) => current + 1);
      })
      .catch((error) => {
        debugLog(
          'phone-case-design-preview',
          'retry model failed',
          { message: error instanceof Error ? error.message : String(error) },
          'error'
        );
        setModelFailed(true);
      })
      .finally(() => {
        setRetryingModel(false);
      });
  };

  const renderModelRetryButton = () => {
    if (!shouldUseModel || !modelFailed) {
      return null;
    }

    return (
      <Pressable
        accessibilityRole="button"
        disabled={retryingModel}
        onPress={handleRetryModel}
        style={{
          position: 'absolute',
          top: scaleSize(10),
          right: scaleSize(10),
          minWidth: scaleSize(92),
          height: scaleSize(32),
          borderRadius: scaleSize(16),
          backgroundColor: isBlackPresentation ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.58)',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: scaleSize(12),
          zIndex: 20,
        }}>
        <Text
          style={{
            color: '#FFFFFF',
            fontSize: scaleSize(12),
            textAlign: 'center',
          }}>
          {retryingModel ? '重试中...' : '↻ 重试模型'}
        </Text>
      </Pressable>
    );
  };

  if (expectModel && !shouldUseModel) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: resolvedBackgroundColor,
            overflow: 'hidden',
          },
          style,
        ]}>
        <ActivityIndicator size="small" color={loadingIndicatorColor} />
        {children}
      </View>
    );
  }

  if (shouldUseModel && !modelFailed && !modelMountReady) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: resolvedBackgroundColor,
            overflow: 'hidden',
          },
          style,
        ]}>
        <ActivityIndicator size="small" color={loadingIndicatorColor} />
        {children}
      </View>
    );
  }

  if (shouldUseModel && effectiveModelUrl && modelMountReady && !modelFailed) {
    return (
      <PhoneCaseModelViewer
        modelUrl={effectiveModelUrl}
        usingDefaultModel={shouldUseDefaultModel}
        baseTextureUri={baseTextureUri}
        caseMaterialTextureUri={caseMaterialTextureUri}
        backgroundTextureUri={backgroundTextureUri}
        backgroundLayerOpacity={backgroundLayerOpacity}
        foregroundTextureUri={foregroundTextureUri}
        allowZRotation={allowZRotation}
        autoRotateOnReady={autoRotateOnReady}
        cameraFitScale={cameraFitScale}
        modelViewportOffsetX={modelViewportOffsetX}
        resetSignal={resetSignal + modelRetrySignal}
        backgroundColor={backgroundColor}
        presentationMode={presentationMode}
        renderQuality={renderQuality}
        modelCacheStrategy={modelCacheStrategy}
        parallaxEnabled={parallaxEnabled}
        onDoublePress={onDoublePress}
        style={style}
        onModelStateChange={(state) => {
          setModelFailed(state === 'failed');
          onModelStateChange?.(state);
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

  if (modelFailed && suppressModelFallback) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: resolvedBackgroundColor,
            overflow: 'hidden',
          },
          style,
        ]}>
        {renderModelRetryButton()}
        {children}
      </View>
    );
  }

  if (modelFailed && fullFallbackSource && !hasCompositeLayers) {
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
        <PhoneCasePreviewParallaxShadow parallax={parallax} />
        <PhoneCasePreviewParallaxLayer
          parallax={parallax}
          distance={4.8}
          rotationDegrees={0.34}
          style={{ width: '88%', height: '88%' }}>
          <Image
            source={fullFallbackSource}
            resizeMode="contain"
            style={[
              {
                width: '100%',
                height: '100%',
              },
              imageStyle,
            ]}
          />
        </PhoneCasePreviewParallaxLayer>
        {hideModelFallbackMessage ? null : (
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
                color: helperTextColor,
                fontSize: scaleSize(11),
                textAlign: 'center',
              }}>
              模型加载失败，已切换平面合成预览
            </Text>
          </View>
        )}
        {renderModelRetryButton()}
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
        <PhoneCasePreviewParallaxShadow parallax={parallax} />
        {baseSource ? (
          <PhoneCasePreviewParallaxLayer
            parallax={parallax}
            distance={1.4}
            rotationDegrees={0.12}
            style={{ width: '88%', height: '88%' }}>
            <Image
              source={baseSource}
              resizeMode="contain"
              style={[
                {
                  width: '100%',
                  height: '100%',
                },
                imageStyle,
              ]}
            />
          </PhoneCasePreviewParallaxLayer>
        ) : null}
        {caseMaterialLayerSource ? (
          <PhoneCasePreviewParallaxLayer
            parallax={parallax}
            distance={3.6}
            rotationDegrees={0.24}
            style={{ position: 'absolute', width: '88%', height: '88%', opacity: backgroundLayerOpacity }}>
            <Image
              source={caseMaterialLayerSource}
              resizeMode="contain"
              style={[
                {
                  width: '100%',
                  height: '100%',
                },
                imageStyle,
              ]}
            />
          </PhoneCasePreviewParallaxLayer>
        ) : null}
        {backgroundLayerSource ? (
          <PhoneCasePreviewParallaxLayer
            parallax={parallax}
            distance={2.4}
            rotationDegrees={0.18}
            style={{ position: 'absolute', width: '88%', height: '88%' }}>
            <Image
              source={backgroundLayerSource}
              resizeMode="contain"
              style={[
                {
                  width: '100%',
                  height: '100%',
                },
                imageStyle,
              ]}
            />
          </PhoneCasePreviewParallaxLayer>
        ) : null}
        {foregroundLayerSource ? (
          <PhoneCasePreviewParallaxLayer
            parallax={parallax}
            distance={4.8}
            rotationDegrees={0.32}
            style={{ position: 'absolute', width: '88%', height: '88%' }}>
            <Image
              source={foregroundLayerSource}
              resizeMode="contain"
              style={[
                {
                  width: '100%',
                  height: '100%',
                },
                imageStyle,
              ]}
            />
          </PhoneCasePreviewParallaxLayer>
        ) : null}
        {maskLayerSource ? (
          <PhoneCasePreviewParallaxLayer
            parallax={parallax}
            distance={5.8}
            rotationDegrees={0.4}
            style={{ position: 'absolute', width: '88%', height: '88%' }}>
            <Image
              source={maskLayerSource}
              resizeMode="contain"
              style={[
                {
                  width: '100%',
                  height: '100%',
                },
                imageStyle,
              ]}
            />
          </PhoneCasePreviewParallaxLayer>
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
              color: helperTextColor,
              fontSize: scaleSize(11),
              textAlign: 'center',
            }}>
            模型加载失败，已切换平面合成预览
          </Text>
        </View>
        {renderModelRetryButton()}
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
        <>
          <PhoneCasePreviewParallaxShadow parallax={parallax} />
          <PhoneCasePreviewParallaxLayer
            parallax={parallax}
            distance={4.8}
            rotationDegrees={0.34}
            style={{ width: '88%', height: '88%' }}>
            <Image
              source={imageSource}
              resizeMode="contain"
              style={[
                {
                  width: '100%',
                  height: '100%',
                },
                imageStyle,
              ]}
            />
          </PhoneCasePreviewParallaxLayer>
        </>
      ) : (
        <Text style={{ color: isTransparentBackground || isTransparentPresentation ? '#FFFFFF' : '#222222', fontSize: scaleSize(13), textAlign: 'center' }}>
          {emptyText}
        </Text>
      )}
      {modelFailed ? renderModelRetryButton() : null}
      {children}
    </View>
  );
}
