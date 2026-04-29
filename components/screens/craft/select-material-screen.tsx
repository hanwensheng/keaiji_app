import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import type { SelectionOption } from '@/components/select/selection-option-page';
import { SelectionOptionPage } from '@/components/select/selection-option-page';
import { DEFAULT_SELECTION_PREVIEW, MATERIAL_OPTIONS, MATERIAL_VARIANTS } from '@/components/select/select-options';
import { listCatalogMaterials, type CatalogMaterial } from '@/features/catalog';
import {
  resolveDiyDraftSession,
  updateDraftProductSelection,
} from '@/features/diy-editor/repository';
import { useDesignScale } from '@/hooks/use-design-scale';

/**
 * 读取单个路由参数，兼容字符串数组。
 */
function getSingleParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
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
  const [selectedKey, setSelectedKey] = useState(MATERIAL_OPTIONS[0].key);
  const [selectedVariantKey, setSelectedVariantKey] = useState(MATERIAL_VARIANTS[0].key);
  const [draftId, setDraftId] = useState<string | null>(getSingleParam(params.draftId) ?? null);
  const [isHydratingDraft, setIsHydratingDraft] = useState(true);
  const [isLoadingMaterials, setIsLoadingMaterials] = useState(true);

  const normalizedMaterialOptions = useMemo<CatalogMaterial[]>(
    () =>
      materialOptions.length > 0
        ? materialOptions
        : MATERIAL_OPTIONS.map((item) => ({
            key: item.key,
            label: item.title,
            intro: item.subtitle,
            previewImageUris: [],
          })),
    [materialOptions]
  );
  const selectionOptions = useMemo<SelectionOption[]>(
    () =>
      normalizedMaterialOptions.map((item) => {
        const previewImages =
          item.previewImageUris.length > 0
            ? item.previewImageUris.map((uri) => ({ uri }))
            : [DEFAULT_SELECTION_PREVIEW];
        const image = item.imageUri ? { uri: item.imageUri } : previewImages[0] ?? DEFAULT_SELECTION_PREVIEW;

        return {
          key: item.key,
          title: item.label,
          subtitle: item.intro || '请选择手机壳材质，完成后可在工艺页继续切换。',
          image,
          previewImages,
        };
      }),
    [normalizedMaterialOptions]
  );
  const selectedOption = useMemo(
    () => selectionOptions.find((item) => item.key === selectedKey) ?? selectionOptions[0],
    [selectionOptions, selectedKey]
  );
  const selectedMaterial = useMemo(
    () => normalizedMaterialOptions.find((item) => item.key === selectedKey) ?? normalizedMaterialOptions[0],
    [normalizedMaterialOptions, selectedKey]
  );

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
        draftId: draftId ?? getSingleParam(params.draftId) ?? undefined,
        modelName: getSingleParam(params.model)?.trim() || undefined,
        brandName: getSingleParam(params.brand)?.trim() || undefined,
        createIfMissing: false,
      });

      if (!isMounted) {
        return;
      }

      if (!nextDraft) {
        router.replace('/select-device-model');
        return;
      }

      setDraftId(nextDraft.draftId);
      setSelectedKey(nextDraft.product.materialKey ?? MATERIAL_OPTIONS[0].key);
      setSelectedVariantKey(nextDraft.product.materialVariantKey ?? MATERIAL_VARIANTS[0].key);
      setIsHydratingDraft(false);
    }

    void hydrateDraft();

    return () => {
      isMounted = false;
    };
  }, [draftId, params.brand, params.draftId, params.model, router]);

  useEffect(() => {
    if (!selectedOption && selectionOptions[0]) {
      setSelectedKey(selectionOptions[0].key);
    }
  }, [selectedOption, selectionOptions]);

  /**
   * 回到手机工艺页。
   */
  const goBackToCraft = () => {
    router.replace('/home');
  };

  /**
   * 确认材质选择并持久化到本地草稿。
   */
  const handleConfirm = async () => {
    if (draftId) {
      const selectedVariant = MATERIAL_VARIANTS.find((item) => item.key === selectedVariantKey);

      await updateDraftProductSelection(draftId, {
        materialKey: selectedMaterial?.key ?? selectedOption?.key,
        materialLabel: selectedMaterial?.label ?? selectedOption?.title,
        materialVariantKey: selectedVariantKey,
        materialVariantLabel: selectedVariant?.title,
      });
    }

    goBackToCraft();
  };

  if (isHydratingDraft || isLoadingMaterials) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F7F7F7', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: scaleSize(14) }}>正在加载材质配置...</Text>
      </View>
    );
  }

  return (
    <SelectionOptionPage
        title="选择手机壳材质"
        options={selectionOptions}
        selectedKey={selectedOption?.key ?? selectionOptions[0].key}
        onSelect={setSelectedKey}
        secondaryOptions={MATERIAL_VARIANTS}
        selectedSecondaryKey={selectedVariantKey}
        onSelectSecondary={setSelectedVariantKey}
        onBack={goBackToCraft}
        onConfirm={() => {
          void handleConfirm();
        }}
      />
  );
}
