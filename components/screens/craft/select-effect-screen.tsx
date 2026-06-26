import { useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { EffectMediaStage } from '@/components/screens/craft/effect-media-stage';
import type { SelectionOption } from '@/components/select/selection-option-page';
import { SelectionOptionPage } from '@/components/select/selection-option-page';
import { resolveCraftModeByEffect } from '@/components/select/select-options';
import { prefetchModelUris } from '@/features/app-cache/model-cache';
import {
  buildCatalogEffectMediaItems,
  getCatalogEffectById,
  getCatalogEffectMediaModelCounter,
  listCatalogEffects,
  type CatalogEffect,
} from '@/features/catalog';
import {
  resolveDiyDraftSession,
  updateDraftCraftMode,
  updateDraftProductSelection,
} from '@/features/diy-editor/repository';
import { useDesignScale } from '@/hooks/use-design-scale';
import { pickFirstParam } from '@/utils/route-params';

function FullscreenIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M2.5 6V2.5H6" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M10 2.5H13.5V6" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M13.5 10V13.5H10" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M6 13.5H2.5V10" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M2.5 2.5L6.2 6.2" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M13.5 2.5L9.8 6.2" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M13.5 13.5L9.8 9.8" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M2.5 13.5L6.2 9.8" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );
}

function buildSelectionOptions(effectOptions: CatalogEffect[]) {
  return effectOptions.reduce<SelectionOption[]>((options, item) => {
    const primaryImage = item.imageUri ? { uri: item.imageUri } : undefined;
    const previewImages = [
      ...(primaryImage ? [primaryImage] : []),
      ...item.previewImageUris.map((uri) => ({ uri })),
    ];
    const image = primaryImage ?? previewImages[0];

    if (!image) {
      return options;
    }

    options.push({
      key: item.key,
      title: item.label,
      subtitle: item.intro || '',
      image,
      previewImages,
    });

    return options;
  }, []);
}

/**
 * 选择效果页面主体。
 */
