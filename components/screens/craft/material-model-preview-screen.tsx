import { useEffect, useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { PhoneCaseDesignPreview } from "@/components/phone-case";
import { RotateIndicatorIcon } from "@/components/ui/app-illustrations";
import { listCatalogMaterials, type CatalogMaterial } from "@/features/catalog";
import { resolveDiyDraftSession } from "@/features/diy/draft";
import { useDesignScale } from "@/hooks/use-design-scale";
import { pickFirstParam } from "@/utils/route-params";

function getInitialPreviewIndex(value?: string) {
  const nextIndex = Number(value);

  return Number.isFinite(nextIndex) && nextIndex >= 0
    ? Math.floor(nextIndex)
    : 0;
}

function resolveMaterialImageUris(material?: CatalogMaterial | null) {
  if (!material) {
    return [] as string[];
  }

  return Array.from(
    new Set(
      [material.imageUri, ...material.previewImageUris]
        .map((uri) => uri?.trim())
        .filter((uri): uri is string => Boolean(uri)),
    ),
  );
}

function BackButton({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15.5 4L8 12L15.5 20"
        stroke="#FFFFFF"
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
  direction: "left" | "right";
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
        backgroundColor: "rgba(255,255,255,0.14)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        style={{ transform: [{ scaleX: direction === "left" ? 1 : -1 }] }}
      >
        <Path
          d="M20.5 11L14 18L20.5 25"
          stroke="#FFFFFF"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

/**
 * 材质模型预览页。
 * 布局保持和效果模型预览一致，模型来源为手机壳材质的 caseLink3d。
 */
export function MaterialModelPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    selectedKey?: string | string[];
    previewIndex?: string | string[];
  }>();
  const [draftId, setDraftId] = useState<string | null>(
    pickFirstParam(params.draftId) ?? null,
  );
  const [materialOptions, setMaterialOptions] = useState<CatalogMaterial[]>([]);
  const [selectedKey, setSelectedKey] = useState(
    pickFirstParam(params.selectedKey) ?? "",
  );
  const [previewIndex, setPreviewIndex] = useState(
    getInitialPreviewIndex(pickFirstParam(params.previewIndex)),
  );
  const [loading, setLoading] = useState(true);

  const selectedIndex = useMemo(
    () =>
      Math.max(
        0,
        materialOptions.findIndex((item) => item.key === selectedKey),
      ),
    [materialOptions, selectedKey],
  );
  const selectedMaterial = materialOptions[selectedIndex] ?? materialOptions[0];
  const previewImageUris = useMemo(
    () => resolveMaterialImageUris(selectedMaterial),
    [selectedMaterial],
  );
  const safePreviewIndex = useMemo(
    () =>
      Math.min(
        Math.max(previewIndex, 0),
        Math.max(previewImageUris.length - 1, 0),
      ),
    [previewImageUris.length, previewIndex],
  );
  const fallbackImageUri =
    previewImageUris[safePreviewIndex] ??
    previewImageUris[0] ??
    selectedMaterial?.imageUri ??
    selectedMaterial?.previewImageUris[0];
  const arrowButtonSize = scaleSize(28);
  const availableWidth = Math.max(windowWidth - scaleSize(20), scaleSize(220));
  const availableHeight = Math.max(
    windowHeight -
      insets.top -
      Math.max(insets.bottom, scaleSize(20)) -
      scaleSize(112),
    scaleSize(320),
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
        router.replace("/select-material");
        return;
      }

      const nextMaterials = await listCatalogMaterials();

      if (!active) {
        return;
      }

      setDraftId(nextDraft.draftId);
      setMaterialOptions(nextMaterials);
      setSelectedKey(
        (current) =>
          current ||
          nextDraft.product.materialKey ||
          nextMaterials[0]?.key ||
          "",
      );
      setLoading(false);
    }

    void hydrate();

    return () => {
      active = false;
    };
  }, [draftId, params.draftId, router]);

  useEffect(() => {
    if (previewIndex !== safePreviewIndex) {
      setPreviewIndex(safePreviewIndex);
    }
  }, [previewIndex, safePreviewIndex]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace("/select-material");
  };

  const handleSelectStep = (direction: -1 | 1) => {
    if (previewImageUris.length <= 1) {
      return;
    }

    const nextIndex =
      (safePreviewIndex + direction + previewImageUris.length) %
      previewImageUris.length;
    setPreviewIndex(nextIndex);
  };

  if (loading || !selectedMaterial) {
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
        <Text
          style={{
            marginTop: scaleSize(10),
            color: "#FFFFFF",
            fontSize: scaleSize(14),
          }}
        >
          正在加载材质预览...
        </Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }}>
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(12),
          paddingBottom: 0,
        }}
      >
        <View
          style={{
            height: scaleSize(44),
            position: "relative",
            width: "100%",
          }}
        >
          <View
            style={{
              position: "absolute",
              left: 0,
              top: scaleSize(10),
            }}
          >
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={handleBack}
              style={{
                width: scaleSize(24),
                height: scaleSize(24),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <BackButton size={scaleSize(24)} />
            </Pressable>
          </View>

          <Text
            numberOfLines={1}
            style={{
              position: "absolute",
              left: scaleSize(26),
              top: scaleSize(11),
              right: 0,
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
          paddingHorizontal: scaleSize(10),
          paddingTop: scaleSize(10),
          paddingBottom: scaleSize(12),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: stageWidth,
            height: stageHeight,
            maxWidth: "100%",
            maxHeight: "100%",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: stageWidth,
              height: stageHeight,
              backgroundColor: "#000000",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            <PhoneCaseDesignPreview
              modelUrl={selectedMaterial.caseModelGlbUri}
              renderModelAsAuthored
              fallbackImageUri={fallbackImageUri}
              autoRotateOnReady
              deferModelMount
              modelCacheStrategy="cache-first"
              expectModel
              allowZRotation
              backgroundColor="#000000"
              presentationMode="blackGrid"
              hideModelFallbackMessage
              style={{
                width: "100%",
                height: "100%",
                backgroundColor: "#000000",
              }}
              imageStyle={{
                width: "100%",
                height: "100%",
              }}
            />
          </View>

          {materialOptions.length > 1 ? (
            <>
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  top: "50%",
                  marginTop: -arrowButtonSize / 2,
                }}
              >
                <ArrowButton
                  direction="left"
                  size={arrowButtonSize}
                  onPress={() => handleSelectStep(-1)}
                />
              </View>

              <View
                style={{
                  position: "absolute",
                  right: 0,
                  top: "50%",
                  marginTop: -arrowButtonSize / 2,
                }}
              >
                <ArrowButton
                  direction="right"
                  size={arrowButtonSize}
                  onPress={() => handleSelectStep(1)}
                />
              </View>
            </>
          ) : null}
        </View>

        <View
          style={{
            width: stageWidth,
            marginTop: scaleSize(0),
            minHeight: scaleSize(72),
            backgroundColor: "#000000",
            paddingHorizontal: scaleSize(18),
            paddingVertical: scaleSize(16),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                color: "#FFFFFF",
                fontSize: scaleSize(12),
                textAlign: "center",
              }}
            >
              {selectedMaterial.label || "当前预览"}
            </Text>
            <View style={{ marginLeft: scaleSize(3) }}>
              <RotateIndicatorIcon size={scaleSize(20)} color="#FFFFFF" />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
