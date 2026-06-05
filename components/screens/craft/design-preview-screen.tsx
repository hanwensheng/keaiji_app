import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, InteractionManager, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { PhoneCaseDesignPreview } from '@/components/phone-case';
import { AppleLogo } from '@/components/select/selection-page-shell';
import { RotateIndicatorIcon } from '@/components/ui/app-illustrations';
import { deletePreviewSession, readPreviewSession, type PreviewSessionPayload } from '@/features/diy-editor/preview-session';
import { useDesignScale } from '@/hooks/use-design-scale';
import { pickFirstParam } from '@/utils/route-params';

function BackButton({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15.5 4L8 12L15.5 20"
        stroke="#222222"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function HuaweiMark({ size, color = '#222222' }: { size: number; color?: string }) {
  const petal = { width: size * 0.22, height: size * 0.38 };

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {[
        { top: size * 0.04, left: size * 0.39, rotate: '0deg' },
        { top: size * 0.16, left: size * 0.18, rotate: '-38deg' },
        { top: size * 0.16, left: size * 0.6, rotate: '38deg' },
        { top: size * 0.38, left: size * 0.1, rotate: '-60deg' },
        { top: size * 0.38, left: size * 0.69, rotate: '60deg' },
      ].map((item, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            top: item.top,
            left: item.left,
            width: petal.width,
            height: petal.height,
            borderRadius: size,
            backgroundColor: color,
            transform: [{ rotate: item.rotate }],
          }}
        />
      ))}
    </View>
  );
}

function BrandMark({
  brandName,
  size,
}: {
  brandName?: string;
  size: number;
}) {
  const normalizedBrand = brandName?.trim().toLowerCase();

  if (normalizedBrand?.includes('华为') || normalizedBrand?.includes('huawei')) {
    return <HuaweiMark size={size} color="#222222" />;
  }

  return <AppleLogo size={size} color="#222222" />;
}

export function DesignPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    sessionId?: string | string[];
  }>();
  const sessionId = pickFirstParam(params.sessionId) ?? null;
  const [payload, setPayload] = useState<PreviewSessionPayload | null>(null);
  const [contentReady, setContentReady] = useState(false);

  useEffect(() => {
    const nextPayload = readPreviewSession(sessionId);

    if (!nextPayload) {
      router.back();
      return;
    }

    setPayload(nextPayload);
  }, [router, sessionId]);

  useEffect(() => {
    if (!payload) {
      setContentReady(false);
      return;
    }

    const task = InteractionManager.runAfterInteractions(() => {
      setContentReady(true);
    });

    return () => {
      task.cancel();
    };
  }, [payload]);

  const title = payload?.title?.trim() || '预览';
  const isViewMode = title === '查看';
  const availableWidth = Math.max(windowWidth - scaleSize(20), scaleSize(220));
  const availableHeight = Math.max(
    windowHeight - insets.top - Math.max(insets.bottom, scaleSize(20)) - scaleSize(112),
    scaleSize(320)
  );
  const stageWidth = availableWidth;
  const stageHeight = availableHeight;

  const summaryText = useMemo(() => {
    if (isViewMode) {
      return payload?.effectLabel?.trim() || '当前预览';
    }

    return [payload?.modelName, payload?.effectLabel, payload?.materialLabel]
      .map((item) => item?.trim())
      .filter(Boolean)
      .join('   ');
  }, [isViewMode, payload?.effectLabel, payload?.materialLabel, payload?.modelName]);

  const handleBack = () => {
    deletePreviewSession(sessionId);

    if (router.canGoBack()) {
      router.back();
      return;
    }
  };

  if (!payload) {
    return <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(12),
        }}>
        <View
          style={{
            height: scaleSize(44),
            position: 'relative',
            width: '100%',
          }}>
          <View
            style={{
              position: 'absolute',
              left: 0,
              top: scaleSize(10),
            }}>
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={handleBack}
              style={{
                width: scaleSize(24),
                height: scaleSize(24),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <BackButton size={scaleSize(24)} />
            </Pressable>
          </View>

          <Text
            numberOfLines={1}
            style={{
              position: 'absolute',
              left: scaleSize(26),
              top: scaleSize(11),
              right: 0,
              color: '#222222',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(22),
              fontWeight: '500',
            }}>
            {title}
          </Text>
        </View>
      </View>

      <View
        style={{
          flex: 1,
          paddingHorizontal: scaleSize(10),
          paddingTop: scaleSize(10),
          paddingBottom: scaleSize(12),
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <View
          style={{
            width: stageWidth,
            height: stageHeight,
            maxWidth: '100%',
            maxHeight: '100%',
            borderRadius: scaleSize(18),
            backgroundColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}>
          {contentReady && (payload.texturesReady ?? true) ? (
            <View
              style={{
                width: '95%',
                height: '95%',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <PhoneCaseDesignPreview
                modelUrl={payload.useModelPreview === false ? undefined : payload.modelUrl}
                baseTextureUri={payload.baseTextureUri}
                caseMaterialTextureUri={payload.caseMaterialTextureUri}
                backgroundTextureUri={payload.backgroundTextureUri}
                backgroundLayerOpacity={payload.backgroundLayerOpacity ?? 1}
                foregroundTextureUri={payload.foregroundTextureUri}
                maskTextureUri={payload.maskTextureUri}
                fallbackImageUri={payload.imageUri}
                allowZRotation={payload.allowZRotation ?? false}
                autoRotateOnReady
                deferModelMount
                style={{
                  width: '100%',
                  height: '100%',
                  backgroundColor: '#FFFFFF',
                }}
                imageStyle={{
                  width: '100%',
                  height: '100%',
                }}
              />
            </View>
          ) : (
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color="#222222" />
              <Text
                style={{
                  marginTop: scaleSize(8),
                  color: 'rgba(34,34,34,0.72)',
                  fontSize: scaleSize(13),
                  textAlign: 'center',
                }}>
                预览准备中...
              </Text>
            </View>
          )}
        </View>

        <View
          style={{
            width: stageWidth,
            marginTop: scaleSize(14),
            minHeight: scaleSize(72),
            borderRadius: scaleSize(18),
            backgroundColor: '#FFFFFF',
            paddingHorizontal: scaleSize(18),
            paddingVertical: scaleSize(16),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {isViewMode ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                numberOfLines={1}
                style={{
                  color: '#3D3D3D',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(17),
                  textAlign: 'center',
                }}>
                {summaryText}
              </Text>
              <View style={{ marginLeft: scaleSize(3) }}>
                <RotateIndicatorIcon size={scaleSize(20)} color="#222222" />
              </View>
            </View>
          ) : (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <BrandMark brandName={payload.brandName} size={scaleSize(16)} />
              <Text
                numberOfLines={1}
                style={{
                  marginLeft: scaleSize(3),
                  color: '#3D3D3D',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(17),
                }}>
                {summaryText || '当前预览'}
              </Text>
              <View style={{ marginLeft: scaleSize(3) }}>
                <RotateIndicatorIcon size={scaleSize(20)} color="#222222" />
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