export function SelectEffectScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const [effectOptions, setEffectOptions] = useState<CatalogEffect[]>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [mediaIndex, setMediaIndex] = useState(0);
  const [draftId, setDraftId] = useState<string | null>(pickFirstParam(params.draftId) ?? null);
  const [isHydratingDraft, setIsHydratingDraft] = useState(true);
  const [isLoadingEffects, setIsLoadingEffects] = useState(true);
  const [stageRemountKey, setStageRemountKey] = useState(0);
  const isOpeningPreviewRef = useRef(false);
  const shouldRemountStageOnFocusRef = useRef(false);
  const openingPreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectionOptions = useMemo(() => buildSelectionOptions(effectOptions), [effectOptions]);
  const selectedOption = useMemo(
    () => selectionOptions.find((item) => item.key === selectedKey) ?? selectionOptions[0],
    [selectionOptions, selectedKey]
  );
  const selectedEffect = useMemo(
    () => effectOptions.find((item) => item.key === selectedKey) ?? effectOptions[0],
    [effectOptions, selectedKey]
  );
  const mediaItems = useMemo(() => buildCatalogEffectMediaItems(selectedEffect, 'mixed'), [selectedEffect]);

  useEffect(() => {
    let isMounted = true;

    async function loadEffects() {
      setIsLoadingEffects(true);

      try {
        const nextEffects = await listCatalogEffects();

        if (!isMounted) {
          return;
        }

        setEffectOptions(nextEffects);
      } finally {
        if (isMounted) {
          setIsLoadingEffects(false);
        }
      }
    }

    void loadEffects();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function hydrateDraft() {
      const nextDraft = await resolveDiyDraftSession({
        draftId: draftId ?? pickFirstParam(params.draftId) ?? undefined,
        modelName: pickFirstParam(params.model)?.trim() || undefined,
        brandName: pickFirstParam(params.brand)?.trim() || undefined,
        createIfMissing: false,
      });

      if (!isMounted) {
        return;
      }

      if (!nextDraft) {
        router.replace({
          pathname: '/home',
          params: {
            tab: 'my-designs',
          },
        });
        return;
      }

      setDraftId(nextDraft.draftId);
      setSelectedKey(nextDraft.product.effectKey ?? '');
      setIsHydratingDraft(false);
    }

    void hydrateDraft();

    return () => {
      isMounted = false;
    };
  }, [draftId, params.brand, params.draftId, params.model, router]);

  useEffect(() => {
    if (!selectedKey && selectionOptions[0]) {
      setSelectedKey(selectionOptions[0].key);
    }
  }, [selectedKey, selectionOptions]);

  useEffect(() => {
    setMediaIndex(0);
  }, [selectedKey]);

  useEffect(() => {
    if (!mediaItems.length) {
      return;
    }

    const safeIndex = mediaItems.length > 0 ? ((mediaIndex % mediaItems.length) + mediaItems.length) % mediaItems.length : 0;
    const priorityIndexes = new Set([
      safeIndex,
      (safeIndex - 1 + mediaItems.length) % mediaItems.length,
      (safeIndex + 1) % mediaItems.length,
    ]);
    const priorityUris = mediaItems
      .filter((item, index) => priorityIndexes.has(index) && item.type === 'model')
      .map((item) => (item.type === 'model' ? item.modelUrl : undefined));
    const normalUris = mediaItems
      .filter((item, index) => !priorityIndexes.has(index) && item.type === 'model')
      .map((item) => (item.type === 'model' ? item.modelUrl : undefined));

    void prefetchModelUris(priorityUris, 'high');
    void prefetchModelUris(normalUris, 'normal');
  }, [mediaIndex, mediaItems]);

  useEffect(() => {
    return () => {
      if (openingPreviewTimerRef.current) {
        clearTimeout(openingPreviewTimerRef.current);
      }
    };
  }, []);

  useFocusEffect(() => {
    if (shouldRemountStageOnFocusRef.current) {
      shouldRemountStageOnFocusRef.current = false;
      setStageRemountKey((current) => current + 1);
    }
  });

  const goBackToCraft = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  };

  const handleConfirm = async () => {
    if (draftId) {
      const effectDetail = selectedEffect?.id
        ? await getCatalogEffectById(selectedEffect.id, selectedEffect)
        : selectedEffect;
      const nextCraftMode = resolveCraftModeByEffect({
        effectKey: effectDetail?.key ?? selectedEffect?.key ?? selectedOption?.key,
        effectLabel: effectDetail?.label ?? selectedEffect?.label ?? selectedOption?.title,
      });

      await updateDraftCraftMode(draftId, nextCraftMode);
      await updateDraftProductSelection(draftId, {
        craftMode: nextCraftMode,
        effectKey: effectDetail?.key ?? selectedEffect?.key ?? selectedOption?.key,
        effectId: effectDetail?.id ?? selectedEffect?.id,
        effectLabel: effectDetail?.label ?? selectedEffect?.label ?? selectedOption?.title,
        effectPrice: effectDetail?.price ?? selectedEffect?.price,
      });
    }

    goBackToCraft();
  };

  const openEffectModelPreview = () => {
    if (isOpeningPreviewRef.current) {
      return;
    }

    isOpeningPreviewRef.current = true;
    shouldRemountStageOnFocusRef.current = true;
    router.push({
      pathname: '/effect-model-preview',
      params: {
        ...(draftId ? { draftId } : null),
        ...(selectedEffect?.key ? { selectedKey: selectedEffect.key } : null),
        mediaIndex: String(mediaIndex),
      },
    });

    if (openingPreviewTimerRef.current) {
      clearTimeout(openingPreviewTimerRef.current);
    }

    openingPreviewTimerRef.current = setTimeout(() => {
      isOpeningPreviewRef.current = false;
      openingPreviewTimerRef.current = null;
    }, 800);
  };

  const isInitialLoading = isHydratingDraft || isLoadingEffects;
  const hasEffectPreview = selectionOptions.length > 0 && mediaItems.length > 0;
  const disabledMessage = isInitialLoading ? '正在加载效果配置...' : '暂无效果数据';

  return (
    <SelectionOptionPage
      title="选择呈现效果"
      options={selectionOptions}
      appearance="darkPreview"
      selectedKey={selectedOption?.key ?? selectionOptions[0]?.key ?? ''}
      onSelect={setSelectedKey}
      onBack={goBackToCraft}
      confirmDisabled={!hasEffectPreview}
      emptySubtitle={disabledMessage}
      onConfirm={() => {
        void handleConfirm();
      }}
      renderPreviewStage={({ previewStageHeight }) => (
        (() => {
          const controlsHeight = scaleSize(31);
          const controlsGap = scaleSize(8);
          const stageAvailableHeight = Math.max(0, previewStageHeight - controlsHeight - controlsGap);
          const mediaStageHeight = Math.min(scaleSize(510), stageAvailableHeight);
          const counter = getCatalogEffectMediaModelCounter(mediaItems, mediaIndex);

          if (!hasEffectPreview) {
            return (
              <View
                style={{
                  flex: 1,
                  minHeight: previewStageHeight,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {isInitialLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: scaleSize(14) }}>
                    暂无效果数据
                  </Text>
                )}
              </View>
            );
          }

          return (
            <View
              style={{
                flex: 1,
                minHeight: 0,
                justifyContent: 'flex-end',
                alignItems: 'center',
              }}>
              <View style={{ width: '100%', height: mediaStageHeight }}>
                <EffectMediaStage
                  key={stageRemountKey}
                  items={mediaItems}
                  mediaIndex={mediaIndex}
                  onChangeIndex={setMediaIndex}
                  stageHeight={mediaStageHeight}
                  renderMode="mixed"
                  showCounter={false}
                  layout={{
                    centerWidth: 286,
                    centerHeight: 482,
                    sideWidth: 236,
                    sideHeight: 430,
                    sideVisibleWidth: 48,
                    counterGap: 8,
                  }}
                />
              </View>
              <View
                style={{
                  width: '100%',
                  minHeight: controlsHeight,
                  marginTop: controlsGap,
                  paddingHorizontal: scaleSize(20),
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={openEffectModelPreview}
                  style={{
                    width: scaleSize(91),
                    height: scaleSize(27),
                    borderRadius: scaleSize(14),
                    backgroundColor: 'rgba(255,255,255,0.18)',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <FullscreenIcon size={scaleSize(16)} color="#FFFFFF" />
                  <Text
                    style={{
                      marginLeft: scaleSize(6),
                      color: '#FFFFFF',
                      fontFamily: 'Inter',
                      fontSize: scaleSize(14),
                      fontStyle: 'normal',
                      fontWeight: '400',
                    }}>
                    全屏
                  </Text>
                </Pressable>
                {counter ? (
                  <Text
                    style={{
                      position: 'absolute',
                      right: scaleSize(20),
                      color: 'rgba(255,255,255,0.72)',
                      fontSize: scaleSize(12),
                      fontWeight: '400',
                    }}>
                    {counter}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })()
      )}
    />
  );
}
