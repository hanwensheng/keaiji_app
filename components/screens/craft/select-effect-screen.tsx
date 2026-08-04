import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { PreviewBrandMark } from '@/components/phone-case';
import { EffectMediaStage } from '@/components/screens/craft/effect-media-stage';
import type { SelectionOption } from '@/components/select/selection-option-page';
import { SelectionOptionPage } from '@/components/select/selection-option-page';
import { resolveCraftModeByEffect } from '@/components/select/select-options';
import { RotateIndicatorIcon } from '@/components/ui/app-illustrations';
import { prefetchModelUris, resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import {
  buildCatalogEffectMediaItems,
  getCatalogEffectById,
  getCatalogEffectMediaModelCounter,
  listCatalogBrands,
  listCatalogEffects,
  type CatalogBrand,
  type CatalogEffect,
} from '@/features/catalog';
import {
  resolveDiyDraftSession,
  updateDraftCraftMode,
  updateDraftProductSelection,
} from '@/features/diy-editor/repository';
import { useDesignScale } from '@/hooks/use-design-scale';
import { pickFirstParam } from '@/utils/route-params';
import { BackButton } from './effect-model-preview-screen';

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

function normalizeBrandName(value: string | undefined) {
  const normalized = value?.trim().toLowerCase().replace(/\s+/g, '');

  if (!normalized) {
    return undefined;
  }

  if (normalized.includes('华为') || normalized.includes('huawei')) {
    return 'huawei';
  }

  if (normalized.includes('苹果') || normalized.includes('apple') || normalized.includes('iphone')) {
    return 'apple';
  }

  if (normalized.includes('小米') || normalized.includes('xiaomi') || normalized.includes('redmi')) {
    return 'xiaomi';
  }

  if (normalized.includes('荣耀') || normalized.includes('honor')) {
    return 'honor';
  }

  if (normalized.includes('三星') || normalized.includes('samsung')) {
    return 'samsung';
  }

  return normalized;
}

function resolveBrandLogoFromCatalog(
  params: { brandId?: string; brandName?: string },
  catalogBrands: CatalogBrand[]
) {
  const normalizedBrandName = normalizeBrandName(params.brandName);

  if (params.brandId) {
    const matchedById = catalogBrands.find((brand) => brand.id === params.brandId);

    if (matchedById?.logoUri) {
      return matchedById.logoUri;
    }
  }

  if (!normalizedBrandName) {
    return undefined;
  }

  return catalogBrands.find((brand) => normalizeBrandName(brand.label) === normalizedBrandName)?.logoUri;
}

function CloseIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M6 6L18 18" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Path d="M18 6L6 18" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

function wrapMediaIndex(index: number, length: number) {
  if (length <= 0) {
    return 0;
  }

  return (index + length) % length;
}

function resolveEffectImageUris(effect?: CatalogEffect | null) {
  if (!effect) {
    return [] as string[];
  }

  return Array.from(
    new Set(
      [effect.imageUri, ...effect.previewImageUris]
        .map((uri) => uri?.trim())
        .filter((uri): uri is string => Boolean(uri))
    )
  );
}

function buildSelectionOptions(effectOptions: CatalogEffect[], cachedEffectUriMap: Record<string, string>) {
  return effectOptions.reduce<SelectionOption[]>((options, item) => {
    const primaryImage = item.imageUri ? { uri: cachedEffectUriMap[item.imageUri] ?? item.imageUri } : undefined;
    const previewImages = [
      ...(primaryImage ? [primaryImage] : []),
      ...item.previewImageUris.map((uri) => ({ uri: cachedEffectUriMap[uri] ?? uri })),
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
  const insets = useSafeAreaInsets();
  const { height, scale, scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const [effectOptions, setEffectOptions] = useState<CatalogEffect[]>([]);
  const [cachedEffectUriMap, setCachedEffectUriMap] = useState<Record<string, string>>({});
  const [selectedKey, setSelectedKey] = useState('');
  const [mediaIndex, setMediaIndex] = useState(0);
  const [draftId, setDraftId] = useState<string | null>(pickFirstParam(params.draftId) ?? null);
  const [isHydratingDraft, setIsHydratingDraft] = useState(true);
  const [isLoadingEffects, setIsLoadingEffects] = useState(true);
  const [fullscreenVisible, setFullscreenVisible] = useState(false);
  const [fullscreenMediaIndex, setFullscreenMediaIndex] = useState(0);
  const [brandName, setBrandName] = useState<string | undefined>();
  const [brandLogoUri, setBrandLogoUri] = useState<string | undefined>();

  const selectionOptions = useMemo(
    () => buildSelectionOptions(effectOptions, cachedEffectUriMap),
    [cachedEffectUriMap, effectOptions]
  );
  const selectedOption = useMemo(
    () => selectionOptions.find((item) => item.key === selectedKey) ?? selectionOptions[0],
    [selectionOptions, selectedKey]
  );
  const selectedEffect = useMemo(
    () => effectOptions.find((item) => item.key === selectedKey) ?? effectOptions[0],
    [effectOptions, selectedKey]
  );
  const mediaItems = useMemo(
    () =>
      buildCatalogEffectMediaItems(selectedEffect, 'mixed').map((item) => ({
        ...item,
        imageUri: item.imageUri ? cachedEffectUriMap[item.imageUri] ?? item.imageUri : undefined,
      })),
    [cachedEffectUriMap, selectedEffect]
  );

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
        const effectImageUris = Array.from(
          new Set(nextEffects.flatMap((effect) => resolveEffectImageUris(effect)))
        );
        void prefetchModelUris(effectImageUris, 'normal', 'image');
        void Promise.all(
          effectImageUris.map(async (uri) => [
            uri,
            await resolveCachedDeviceAssetUri(uri, { strategy: 'fast', priority: 'normal' }).catch(() => uri),
          ] as const)
        ).then((pairs) => {
          if (isMounted) {
            setCachedEffectUriMap(Object.fromEntries(pairs));
          }
        });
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

      const nextBrandName = nextDraft.product.brandName ?? pickFirstParam(params.brand)?.trim() ?? undefined;
      const nextBrandId = nextDraft.product.brandId;
      const catalogBrands = await listCatalogBrands().catch(() => [] as CatalogBrand[]);

      if (!isMounted) {
        return;
      }

      setDraftId(nextDraft.draftId);
      setBrandName(nextBrandName);
      setBrandLogoUri(
        resolveBrandLogoFromCatalog({ brandId: nextBrandId, brandName: nextBrandName }, catalogBrands) ??
          nextDraft.product.brandLogoUri
      );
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
    setFullscreenMediaIndex(0);
    setFullscreenVisible(false);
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
    void prefetchModelUris(priorityUris, 'high');
  }, [mediaIndex, mediaItems]);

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

  const openFullscreenPreview = () => {
    if (!mediaItems.length) {
      return;
    }

    const nextIndex = wrapMediaIndex(mediaIndex, mediaItems.length);
    const currentItem = mediaItems[nextIndex];

    if (currentItem?.type === 'model') {
      void prefetchModelUris([currentItem.modelUrl], 'high');
    }

    setFullscreenMediaIndex(nextIndex);
    setFullscreenVisible(true);
  };

  const closeFullscreenPreview = () => {
    setFullscreenVisible(false);
    setMediaIndex(fullscreenMediaIndex);
  };

  const isInitialLoading = isHydratingDraft || isLoadingEffects;
  const hasEffectPreview = selectionOptions.length > 0 && mediaItems.length > 0;
  const disabledMessage = isInitialLoading ? '正在加载效果配置...' : '暂无效果数据';
  const fullscreenHeaderHeight = insets.top + scaleSize(44);
  const fullscreenFooterBottom = Math.max(insets.bottom + scaleSize(20), scaleSize(40));
  const fullscreenLabelGap = scaleSize(12);
  const fullscreenLabelHeight = scaleSize(18);
  const fullscreenStageHeight = Math.max(
    scaleSize(320),
    height - fullscreenHeaderHeight - fullscreenFooterBottom - fullscreenLabelGap - fullscreenLabelHeight
  );
  const fullscreenStageHeightInDesignUnits = fullscreenStageHeight / scale;

  return (
    <>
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
                  {fullscreenVisible ? (
                    <View style={{ flex: 1, backgroundColor: '#000000' }} />
                  ) : (
                    <EffectMediaStage
                      items={mediaItems}
                      mediaIndex={mediaIndex}
                      onChangeIndex={setMediaIndex}
                      stageHeight={mediaStageHeight}
                      renderMode="mixed"
                      showCounter={false}
                      sidePreviewMode="image"
                      activeModelCacheStrategy="smart"
                      renderActiveOnly
                      preferStageViewer
                      stagePreloadRadius={0}
                      layout={{
                        centerWidth: 286,
                        centerHeight: 482,
                        sideWidth: 236,
                        sideHeight: 430,
                        sideVisibleWidth: 48,
                        counterGap: 8,
                      }}
                    />
                  )}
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
                    onPress={openFullscreenPreview}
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

      {fullscreenVisible ? (
        <Modal
          animationType="fade"
          hardwareAccelerated
          onRequestClose={closeFullscreenPreview}
          presentationStyle="fullScreen"
          statusBarTranslucent
          visible>
          <View style={{ flex: 1, backgroundColor: '#000000' }}>
            <StatusBar style="light" />
            <View
              style={{
                paddingTop: insets.top,
                height: fullscreenHeaderHeight,
                position: 'relative',
                width: '100%',
              }}>
              <Pressable
                accessibilityRole="button"
                hitSlop={12}
                onPress={closeFullscreenPreview}
                style={{
                  position: 'absolute',
                  left: scaleSize(12),
                  top: insets.top + scaleSize(10),
                  width: scaleSize(24),
                  height: scaleSize(24),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <BackButton size={scaleSize(24)} color="#FFFFFF" />
              </Pressable>
              <Text
                numberOfLines={1}
                style={{
                  position: 'absolute',
                  left: scaleSize(42),
                  top: insets.top + scaleSize(11),
                  right: scaleSize(12),
                  color: '#FFFFFF',
                  fontSize: scaleSize(16),
                  fontWeight: '500',
                }}>
                查看
              </Text>
            </View>

            <View
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'flex-end',
                paddingBottom: fullscreenFooterBottom,
              }}>
              <EffectMediaStage
                items={mediaItems}
                mediaIndex={fullscreenMediaIndex}
                onChangeIndex={setFullscreenMediaIndex}
                showCounter={false}
                stageHeight={fullscreenStageHeight}
                renderMode="mixed"
                sidePreviewMode="image"
                activeModelCacheStrategy="cache-first"
                activeRenderQuality="high"
                deferActiveModelMount={false}
                renderActiveOnly
                preferStageViewer
                layout={{
                  centerWidth: 300,
                  centerHeight: fullscreenStageHeightInDesignUnits,
                  sideWidth: 250,
                  sideHeight: fullscreenStageHeightInDesignUnits * 0.86,
                  sideVisibleWidth: 30,
                  sideClipRatio: 0.065,
                  sideInnerEdgeInset: 0,
                  centerCameraFitScale: 1.13,
                  sideCameraFitScale: 1.18,
                  arrowHorizontalInset: 12,
                }}
              />

              <View
                pointerEvents="none"
                style={{
                  marginTop: fullscreenLabelGap,
                  height: fullscreenLabelHeight,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <PreviewBrandMark brandName={brandName} brandLogoUri={brandLogoUri} size={scaleSize(16)} />
                <Text
                  numberOfLines={1}
                  style={{
                    maxWidth: scaleSize(180),
                    marginLeft: scaleSize(5),
                    color: '#FFFFFF',
                    fontSize: scaleSize(12),
                    fontWeight: '400',
                  }}>
                  {selectedEffect?.label || '当前预览'}
                </Text>
                <View style={{ marginLeft: scaleSize(6) }}>
                  <RotateIndicatorIcon size={scaleSize(16)} color="#FFFFFF" />
                </View>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}
