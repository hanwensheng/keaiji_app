import { useEffect, useMemo, useState } from "react";
import type { Href } from "expo-router";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { PreviewBrandMark } from "@/components/phone-case";
import { EffectMediaStage } from "@/components/screens/craft/effect-media-stage";
import { RotateIndicatorIcon } from "@/components/ui/app-illustrations";
import {
  buildCatalogEffectMediaItems,
  listCatalogBrands,
  listCatalogEffects,
  type CatalogBrand,
  type CatalogEffect,
} from "@/features/catalog";
import { resolveDiyDraftSession } from "@/features/diy/draft";
import { useDesignScale } from "@/hooks/use-design-scale";
import { pickFirstParam } from "@/utils/route-params";

export function BackButton({
  size,
  color = "#222222",
}: {
  size: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15.5 4L8 12L15.5 20"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function getInitialMediaIndex(value?: string) {
  const nextIndex = Number(value);

  return Number.isFinite(nextIndex) && nextIndex >= 0
    ? Math.floor(nextIndex)
    : 0;
}

function normalizeBrandName(value: string | undefined) {
  const normalized = value?.trim().toLowerCase().replace(/\s+/g, "");

  if (!normalized) {
    return undefined;
  }

  if (normalized.includes("华为") || normalized.includes("huawei")) {
    return "huawei";
  }

  if (
    normalized.includes("苹果") ||
    normalized.includes("apple") ||
    normalized.includes("iphone")
  ) {
    return "apple";
  }

  if (
    normalized.includes("小米") ||
    normalized.includes("xiaomi") ||
    normalized.includes("redmi")
  ) {
    return "xiaomi";
  }

  if (normalized.includes("荣耀") || normalized.includes("honor")) {
    return "honor";
  }

  if (normalized.includes("三星") || normalized.includes("samsung")) {
    return "samsung";
  }

  return normalized;
}

function resolveBrandLogoFromCatalog(
  params: { brandId?: string; brandName?: string },
  catalogBrands: CatalogBrand[],
) {
  const normalizedBrandName = normalizeBrandName(params.brandName);

  if (params.brandId) {
    const matchedById = catalogBrands.find(
      (brand) => brand.id === params.brandId,
    );

    if (matchedById?.logoUri) {
      return matchedById.logoUri;
    }
  }

  if (!normalizedBrandName) {
    return undefined;
  }

  return catalogBrands.find(
    (brand) => normalizeBrandName(brand.label) === normalizedBrandName,
  )?.logoUri;
}

/**
 * 效果模型查看页。
 */
export function EffectModelPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height, scale, scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    selectedKey?: string | string[];
    mediaIndex?: string | string[];
  }>();
  const [draftId, setDraftId] = useState<string | null>(
    pickFirstParam(params.draftId) ?? null,
  );
  const [effectOptions, setEffectOptions] = useState<CatalogEffect[]>([]);
  const [selectedKey, setSelectedKey] = useState(
    pickFirstParam(params.selectedKey) ?? "",
  );
  const [mediaIndex, setMediaIndex] = useState(
    getInitialMediaIndex(pickFirstParam(params.mediaIndex)),
  );
  const [brandName, setBrandName] = useState<string | undefined>();
  const [brandLogoUri, setBrandLogoUri] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);

  const selectedEffect = useMemo(
    () =>
      effectOptions.find((item) => item.key === selectedKey) ??
      effectOptions[0],
    [effectOptions, selectedKey],
  );
  const mediaItems = useMemo(
    () => buildCatalogEffectMediaItems(selectedEffect, "mixed"),
    [selectedEffect],
  );
  const headerHeight = insets.top + scaleSize(44);
  const footerBottom = Math.max(insets.bottom + scaleSize(20), scaleSize(40));
  const labelGap = scaleSize(12);
  const labelHeight = scaleSize(18);
  const availableHeight = Math.max(0, height - headerHeight - footerBottom);
  const previewStageHeight = Math.max(
    scaleSize(320),
    availableHeight - labelGap - labelHeight,
  );
  const previewStageHeightInDesignUnits = previewStageHeight / scale;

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
        router.replace("/select-effect");
        return;
      }

      const nextBrandName = nextDraft.product.brandName;
      const nextBrandId = nextDraft.product.brandId;
      const catalogBrandsPromise = listCatalogBrands().catch(
        () => [] as CatalogBrand[],
      );
      const [nextEffects, catalogBrands] = await Promise.all([
        listCatalogEffects(),
        catalogBrandsPromise,
      ]);

      if (!active) {
        return;
      }

      setDraftId(nextDraft.draftId);
      setBrandName(nextBrandName);
      setBrandLogoUri(
        resolveBrandLogoFromCatalog(
          { brandId: nextBrandId, brandName: nextBrandName },
          catalogBrands,
        ) ?? nextDraft.product.brandLogoUri,
      );
      setEffectOptions(nextEffects);
      setSelectedKey(
        (current) =>
          current || nextDraft.product.effectKey || nextEffects[0]?.key || "",
      );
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
      pathname: "/select-effect",
      params: {
        ...(draftId ? { draftId } : null),
      },
    } as Href);
  };

  if (loading || !selectedEffect || mediaItems.length === 0) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#000000",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator size="small" color="#FFFFFF" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }}>
      <View
        style={{
          paddingTop: insets.top,
          height: headerHeight,
        }}
      >
        <View
          style={{
            height: scaleSize(44),
            position: "relative",
            width: "100%",
          }}
        >
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={handleBack}
            style={{
              position: "absolute",
              left: scaleSize(12),
              top: scaleSize(10),
              width: scaleSize(24),
              height: scaleSize(24),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <BackButton size={scaleSize(24)} color="#FFFFFF" />
          </Pressable>
          <Text
            numberOfLines={1}
            style={{
              position: "absolute",
              left: scaleSize(38),
              top: scaleSize(11),
              right: scaleSize(12),
              color: "#FFFFFF",
              fontSize: scaleSize(16),
              fontWeight: "500",
            }}
          >
            查看
          </Text>
        </View>
      </View>

      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "flex-end",
          paddingBottom: footerBottom,
        }}
      >
        <EffectMediaStage
          items={mediaItems}
          mediaIndex={mediaIndex}
          onChangeIndex={setMediaIndex}
          showCounter={false}
          stageHeight={previewStageHeight}
          renderMode="mixed"
          preferStageViewer
          layout={{
            centerWidth: 300,
            centerHeight: previewStageHeightInDesignUnits,
            sideWidth: 250,
            sideHeight: previewStageHeightInDesignUnits * 0.86,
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
            marginTop: labelGap,
            height: labelHeight,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <PreviewBrandMark
            brandName={brandName}
            brandLogoUri={brandLogoUri}
            size={scaleSize(16)}
          />
          <Text
            numberOfLines={1}
            style={{
              maxWidth: scaleSize(180),
              marginLeft: scaleSize(5),
              color: "#FFFFFF",
              fontSize: scaleSize(12),
              fontWeight: "400",
            }}
          >
            {selectedEffect.label || "当前预览"}
          </Text>
          <View style={{ marginLeft: scaleSize(6) }}>
            <RotateIndicatorIcon size={scaleSize(16)} color="#FFFFFF" />
          </View>
        </View>
      </View>
    </View>
  );
}
