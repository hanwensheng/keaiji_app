import { useEffect, useMemo, useState } from 'react';
import type { Href } from 'expo-router';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { EffectMediaStage } from '@/components/screens/craft/effect-media-stage';
import { RotateIndicatorIcon } from '@/components/ui/app-illustrations';
import { buildCatalogEffectMediaItems, listCatalogEffects, type CatalogEffect } from '@/features/catalog';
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

function getInitialMediaIndex(value?: string) {
  const nextIndex = Number(value);

  return Number.isFinite(nextIndex) && nextIndex >= 0 ? Math.floor(nextIndex) : 0;
}

/**
 * 效果模型查看页。
 */
export function EffectModelPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height, scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    selectedKey?: string | string[];
    mediaIndex?: string | string[];
  }>();
  const [draftId, setDraftId] = useState<string | null>(pickFirstParam(params.draftId) ?? null);
  const [effectOptions, setEffectOptions] = useState<CatalogEffect[]>([]);
  const [selectedKey, setSelectedKey] = useState(pickFirstParam(params.selectedKey) ?? '');
  const [mediaIndex, setMediaIndex] = useState(getInitialMediaIndex(pickFirstParam(params.mediaIndex)));
  const [loading, setLoading] = useState(true);

  const selectedEffect = useMemo(
    () => effectOptions.find((item) => item.key === selectedKey) ?? effectOptions[0],
    [effectOptions, selectedKey]
  );
  const mediaItems = useMemo(() => buildCatalogEffectMediaItems(selectedEffect, 'model'), [selectedEffect]);
  const headerHeight = insets.top + scaleSize(44);
  const footerBottom = Math.max(insets.bottom, scaleSize(40));
  const previewStageHeight = scaleSize(579);
  const labelGap = scaleSize(33);
  const labelHeight = scaleSize(18);
  const contentHeight = previewStageHeight + labelGap + labelHeight;
  const availableHeight = Math.max(scaleSize(640), height - headerHeight - footerBottom);
  const contentTop = Math.max(0, (availableHeight - contentHeight) / 2);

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
    if (mediaItems.length > 0 && mediaIndex > mediaItems.length - 1) {
      setMediaIndex(0);
    }
  }, [mediaIndex, mediaItems.length]);

  const handleBack = () => {
    router.dismissTo({
      pathname: '/select-effect',
      params: {
        ...(draftId ? { draftId } : null),
      },
    } as Href);
  };

  if (loading || !selectedEffect || mediaItems.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="small" color="#222222" />
        <Text style={{ marginTop: scaleSize(10), color: '#222222', fontSize: scaleSize(14) }}>
          正在加载效果预览...
        </Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#F2F2F2' }}>
      <View
        style={{
          paddingTop: insets.top,
          height: headerHeight,
        }}>
        <View
          style={{
            height: scaleSize(44),
            position: 'relative',
            width: '100%',
          }}>
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={handleBack}
            style={{
              position: 'absolute',
              left: scaleSize(12),
              top: scaleSize(10),
              width: scaleSize(24),
              height: scaleSize(24),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <BackButton size={scaleSize(24)} />
          </Pressable>
          <Text
            numberOfLines={1}
            style={{
              position: 'absolute',
              left: scaleSize(38),
              top: scaleSize(11),
              right: scaleSize(12),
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
          paddingTop: contentTop,
          alignItems: 'center',
        }}>
        <EffectMediaStage
          items={mediaItems}
          mediaIndex={mediaIndex}
          onChangeIndex={setMediaIndex}
          showCounter={false}
          stageHeight={previewStageHeight}
          renderMode="model"
          layout={{
            centerWidth: 285,
            centerHeight: 579,
            sideWidth: 236.56,
            sideHeight: 480,
            centerTop: 0,
            sideVisibleWidth: 40,
            arrowHorizontalInset: 12,
          }}
        />

        <View
          pointerEvents="none"
          style={{
            marginTop: labelGap,
            height: labelHeight,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            numberOfLines={1}
            style={{
              maxWidth: scaleSize(180),
              color: '#222222',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(12),
              fontWeight: '400',
            }}>
            {selectedEffect.label || '当前预览'}
          </Text>
          <View style={{ marginLeft: scaleSize(6) }}>
            <RotateIndicatorIcon size={scaleSize(16)} color="#222222" />
          </View>
        </View>
      </View>
    </View>
  );
}
