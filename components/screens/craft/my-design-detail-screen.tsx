import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { PhoneCaseDesignPreview } from '@/components/phone-case';
import { RotateIndicatorIcon } from '@/components/ui/app-illustrations';
import { AppleLogo } from '@/components/select/selection-page-shell';
import { listCatalogBrands, type CatalogBrand } from '@/features/catalog';
import { loadDiyDraft } from '@/features/diy-editor/repository';
import type { DiyDraft } from '@/features/diy-editor/types';
import { useDesignScale } from '@/hooks/use-design-scale';

/**
 * 返回按钮图标。
 */
function BackIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5L8 12L15 19"
        stroke="#222222"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 华为品牌小图标。
 */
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

/**
 * 根据品牌渲染详情页里的品牌图标。
 */
function BrandDetailMark({
  brandName,
  brandLogoUri,
  size,
}: {
  brandName?: string;
  brandLogoUri?: string;
  size: number;
}) {
  if (brandLogoUri) {
    return (
      <Image
        source={{ uri: brandLogoUri }}
        resizeMode="contain"
        style={{
          width: size,
          height: size,
        }}
      />
    );
  }

  const normalizedBrand = brandName?.trim().toLowerCase();

  if (normalizedBrand?.includes('华为') || normalizedBrand?.includes('huawei')) {
    return <HuaweiMark size={size} color="#222222" />;
  }

  return <AppleLogo size={size} color="#222222" />;
}

/**
 * 读取单个路由参数。
 */
function getSingleParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

/**
 * 将草稿更新时间格式化为设计稿样式。
 */
function formatDraftUpdatedAt(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const pad = (input: number) => input.toString().padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function resolveBrandLogoFromCatalog(brandName: string | undefined, catalogBrands: CatalogBrand[]) {
  const normalizedBrandName = brandName?.trim().toLowerCase();

  if (!normalizedBrandName) {
    return undefined;
  }

  return catalogBrands.find((brand) => brand.label.trim().toLowerCase() === normalizedBrandName)?.logoUri;
}

/**
 * 我的设计详情页。
 */
export function MyDesignDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ draftId?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const [draft, setDraft] = useState<DiyDraft | null>(null);
  const [resolvedBrandLogoUri, setResolvedBrandLogoUri] = useState<string | undefined>();
  const draftId = getSingleParam(params.draftId);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      const hydrateDetail = async () => {
        if (!draftId) {
          router.back();
          return;
        }

        const nextDraft = await loadDiyDraft(draftId);

        if (cancelled) {
          return;
        }

        if (!nextDraft) {
          router.back();
          return;
        }

        setDraft(nextDraft);
        setResolvedBrandLogoUri(nextDraft.product.brandLogoUri);

        if (nextDraft.product.brandLogoUri) {
          return;
        }

        try {
          const catalogBrands = await listCatalogBrands();
          const nextBrandLogoUri = resolveBrandLogoFromCatalog(nextDraft.product.brandName, catalogBrands);

          if (!cancelled) {
            setResolvedBrandLogoUri(nextBrandLogoUri);
          }
        } catch {
          if (!cancelled) {
            setResolvedBrandLogoUri(undefined);
          }
        }
      };

      void hydrateDetail();

      return () => {
        cancelled = true;
      };
    }, [draftId, router])
  );

  const previewUri = useMemo(() => {
    if (draft?.renderedPreviewUri) {
      return draft.renderedPreviewUri;
    }

    if (draft?.summary.coverPreviewUri) {
      return draft.summary.coverPreviewUri;
    }

    return undefined;
  }, [draft?.renderedPreviewUri, draft?.summary.coverPreviewUri]);

  const metaText = useMemo(() => {
    if (!draft) {
      return '';
    }

    const craftTextParts = [
      draft.product.effectLabel,
      draft.product.materialVariantLabel ?? draft.product.materialLabel,
    ].filter(Boolean);

    const parts = [
      craftTextParts.length > 0 ? craftTextParts.join(' ') : '未完成设计配置',
      formatDraftUpdatedAt(draft.updatedAt),
    ].filter(Boolean);

    return parts.join('  ');
  }, [draft]);

  if (!draft) {
    return <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View
        style={{
          paddingTop: insets.top + scaleSize(10),
          paddingHorizontal: scaleSize(12),
          paddingBottom: scaleSize(12),
          flexDirection: 'row',
          alignItems: 'center',
        }}>
        <Pressable
          onPress={() => router.back()}
          style={{
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <BackIcon size={scaleSize(24)} />
        </Pressable>
        <Text
          style={{
            marginLeft: scaleSize(8),
            color: '#222222',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(18),
            fontWeight: '500',
          }}>
          我的设计
        </Text>
      </View>

      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: scaleSize(32),
        }}>
        <View
          style={{
            width: scaleSize(295),
            height: scaleSize(590),
            alignSelf: 'center',
            marginTop: scaleSize(10),
            backgroundColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <PhoneCaseDesignPreview
            modelUrl={draft.product.caseModelGlbUri}
            baseTextureUri={draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri}
            caseMaterialTextureUri={draft.product.caseMaterialImageUri}
            backgroundTextureUri={draft.product.craftMode === 'dual' ? draft.summary.printImg1Uri : undefined}
            backgroundLayerOpacity={draft.summary.backgroundLayerOpacity ?? 1}
            foregroundTextureUri={draft.product.craftMode === 'dual' ? draft.summary.printImg2Uri : draft.summary.printImg1Uri}
            fallbackImageUri={previewUri}
            allowZRotation
            autoRotateOnReady
            style={{
              width: '95%',
              height: '95%',
              backgroundColor: '#FFFFFF',
            }}
            imageStyle={{ width: '100%', height: '100%' }}
          />
        </View>

        <View
          style={{
            marginTop: scaleSize(8),
            alignItems: 'center',
            gap: scaleSize(12),
          }}>
          <View
            style={{
              width: scaleSize(320),
              minHeight: scaleSize(72),
              borderRadius: scaleSize(18),
              backgroundColor: '#FFFFFF',
              paddingHorizontal: scaleSize(18),
              paddingTop: scaleSize(15),
              paddingBottom: Math.max(insets.bottom, scaleSize(18)),
              flexDirection: 'row',
              alignItems: 'center',
              // justifyContent: 'space-between',
            }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
              <BrandDetailMark
                brandName={draft.product.brandName}
                brandLogoUri={draft.product.brandLogoUri ?? resolvedBrandLogoUri}
                size={scaleSize(16)}
              />
              <Text
                numberOfLines={2}
                style={{
                  flex: 1,
                  marginLeft: scaleSize(8),
                  color: '#2D2D2D',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(17),
                }}>
                {metaText}
              </Text>
            </View>
            <RotateIndicatorIcon size={scaleSize(20)} color="#222222" />
          </View>
        </View>
      </ScrollView>

    </View>
  );
}
