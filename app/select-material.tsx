import { useEffect, useMemo, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { SelectionOptionPage } from '@/components/select/selection-option-page';
import { MATERIAL_OPTIONS, MATERIAL_VARIANTS } from '@/components/select/select-options';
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
export default function SelectMaterialScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const [selectedKey, setSelectedKey] = useState(MATERIAL_OPTIONS[0].key);
  const [selectedVariantKey, setSelectedVariantKey] = useState(MATERIAL_VARIANTS[0].key);
  const [draftId, setDraftId] = useState<string | null>(getSingleParam(params.draftId) ?? null);
  const [isHydrating, setIsHydrating] = useState(true);

  const selectedOption = useMemo(
    () => MATERIAL_OPTIONS.find((item) => item.key === selectedKey) ?? MATERIAL_OPTIONS[0],
    [selectedKey]
  );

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
      setIsHydrating(false);
    }

    void hydrateDraft();

    return () => {
      isMounted = false;
    };
  }, [draftId, params.brand, params.draftId, params.model, router]);

  /**
   * 回到手机工艺页。
   */
  const goBackToCraft = () => {
    router.replace('/select-craft');
  };

  /**
   * 确认材质选择并持久化到本地草稿。
   */
  const handleConfirm = async () => {
    if (draftId) {
      const selectedVariant = MATERIAL_VARIANTS.find((item) => item.key === selectedVariantKey);

      await updateDraftProductSelection(draftId, {
        materialKey: selectedOption.key,
        materialLabel: selectedOption.title,
        materialVariantKey: selectedVariantKey,
        materialVariantLabel: selectedVariant?.title,
      });
    }

    goBackToCraft();
  };

  if (isHydrating) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F7F7F7', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: scaleSize(14) }}>正在加载材质配置...</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SelectionOptionPage
        title="选择手机壳材质"
        options={MATERIAL_OPTIONS}
        selectedKey={selectedOption.key}
        onSelect={setSelectedKey}
        secondaryOptions={MATERIAL_VARIANTS}
        selectedSecondaryKey={selectedVariantKey}
        onSelectSecondary={setSelectedVariantKey}
        onBack={goBackToCraft}
        onConfirm={() => {
          void handleConfirm();
        }}
      />
    </>
  );
}
