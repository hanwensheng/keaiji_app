import { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { SelectionOptionPage } from '@/components/select/selection-option-page';
import { EFFECT_OPTIONS } from '@/components/select/select-options';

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
 * 选择效果页面主体。
 */
export function SelectEffectScreenContent() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    model?: string | string[];
    selectedEffect?: string | string[];
    selectedMaterial?: string | string[];
    selectedVariant?: string | string[];
    selectedImage?: string | string[];
  }>();

  const existingSelectedEffect = getSingleParam(params.selectedEffect) ?? '';

  const initialSelectedKey = useMemo(() => {
    const selectedEffect = getSingleParam(params.selectedEffect);
    return EFFECT_OPTIONS.find((item) => item.key === selectedEffect)?.key ?? EFFECT_OPTIONS[0].key;
  }, [params.selectedEffect]);
  const [selectedKey, setSelectedKey] = useState(initialSelectedKey);

  const selectedOption = useMemo(
    () => EFFECT_OPTIONS.find((item) => item.key === selectedKey) ?? EFFECT_OPTIONS[0],
    [selectedKey]
  );
  const currentModel = getSingleParam(params.model)?.trim() || 'iPhone 17 Pro Max';

  /**
   * 回到手机工艺页并带回当前页面已有的选择参数。
   */
  const goBackToCraft = (nextEffectKey: string) => {
    router.replace({
      pathname: '/(tabs)/select-craft',
      params: {
        model: currentModel,
        selectedEffect: nextEffectKey,
        selectedMaterial: getSingleParam(params.selectedMaterial) ?? '',
        selectedVariant: getSingleParam(params.selectedVariant) ?? '',
        selectedImage: getSingleParam(params.selectedImage) ?? '',
      },
    });
  };

  return (
    <SelectionOptionPage
      title="选择效果"
      options={EFFECT_OPTIONS}
      selectedKey={selectedOption.key}
      onSelect={setSelectedKey}
      onBack={() => goBackToCraft(existingSelectedEffect)}
      onConfirm={() => goBackToCraft(selectedOption.key)}
    />
  );
}
