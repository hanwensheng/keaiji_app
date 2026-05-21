import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import type { SelectionOption } from '@/components/select/selection-option-page';
import { SelectionOptionPage } from '@/components/select/selection-option-page';
import { resolveCraftModeByEffect } from '@/components/select/select-options';
import { getCatalogEffectById, listCatalogEffects, type CatalogEffect } from '@/features/catalog';
import {
  resolveDiyDraftSession,
  updateDraftCraftMode,
  updateDraftProductSelection,
} from '@/features/diy-editor/repository';
import { useDesignScale } from '@/hooks/use-design-scale';
import { pickFirstParam } from '@/utils/route-params';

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
  const [selectedKey, setSelectedKey] = useState('');
  const [draftId, setDraftId] = useState<string | null>(pickFirstParam(params.draftId) ?? null);
  const [isHydratingDraft, setIsHydratingDraft] = useState(true);
  const [isLoadingEffects, setIsLoadingEffects] = useState(true);

  const selectionOptions = useMemo<SelectionOption[]>(
    () =>
      effectOptions
        .reduce<SelectionOption[]>((options, item) => {
          const primaryImage = item.imageUri ? { uri: item.imageUri } : undefined;
          const previewImages = [
            ...(primaryImage ? [primaryImage] : []),
            ...item.previewImageUris.map((uri) => ({ uri })),
          ];
          const image = primaryImage ?? previewImages[0];

          if (!image) {
            return options;
          }

          options.push({
            key: item.key,
            title: item.label,
            subtitle: item.intro || '',
            image,
            previewImages,
          });

          return options;
        }, []),
    [effectOptions]
  );

  const selectedOption = useMemo(
    () => selectionOptions.find((item) => item.key === selectedKey) ?? selectionOptions[0],
    [selectionOptions, selectedKey]
  );
  const selectedEffect = useMemo(
    () => effectOptions.find((item) => item.key === selectedKey) ?? effectOptions[0],
    [effectOptions, selectedKey]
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
          pathname: '/home',
          params: {
            tab: 'my-designs',
          },
        });
        return;
      }

      setDraftId(nextDraft.draftId);
      setSelectedKey(nextDraft.product.effectKey ?? '');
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

    router.replace('/home');
  };

  /**
   * 确认效果选择并写回同一份本地草稿。
   */
  const handleConfirm = async () => {
    if (draftId) {
      const effectDetail = selectedEffect?.id
        ? await getCatalogEffectById(selectedEffect.id, selectedEffect)
        : selectedEffect;
      const nextCraftMode = resolveCraftModeByEffect({
        effectKey: effectDetail?.key ?? selectedEffect?.key ?? selectedOption?.key,
        effectLabel: effectDetail?.label ?? selectedEffect?.label ?? selectedOption?.title,
      });

      await updateDraftCraftMode(draftId, nextCraftMode);
      await updateDraftProductSelection(draftId, {
        craftMode: nextCraftMode,
        effectKey: effectDetail?.key ?? selectedEffect?.key ?? selectedOption?.key,
        effectId: effectDetail?.id ?? selectedEffect?.id,
        effectLabel: effectDetail?.label ?? selectedEffect?.label ?? selectedOption?.title,
        effectPrice: effectDetail?.price ?? selectedEffect?.price,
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

  if (selectionOptions.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F7F7F7', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#666666', fontSize: scaleSize(14) }}>暂无效果数据</Text>
      </View>
    );
  }

  return (
    <SelectionOptionPage
      title="选择呈现效果"
      options={selectionOptions}
      selectedKey={selectedOption?.key ?? selectionOptions[0].key}
      onSelect={setSelectedKey}
      onPressPreviewImage={() => {
        router.push({
          pathname: '/effect-model-preview',
          params: {
            ...(draftId ? { draftId } : null),
            ...(selectedEffect?.key ? { selectedKey: selectedEffect.key } : null),
          },
        });
      }}
      onBack={goBackToCraft}
      onConfirm={() => {
        void handleConfirm();
      }}
    />
  );
}
