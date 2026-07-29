import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { PhoneCaseDesignPreview, PreviewBrandMark } from '@/components/phone-case';
import { RotateIndicatorIcon } from '@/components/ui/app-illustrations';
import { listCatalogBrands, type CatalogBrand } from '@/features/catalog';
import { loadDiyDraft } from '@/features/diy-editor/repository';
import type { DiyDraft } from '@/features/diy-editor/types';
import { loadCachedOrderRecords, type OrderRecord } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';

/**
 * 返回按钮图标。
 */
function BackIcon({ size, color = '#222222' }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5L8 12L15 19"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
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

function isPaidDesignOrder(order: OrderRecord) {
  return (
    Boolean(order.paidAt) ||
    order.status === 'pending-shipment' ||
    order.status === 'pending-receive' ||
    order.status === 'completed'
  );
}

function firstAvailableUri(...uris: (string | undefined)[]) {
  return uris.find((uri) => Boolean(uri?.trim()));
}

function formatModelLabel(modelName?: string) {
  return modelName?.trim() || '未命名机型';
}

/**
 * 我的设计详情页。
 */
export function MyDesignDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ draftId?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { scaleSize } = useDesignScale();
  const [draft, setDraft] = useState<DiyDraft | null>(null);
  const [orderSnapshot, setOrderSnapshot] = useState<OrderRecord | null>(null);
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

        const [nextDraft, cachedOrders] = await Promise.all([
          loadDiyDraft(draftId),
          loadCachedOrderRecords().catch(() => [] as OrderRecord[]),
        ]);

        if (cancelled) {
          return;
        }

        const nextOrderSnapshot = cachedOrders.find(
          (order) => isPaidDesignOrder(order) && order.product.draftId === draftId
        );

        if (!nextDraft && !nextOrderSnapshot) {
          router.back();
          return;
        }

        setDraft(nextDraft);
        setOrderSnapshot(nextOrderSnapshot ?? null);
        const product = nextDraft?.product ?? nextOrderSnapshot?.product;

        setResolvedBrandLogoUri(nextDraft?.product.brandLogoUri);

        if (nextDraft?.product.brandLogoUri || !product?.brandName) {
          return;
        }

        try {
          const catalogBrands = await listCatalogBrands();
          const nextBrandLogoUri = resolveBrandLogoFromCatalog(product.brandName, catalogBrands);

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

  const product = draft?.product ?? orderSnapshot?.product;
  const isDualLayerDesign = draft?.product.craftMode === 'dual' || Boolean(orderSnapshot?.product.backgroundTextureUri);
  const previewUri = firstAvailableUri(
    draft?.renderedPreviewRemoteUri,
    draft?.renderedPreviewUri,
    draft?.summary.renderedPreviewRemoteUri,
    draft?.summary.renderedPreviewUri,
    orderSnapshot?.product.previewUri,
    draft?.summary.coverPreviewUri
  );
  const backgroundTextureUri = isDualLayerDesign
    ? firstAvailableUri(
        draft?.printImg1RemoteUri,
        draft?.summary.printImg1RemoteUri,
        draft?.printImg1Uri,
        draft?.summary.printImg1Uri,
        orderSnapshot?.product.backgroundTextureUri
      )
    : undefined;
  const foregroundTextureUri = firstAvailableUri(
    isDualLayerDesign ? draft?.printImg2RemoteUri : draft?.printImg1RemoteUri,
    isDualLayerDesign ? draft?.summary.printImg2RemoteUri : draft?.summary.printImg1RemoteUri,
    isDualLayerDesign ? draft?.printImg2Uri : draft?.printImg1Uri,
    isDualLayerDesign ? draft?.summary.printImg2Uri : draft?.summary.printImg1Uri,
    orderSnapshot?.product.foregroundTextureUri
  );
  const materialLabel = draft?.product.materialVariantLabel ?? product?.materialLabel;
  const updatedAt = formatDraftUpdatedAt(draft?.updatedAt ?? orderSnapshot?.updatedAt ?? '');
  const footerBottom = Math.max(insets.bottom + scaleSize(20), scaleSize(40));

  if (!product) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        <StatusBar style="light" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <StatusBar style="light" />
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
          <BackIcon size={scaleSize(24)} color="#FFFFFF" />
        </Pressable>
        <Text
          style={{
            marginLeft: scaleSize(8),
            color: '#FFFFFF',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(24),
            fontWeight: '500',
            includeFontPadding: false,
          }}>
          我的设计
        </Text>
      </View>

      <View style={{ flex: 1, alignItems: 'center', backgroundColor: '#000000' }}>
        <View
          style={{
            width: screenWidth,
            flex: 1,
            backgroundColor: '#000000',
          }}>
          <PhoneCaseDesignPreview
            modelUrl={product.caseModelGlbUri}
            baseTextureUri={product.caseBackImageUri}
            caseMaterialTextureUri={product.caseMaterialImageUri}
            backgroundTextureUri={backgroundTextureUri}
            backgroundLayerOpacity={orderSnapshot?.product.backgroundLayerOpacity ?? draft?.summary.backgroundLayerOpacity ?? 1}
            foregroundTextureUri={foregroundTextureUri}
            fallbackImageUri={previewUri}
            allowZRotation
            autoRotateOnReady
            deferModelMount
            backgroundColor="#000000"
            presentationMode="blackGrid"
            renderQuality="high"
            modelCacheStrategy="cache-first"
            expectModel
            hideModelFallbackMessage
            style={{
              width: '100%',
              height: '100%',
              backgroundColor: '#000000',
            }}
            imageStyle={{ width: '100%', height: '100%' }}
          />
        </View>

        <View
          style={{
            alignSelf: 'stretch',
            marginTop: scaleSize(14),
            marginBottom: footerBottom,
            minHeight: scaleSize(62),
            paddingHorizontal: scaleSize(18),
            paddingVertical: scaleSize(8),
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
              <PreviewBrandMark
                brandName={product.brandName}
                brandLogoUri={draft?.product.brandLogoUri ?? resolvedBrandLogoUri}
                size={scaleSize(16)}
                color="#FFFFFF"
              />
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  marginLeft: product.brandName ? scaleSize(8) : 0,
                  color: '#FFFFFF',
                  fontSize: scaleSize(12),
                  fontWeight: '500',
                }}>
                {formatModelLabel(product.modelName)}
              </Text>
            </View>
            <View style={{ marginLeft: scaleSize(12), flexShrink: 0 }}>
              <RotateIndicatorIcon size={scaleSize(20)} color="#FFFFFF" />
            </View>
          </View>

          <View
            style={{
              marginTop: scaleSize(14),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: 0,
            }}>
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, maxWidth: '60%', color: '#FFFFFF', fontSize: scaleSize(12) }}>
              {[product.effectLabel, materialLabel].filter(Boolean).join('  ') || '未完成设计配置'}
            </Text>
            {updatedAt ? (
              <Text
                numberOfLines={1}
                style={{ marginLeft: scaleSize(16), flexShrink: 0, color: '#FFFFFF', fontSize: scaleSize(12) }}>
                {updatedAt}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

    </View>
  );
}
