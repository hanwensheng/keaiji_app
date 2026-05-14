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
  backgroundTextureUri?: string;
  foregroundTextureUri?: string;
  maskTextureUri?: string;
  fallbackImageUri?: string;
  allowZRotation?: boolean;
  deferModelMount?: boolean;
  emptyText?: string;
  style?: ViewStyle;
  imageStyle?: ImageStyle;
  children?: ReactNode;
};

export function PhoneCaseDesignPreview({
  modelUrl,
  baseTextureUri,
  backgroundTextureUri,
  foregroundTextureUri,
  maskTextureUri,
  fallbackImageUri,
  allowZRotation = false,
  deferModelMount = false,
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
  }, [deferModelMount, shouldUseModel, modelUrl, backgroundTextureUri, foregroundTextureUri, baseTextureUri, maskTextureUri]);

  if (shouldUseModel && modelUrl && modelMountReady && !modelFailed) {
    return (
      <PhoneCaseModelViewer
        modelUrl={modelUrl}
        baseTextureUri={baseTextureUri}
        backgroundTextureUri={backgroundTextureUri}
        foregroundTextureUri={foregroundTextureUri}
        allowZRotation={allowZRotation}
        style={style}
        onModelStateChange={(state) => {
          setModelFailed(state === 'failed');
        }}
      />
    );
  }

  const hasCompositeLayers = Boolean(
    baseTextureUri || backgroundTextureUri || foregroundTextureUri || maskTextureUri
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
  const foregroundLayerSource: ImageSourcePropType | undefined = foregroundTextureUri
    ? { uri: foregroundTextureUri }
    : undefined;
  const maskLayerSource: ImageSourcePropType | undefined = maskTextureUri
    ? { uri: maskTextureUri }
    : undefined;

  if (modelFailed && hasCompositeLayers) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#101010',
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
          <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: scaleSize(11) }}>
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
          backgroundColor: '#101010',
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
        <Text style={{ color: '#FFFFFF', fontSize: scaleSize(13) }}>{emptyText}</Text>
      )}
      {shouldUseModel && !modelMountReady ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(16,16,16,0.4)',
          }}>
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={{ marginTop: scaleSize(8), color: '#FFFFFF', fontSize: scaleSize(12) }}>
            模型准备中...
          </Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}
