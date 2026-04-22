import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { SelectionOptionPage } from '@/components/select/selection-option-page';
import {
  EFFECT_OPTIONS,
  resolveCraftModeByEffectKey,
} from '@/components/select/select-options';
import {
  resolveDiyDraftSession,
  updateDraftCraftMode,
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
 * 选择效果页面主体。
 */
export function SelectEffectScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const [selectedKey, setSelectedKey] = useState(EFFECT_OPTIONS[0].key);
  const [draftId, setDraftId] = useState<string | null>(getSingleParam(params.draftId) ?? null);
  const [isHydrating, setIsHydrating] = useState(true);

  const selectedOption = useMemo(
    () => EFFECT_OPTIONS.find((item) => item.key === selectedKey) ?? EFFECT_OPTIONS[0],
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
      setSelectedKey(nextDraft.product.effectKey ?? EFFECT_OPTIONS[0].key);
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
    router.replace('/home');
  };

  /**
   * 确认效果选择并写回同一份本地草稿。
   */
  const handleConfirm = async () => {
    if (draftId) {
      const nextCraftMode = resolveCraftModeByEffectKey(selectedOption.key);

      await updateDraftCraftMode(draftId, nextCraftMode);
      await updateDraftProductSelection(draftId, {
        craftMode: nextCraftMode,
        effectKey: selectedOption.key,
        effectLabel: selectedOption.title,
      });
    }

    goBackToCraft();
  };

  if (isHydrating) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F7F7F7', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: scaleSize(14) }}>正在加载效果配置...</Text>
      </View>
    );
  }

  return (
    <SelectionOptionPage
      title="选择效果"
      options={EFFECT_OPTIONS}
      selectedKey={selectedOption.key}
      onSelect={setSelectedKey}
      onBack={goBackToCraft}
      onConfirm={() => {
        void handleConfirm();
      }}
    />
  );
}
