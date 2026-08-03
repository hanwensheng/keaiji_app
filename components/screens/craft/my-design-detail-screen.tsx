import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { PhoneCaseDesignPreview, PreviewBrandMark } from '@/components/phone-case';
import { RotateIndicatorIcon } from '@/components/ui/app-illustrations';
import { listCatalogBrands, type CatalogBrand } from '@/features/catalog';
import { loadUserDesignById, type UserDesignRecord } from '@/features/my-designs';
import { useDesignScale } from '@/hooks/use-design-scale';

function BackIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M15 5L8 12L15 19" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function getSingleParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatUpdatedAt(value?: string) {
  if (!value) {
    return '';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const pad = (input: number) => input.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function resolveBrandLogoFromCatalog(brandName: string | undefined, catalogBrands: CatalogBrand[]) {
  const normalizedBrandName = brandName?.trim().toLowerCase();
  return normalizedBrandName
    ? catalogBrands.find((brand) => brand.label.trim().toLowerCase() === normalizedBrandName)?.logoUri
    : undefined;
}

export function MyDesignDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ designId?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { scaleSize } = useDesignScale();
  const [design, setDesign] = useState<UserDesignRecord | null>(null);
  const [brandLogoUri, setBrandLogoUri] = useState<string | undefined>();
  const designId = getSingleParam(params.designId);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      if (!designId) {
        router.back();
        return undefined;
      }

      void loadUserDesignById(designId)
        .then(async (nextDesign) => {
          if (cancelled) {
            return;
          }

          setDesign(nextDesign);

          if (!nextDesign.brandName) {
            setBrandLogoUri(undefined);
            return;
          }

          try {
            const brands = await listCatalogBrands();
            if (!cancelled) {
              setBrandLogoUri(resolveBrandLogoFromCatalog(nextDesign.brandName, brands));
            }
          } catch {
            if (!cancelled) {
              setBrandLogoUri(undefined);
            }
          }
        })
        .catch(() => {
          if (!cancelled) {
            router.back();
          }
        });

      return () => {
        cancelled = true;
      };
    }, [designId, router])
  );

  const footerBottom = Math.max(insets.bottom + scaleSize(20), scaleSize(40));

  if (!design) {
    return <View style={{ flex: 1, backgroundColor: '#000000' }}><StatusBar style="light" /></View>;
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <StatusBar style="light" />
      <View style={{ paddingTop: insets.top + scaleSize(10), paddingHorizontal: scaleSize(12), paddingBottom: scaleSize(12), flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={() => router.back()} style={{ width: scaleSize(24), height: scaleSize(24), alignItems: 'center', justifyContent: 'center' }}>
          <BackIcon size={scaleSize(24)} />
        </Pressable>
        <Text style={{ marginLeft: scaleSize(8), color: '#FFFFFF', fontSize: scaleSize(16), lineHeight: scaleSize(24), fontWeight: '500', includeFontPadding: false }}>我的设计</Text>
      </View>

      <View style={{ flex: 1, alignItems: 'center', backgroundColor: '#000000' }}>
        <View style={{ width: screenWidth, flex: 1, backgroundColor: '#000000' }}>
          <PhoneCaseDesignPreview
            modelUrl={design.showModel}
            fallbackImageUri={design.showImg}
            allowZRotation
            autoRotateOnReady
            deferModelMount
            backgroundColor="#000000"
            presentationMode="blackGrid"
            renderQuality="high"
            modelCacheStrategy="cache-first"
            expectModel={Boolean(design.showModel)}
            hideModelFallbackMessage
            style={{ width: '100%', height: '100%', backgroundColor: '#000000' }}
            imageStyle={{ width: '100%', height: '100%' }}
          />
        </View>

        <View style={{ alignSelf: 'stretch', marginTop: scaleSize(14), marginBottom: footerBottom, minHeight: scaleSize(62), paddingHorizontal: scaleSize(18), paddingVertical: scaleSize(8) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
              <PreviewBrandMark brandName={design.brandName} brandLogoUri={brandLogoUri} size={scaleSize(16)} color="#FFFFFF" />
              <Text numberOfLines={1} style={{ flexShrink: 1, marginLeft: design.brandName ? scaleSize(8) : 0, color: '#FFFFFF', fontSize: scaleSize(12), fontWeight: '500' }}>{design.modelName}</Text>
            </View>
            <View style={{ marginLeft: scaleSize(12), flexShrink: 0 }}><RotateIndicatorIcon size={scaleSize(20)} color="#FFFFFF" /></View>
          </View>
          <View style={{ marginTop: scaleSize(14), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minWidth: 0 }}>
            <Text numberOfLines={1} style={{ flexShrink: 1, maxWidth: '60%', color: '#FFFFFF', fontSize: scaleSize(12) }}>{[design.effectLabel, design.materialLabel].filter(Boolean).join('  ') || '未完成设计配置'}</Text>
            {design.updatedAt ? <Text numberOfLines={1} style={{ marginLeft: scaleSize(16), flexShrink: 0, color: '#FFFFFF', fontSize: scaleSize(12) }}>{formatUpdatedAt(design.updatedAt)}</Text> : null}
          </View>
        </View>
      </View>
    </View>
  );
}
