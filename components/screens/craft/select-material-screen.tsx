import { useEffect, useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Text, View } from "react-native";

import type {
  SelectionConfirmPayload,
  SelectionOption,
} from "@/components/select/selection-option-page";
import { SelectionOptionPage } from "@/components/select/selection-option-page";
import {
  prefetchModelUris,
  resolveCachedDeviceAssetUri,
} from "@/features/app-cache/model-cache";
import {
  getCatalogMaterialById,
  listCatalogMaterials,
  type CatalogMaterial,
} from "@/features/catalog";
import {
  resolveDiyDraftSession,
  updateDraftProductSelection,
} from "@/features/diy-editor/repository";
import { useDesignScale } from "@/hooks/use-design-scale";
import { toSafeRemoteNumber } from "@/utils/remote-data";
import { pickFirstParam } from "@/utils/route-params";

/**
 * 解析材质总价：磁环规格（ringPrice > 0）时为壳价 + 磁环价，否则仅壳价。
 */
function resolveMaterialTotalPrice(material?: CatalogMaterial) {
  const casePrice = toSafeRemoteNumber(material?.casePrice);
  const ringPrice = toSafeRemoteNumber(material?.ringPrice);

  if (ringPrice > 0) {
    return Number((casePrice + ringPrice).toFixed(2));
  }

  return casePrice;
}

/**
 * 根据材质记录的磁环价格推导磁环规格 key，与下单/工厂合成侧的判定口径保持一致。
 */
