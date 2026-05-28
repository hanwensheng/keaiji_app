import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, InteractionManager, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { PhoneCaseDesignPreview } from '@/components/phone-case';
import { RotateIndicatorIcon } from '@/components/ui/app-illustrations';
import { listCatalogEffects, type CatalogEffect } from '@/features/catalog';
import { resolveDiyDraftSession } from '@/features/diy-editor/repository';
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

function ArrowButton({
  direction,
  size,
  onPress,
}: {
  direction: 'left' | 'right';
  size: number;
  onPress: () => void;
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
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#15171E',
        shadowOpacity: 0.08,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
        elevation: 3,
      }}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        style={{ transform: [{ scaleX: direction === 'left' ? 1 : -1 }] }}>
        <Path
          d="M20.5 11L14 18L20.5 25"
          stroke="#222222"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

/**
 * 效果模型预览页。
 * 布局对齐 DIY 成图预览页，仅保留效果切换能力。
 */
export function EffectModelPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    selectedKey?: string | string[];
  }>();
  const [draftId, setDraftId] = useState<string | null>(pickFirstParam(params.draftId) ?? null);
  const [effectOptions, setEffectOptions] = useState<CatalogEffect[]>([]);
  const [selectedKey, setSelectedKey] = useState(pickFirstParam(params.selectedKey) ?? '');
  const [loading, setLoading] = useState(true);
  const [contentReady, setContentReady] = useState(false);

  const selectedIndex = useMemo(
    () => Math.max(0, effectOptions.findIndex((item) => item.key === selectedKey)),
    [effectOptions, selectedKey]
  );
  const selectedEffect = effectOptions[selectedIndex] ?? effectOptions[0];
  const fallbackImageUri = selectedEffect?.imageUri ?? selectedEffect?.previewImageUris[0];
  const arrowButtonSize = scaleSize(36);
  const availableWidth = Math.max(windowWidth - scaleSize(20), scaleSize(220));
  const availableHeight = Math.max(
    windowHeight - insets.top - Math.max(insets.bottom, scaleSize(20)) - scaleSize(112),
    scaleSize(320)
  );
  const stageWidth = availableWidth;
  const stageHeight = availableHeight;

  useEffect(() => {
    let active = true;

    async function hydrate() {
      const nextDraft = await resolveDiyDraftSession({
        draftId: draftId ?? pickFirstParam(params.draftId) ?? undefined,
        createIfMissing: false,
      });

      if (!active) {
        return;
      }

      if (!nextDraft) {
        router.replace('/select-effect');
        return;
      }

      const nextEffects = await listCatalogEffects();

      if (!active) {
        return;
      }

      setDraftId(nextDraft.draftId);
      setEffectOptions(nextEffects);
      setSelectedKey((current) => current || nextDraft.product.effectKey || nextEffects[0]?.key || '');
      setLoading(false);
    }

    void hydrate();

    return () => {
      active = false;
    };
  }, [draftId, params.draftId, router]);

  useEffect(() => {
    if (loading || !selectedEffect) {
      setContentReady(false);
      return;
    }

    const task = InteractionManager.runAfterInteractions(() => {
      setContentReady(true);
    });

    return () => {
      task.cancel();
    };
  }, [loading, selectedEffect]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/select-effect');
  };

  const handleSelectStep = (direction: -1 | 1) => {
    if (effectOptions.length <= 1) {
      return;
    }

    const nextIndex = (selectedIndex + direction + effectOptions.length) % effectOptions.length;
    setSelectedKey(effectOptions[nextIndex]?.key ?? selectedKey);
  };

  if (loading || !selectedEffect) {
    return (
      <View style={{ flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: scaleSize(14) }}>正在加载效果预览...</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(12),
          paddingBottom: 0,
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
            查看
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
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <View
            style={{
              width: stageWidth,
              height: stageHeight,
              borderRadius: scaleSize(18),
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}>
            {contentReady ? (
              <PhoneCaseDesignPreview
                modelUrl={selectedEffect.effectModelGlbUri}
                fallbackImageUri={fallbackImageUri}
                autoRotateOnReady
                deferModelMount
                allowZRotation={false}
                style={{
                  width: '100%',
                  height: '100%',
                  backgroundColor: '#FFFFFF',
                }}
                imageStyle={{
                  width: '96%',
                  height: '96%',
                }}
              />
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

          {effectOptions.length > 1 ? (
            <>
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: '50%',
                  marginTop: -arrowButtonSize / 2,
                }}>
                <ArrowButton direction="left" size={arrowButtonSize} onPress={() => handleSelectStep(-1)} />
              </View>

              <View
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '50%',
                  marginTop: -arrowButtonSize / 2,
                }}>
                <ArrowButton direction="right" size={arrowButtonSize} onPress={() => handleSelectStep(1)} />
              </View>
            </>
          ) : null}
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
              {selectedEffect.label || '当前预览'}
            </Text>
            <View style={{ marginLeft: scaleSize(3) }}>
              <RotateIndicatorIcon size={scaleSize(20)} color="#222222" />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
