import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PhoneCaseDesignPreview } from '@/components/phone-case';
import { listCatalogEffects, type CatalogEffect } from '@/features/catalog';
import { resolveDiyDraftSession } from '@/features/diy-editor/repository';
import { useDesignScale } from '@/hooks/use-design-scale';
import { pickFirstParam } from '@/utils/route-params';

function BackButton({ size, onPress }: { size: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={12}
      onPress={onPress}
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M15.5 4L8 12L15.5 20"
          stroke="#15171E"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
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

export function EffectModelPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height, scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    selectedKey?: string | string[];
  }>();
  const [draftId, setDraftId] = useState<string | null>(pickFirstParam(params.draftId) ?? null);
  const [effectOptions, setEffectOptions] = useState<CatalogEffect[]>([]);
  const [selectedKey, setSelectedKey] = useState(pickFirstParam(params.selectedKey) ?? '');
  const [loading, setLoading] = useState(true);

  const selectedIndex = useMemo(
    () => Math.max(0, effectOptions.findIndex((item) => item.key === selectedKey)),
    [effectOptions, selectedKey]
  );
  const selectedEffect = effectOptions[selectedIndex] ?? effectOptions[0];
  const fallbackImageUri = selectedEffect?.imageUri ?? selectedEffect?.previewImageUris[0];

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
      <View style={{ flex: 1, backgroundColor: '#F7F7F7', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: scaleSize(14) }}>正在加载效果预览...</Text>
      </View>
    );
  }

  const previewStageHeight = Math.min(scaleSize(470), Math.max(scaleSize(320), height - scaleSize(360)));
  const arrowTop = insets.top + scaleSize(116) + previewStageHeight / 2 - scaleSize(20);

  return (
    <View style={{ flex: 1, backgroundColor: '#F7F7F7' }}>
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(16),
        }}>
        <View
          style={{
            height: scaleSize(44),
            flexDirection: 'row',
            alignItems: 'center',
          }}>
          <BackButton size={scaleSize(24)} onPress={handleBack} />
          <Text
            style={{
              marginLeft: scaleSize(8),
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
          paddingHorizontal: scaleSize(20),
        }}>
        <View
          style={{
            height: previewStageHeight,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: scaleSize(36),
          }}>
          <PhoneCaseDesignPreview
            modelUrl={selectedEffect.effectModelGlbUri}
            fallbackImageUri={fallbackImageUri}
            autoRotateOnReady
            deferModelMount
            allowZRotation={false}
            style={{
              width: scaleSize(260),
              height: scaleSize(520),
              backgroundColor: '#F7F7F7',
            }}
            imageStyle={{ width: '100%', height: '100%' }}
          />
        </View>

        <View
          style={{
            position: 'absolute',
            left: scaleSize(22),
            top: arrowTop,
          }}>
          <ArrowButton direction="left" size={scaleSize(40)} onPress={() => handleSelectStep(-1)} />
        </View>

        <View
          style={{
            position: 'absolute',
            right: scaleSize(22),
            top: arrowTop,
          }}>
          <ArrowButton direction="right" size={scaleSize(40)} onPress={() => handleSelectStep(1)} />
        </View>

        <View
          style={{
            marginTop: scaleSize(10),
            alignItems: 'center',
          }}>
          <Text
            style={{
              color: '#8E8E93',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(18),
            }}>
            {`${selectedIndex + 1}/${Math.max(effectOptions.length, 1)}`}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(8),
              color: '#222222',
              fontSize: scaleSize(15),
              lineHeight: scaleSize(22),
              fontWeight: '500',
              textAlign: 'center',
            }}>
            {selectedEffect.label}
          </Text>
        </View>
      </View>

    </View>
  );
}
