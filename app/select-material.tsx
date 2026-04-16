import { useMemo, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { SelectionOptionPage } from '@/components/select/selection-option-page';
import { MATERIAL_OPTIONS, MATERIAL_VARIANTS } from '@/components/select/select-options';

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
  const params = useLocalSearchParams<{
    model?: string | string[];
    selectedEffect?: string | string[];
    selectedMaterial?: string | string[];
    selectedVariant?: string | string[];
    selectedImage?: string | string[];
  }>();

  const existingSelectedMaterial = getSingleParam(params.selectedMaterial) ?? '';
  const existingSelectedVariant = getSingleParam(params.selectedVariant) ?? '';

  const initialSelectedKey = useMemo(() => {
    const selectedMaterial = getSingleParam(params.selectedMaterial);
    return MATERIAL_OPTIONS.find((item) => item.key === selectedMaterial)?.key ?? MATERIAL_OPTIONS[0].key;
  }, [params.selectedMaterial]);
  const initialVariantKey = useMemo(() => {
    const selectedVariant = getSingleParam(params.selectedVariant);
    return (
      MATERIAL_VARIANTS.find((item) => item.key === selectedVariant)?.key ?? MATERIAL_VARIANTS[0].key
    );
  }, [params.selectedVariant]);

  const [selectedKey, setSelectedKey] = useState(initialSelectedKey);
  const [selectedVariantKey, setSelectedVariantKey] = useState(initialVariantKey);

  const selectedOption = useMemo(
    () => MATERIAL_OPTIONS.find((item) => item.key === selectedKey) ?? MATERIAL_OPTIONS[0],
    [selectedKey]
  );
  const currentModel = getSingleParam(params.model)?.trim() || 'iPhone 17 Pro Max';

  /**
   * 回到手机工艺页并同步当前材质选择。
   */
  const goBackToCraft = (nextMaterialKey: string, nextVariantKey: string) => {
    router.replace({
      pathname: '/(tabs)/select-craft',
      params: {
        model: currentModel,
        selectedEffect: getSingleParam(params.selectedEffect) ?? '',
        selectedMaterial: nextMaterialKey,
        selectedVariant: nextVariantKey,
        selectedImage: getSingleParam(params.selectedImage) ?? '',
      },
    });
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SelectionOptionPage
        title="选择材质"
        options={MATERIAL_OPTIONS}
        selectedKey={selectedOption.key}
        onSelect={setSelectedKey}
        secondaryOptions={MATERIAL_VARIANTS}
        selectedSecondaryKey={selectedVariantKey}
        onSelectSecondary={setSelectedVariantKey}
        onBack={() => goBackToCraft(existingSelectedMaterial, existingSelectedVariant)}
        onConfirm={() => goBackToCraft(selectedOption.key, selectedVariantKey)}
      />
    </>
  );
}
