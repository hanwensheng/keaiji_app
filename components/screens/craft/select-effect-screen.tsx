import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import type { SelectionOption } from '@/components/select/selection-option-page';
import { SelectionOptionPage } from '@/components/select/selection-option-page';
import {
  DEFAULT_SELECTION_PREVIEW,
  EFFECT_OPTIONS,
  resolveCraftModeByEffect,
  resolveCraftModeByEffectKey,
} from '@/components/select/select-options';
import { listCatalogEffects, type CatalogEffect } from '@/features/catalog';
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
  const [effectOptions, setEffectOptions] = useState<CatalogEffect[]>([]);
  const [selectedKey, setSelectedKey] = useState(EFFECT_OPTIONS[0].key);
  const [draftId, setDraftId] = useState<string | null>(getSingleParam(params.draftId) ?? null);
  const [isHydratingDraft, setIsHydratingDraft] = useState(true);
  const [isLoadingEffects, setIsLoadingEffects] = useState(true);

  const normalizedEffectOptions = useMemo<CatalogEffect[]>(() => {
    return effectOptions.length > 0
      ? effectOptions
      : EFFECT_OPTIONS.map((item) => ({
          key: item.key,
          label: item.title,
          intro: item.subtitle,
          craftMode: resolveCraftModeByEffectKey(item.key),
          previewImageUris: [],
        }));
  }, [effectOptions]);

  const selectionOptions = useMemo<SelectionOption[]>(
    () =>
      normalizedEffectOptions.map((item) => {
        const previewImages =
          item.previewImageUris.length > 0
            ? item.previewImageUris.map((uri) => ({ uri }))
            : [DEFAULT_SELECTION_PREVIEW];
        const image = item.imageUri ? { uri: item.imageUri } : previewImages[0] ?? DEFAULT_SELECTION_PREVIEW;

        return {
          key: item.key,
          title: item.label,
          subtitle: item.intro || '请选择手机壳效果，完成后可在工艺页继续切换。',
          image,
          previewImages,
        };
      }),
    [normalizedEffectOptions]
  );

  const selectedOption = useMemo(
    () => selectionOptions.find((item) => item.key === selectedKey) ?? selectionOptions[0],
    [selectionOptions, selectedKey]
  );
  const selectedEffect = useMemo(
    () => normalizedEffectOptions.find((item) => item.key === selectedKey) ?? normalizedEffectOptions[0],
    [normalizedEffectOptions, selectedKey]
  );

  useEffect(() => {
    let isMounted = true;

    async function loadEffects() {
      setIsLoadingEffects(true);

      try {
        const nextEffects = await listCatalogEffects();

        if (!isMounted) {
          return;
        }

        setEffectOptions(nextEffects);
      } finally {
        if (isMounted) {
          setIsLoadingEffects(false);
        }
      }
    }

    void loadEffects();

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
      setSelectedKey(nextDraft.product.effectKey ?? EFFECT_OPTIONS[0].key);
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
   * 确认效果选择并写回同一份本地草稿。
   */
  const handleConfirm = async () => {
    if (draftId) {
      const nextCraftMode = resolveCraftModeByEffect({
        effectKey: selectedEffect?.key ?? selectedOption?.key,
        effectLabel: selectedEffect?.label ?? selectedOption?.title,
      });

      await updateDraftCraftMode(draftId, nextCraftMode);
      await updateDraftProductSelection(draftId, {
        craftMode: nextCraftMode,
        effectKey: selectedEffect?.key ?? selectedOption?.key,
        effectLabel: selectedEffect?.label ?? selectedOption?.title,
      });
    }

    goBackToCraft();
  };

  if (isHydratingDraft || isLoadingEffects) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F7F7F7', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: scaleSize(14) }}>正在加载效果配置...</Text>
      </View>
    );
  }

  return (
    <SelectionOptionPage
      title="选择效果"
      options={selectionOptions}
      selectedKey={selectedOption?.key ?? selectionOptions[0].key}
      onSelect={setSelectedKey}
      onBack={goBackToCraft}
      onConfirm={() => {
        void handleConfirm();
      }}
    />
  );
}