function resolveMaterialVariantKey(material?: CatalogMaterial | null) {
  return toSafeRemoteNumber(material?.ringPrice) > 0 ? "mag-safe" : "bare-shell";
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

/**
 * 选择材质页面。
 */
export function SelectMaterialScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const [materialOptions, setMaterialOptions] = useState<CatalogMaterial[]>([]);
  const [selectedKey, setSelectedKey] = useState("");
  const [selectedCaseMaterialImageUri, setSelectedCaseMaterialImageUri] =
    useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(
    pickFirstParam(params.draftId) ?? null,
  );
  const [isHydratingDraft, setIsHydratingDraft] = useState(true);
  const [isLoadingMaterials, setIsLoadingMaterials] = useState(true);
  const [cachedMaterialUriMap, setCachedMaterialUriMap] = useState<
    Record<string, string>
  >({});

  const selectionOptions = useMemo<SelectionOption[]>(
    () =>
      materialOptions.reduce<SelectionOption[]>((options, item) => {
        const materialImageUris = resolveMaterialImageUris(item);
        const previewImages = materialImageUris.map((uri) => ({
          uri: cachedMaterialUriMap[uri] ?? uri,
        }));
        const image = previewImages[0];

        if (!image) {
          return options;
        }

        options.push({
          key: item.key,
          title: item.label,
          subtitle: item.intro || "",
          image,
          previewImages,
        });

        return options;
      }, []),
    [cachedMaterialUriMap, materialOptions],
  );
  const selectedOption = useMemo(
    () =>
      selectionOptions.find((item) => item.key === selectedKey) ??
      selectionOptions[0],
    [selectionOptions, selectedKey],
  );
  const selectedMaterial = useMemo(
    () =>
      materialOptions.find((item) => item.key === selectedKey) ??
      materialOptions[0],
    [materialOptions, selectedKey],
  );
  const initialPreviewIndex = useMemo(() => {
    if (!selectedCaseMaterialImageUri) {
      return 0;
    }

    const materialImageUris = resolveMaterialImageUris(selectedMaterial);
    const matchedIndex = materialImageUris.findIndex(
      (uri) => uri === selectedCaseMaterialImageUri,
    );

    return matchedIndex >= 0 ? matchedIndex : 0;
  }, [selectedCaseMaterialImageUri, selectedMaterial]);

  useEffect(() => {
    let isMounted = true;

    async function loadMaterials() {
      setIsLoadingMaterials(true);

      try {
        const nextMaterials = await listCatalogMaterials();

        if (!isMounted) {
          return;
        }

        setMaterialOptions(nextMaterials);
        const materialUris = Array.from(
          new Set(
            nextMaterials.flatMap((item) => resolveMaterialImageUris(item)),
          ),
        );
        void prefetchModelUris(materialUris, "normal", "image");
        void Promise.all(
          materialUris.map(
            async (uri) =>
              [
                uri,
                await resolveCachedDeviceAssetUri(uri, {
                  strategy: "fast",
                  priority: "normal",
                }).catch(() => uri),
              ] as const,
          ),
        ).then((pairs) => {
          if (!isMounted) {
            return;
          }

          setCachedMaterialUriMap(Object.fromEntries(pairs));
        });
      } finally {
        if (isMounted) {
          setIsLoadingMaterials(false);
        }
      }
    }

    void loadMaterials();

    return () => {
      isMounted = false;
    };
  }, []);

  /**
   * 进入页面时优先读取当前会话草稿，避免依赖 URL 业务参数。
   */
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
          pathname: "/home",
          params: {
            tab: "my-designs",
          },
        });
        return;
      }

      if (
        !nextDraft.product.effectKey &&
        !nextDraft.product.effectLabel &&
        !nextDraft.summary.hasEffectSelection
      ) {
        router.replace("/home");
        return;
      }

      setDraftId(nextDraft.draftId);
      setSelectedKey(nextDraft.product.materialKey ?? "");
      setSelectedCaseMaterialImageUri(
        nextDraft.product.caseMaterialImageUri ?? null,
      );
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

  /**
   * 回到手机工艺页。
   */
  const goBackToCraft = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace("/home");
  };

  /**
   * 确认材质选择并持久化到本地草稿。
   */
  const handleConfirm = async (payload?: SelectionConfirmPayload) => {
    if (draftId) {
      const materialDetail = selectedMaterial?.id
        ? await getCatalogMaterialById(selectedMaterial.id, selectedMaterial)
        : selectedMaterial;
      const materialSource = materialDetail ?? selectedMaterial;
      const materialVariantKey = resolveMaterialVariantKey(materialSource);
      const materialImageUris = resolveMaterialImageUris(materialSource);
      const selectedPreviewIndex = Math.max(0, payload?.previewIndex ?? 0);
      const selectedCaseMaterialImageUri =
        materialImageUris[selectedPreviewIndex] ?? materialImageUris[0];
      await updateDraftProductSelection(draftId, {
        materialKey: materialSource?.key ?? selectedOption?.key,
        materialId: materialSource?.id,
        materialLabel: materialSource?.label ?? selectedOption?.title,
        caseMaterialImageUri: selectedCaseMaterialImageUri,
        materialCasePrice: materialSource?.casePrice,
        materialRingPrice: materialSource?.ringPrice,
        materialPrice: resolveMaterialTotalPrice(materialSource),
        materialVariantKey,
        materialVariantLabel:
          materialSource?.label ??
          (materialVariantKey === "mag-safe" ? "磁环" : "裸壳"),
      });
    }

    goBackToCraft();
  };

  if (isHydratingDraft || isLoadingMaterials) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#F7F7F7",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: "#222222", fontSize: scaleSize(14) }}>
          正在加载材质配置...
        </Text>
      </View>
    );
  }

  if (selectionOptions.length === 0) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#F7F7F7",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: "#666666", fontSize: scaleSize(14) }}>
          暂无材质数据
        </Text>
      </View>
    );
  }

  return (
    <SelectionOptionPage
      title="选择规格"
      options={selectionOptions}
      selectedKey={selectedOption?.key ?? selectionOptions[0].key}
      onSelect={setSelectedKey}
      initialPreviewIndex={initialPreviewIndex}
      onBack={goBackToCraft}
      onConfirm={(payload) => {
        void handleConfirm(payload);
      }}
    />
  );
}
