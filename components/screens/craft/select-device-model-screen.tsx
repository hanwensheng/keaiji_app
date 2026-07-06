import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { BrandSwitchTabs } from '@/components/device-model/brand-switch-tabs';
import { prefetchDeviceModelAssets } from '@/features/app-cache/model-cache';
import { listCatalogBrands, listCatalogModelsByBrand, type CatalogBrand, type CatalogModel } from '@/features/catalog';
import { prefetchCatalogEffectModels } from '@/features/catalog/effect-model-prefetch';
import {
  createDiyDraft,
  replaceDraftDevice,
  setActiveDiyDraftId,
  updateDraftProductSelection,
} from '@/features/diy-editor/repository';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useSafeRouterBack } from '@/hooks/use-safe-router-back';
import { pickFirstParam } from '@/utils/route-params';

/**
 * 选择手机型号页面。
 */
export function SelectDeviceModelScreen() {
  const router = useRouter();
  const safeBack = useSafeRouterBack('/home');
  const params = useLocalSearchParams<{
    mode?: string | string[];
    draftId?: string | string[];
  }>();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const bottomSafeSpacing = useBottomSafeSpacing();
  const [brands, setBrands] = useState<CatalogBrand[]>([]);
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [loadingBrands, setLoadingBrands] = useState(true);
  const [loadingModels, setLoadingModels] = useState(false);
  const [submittingModelId, setSubmittingModelId] = useState<string | null>(null);
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const routeMode = pickFirstParam(params.mode);
  const routeDraftId = pickFirstParam(params.draftId);

  const buildModelAssets = (model: CatalogModel) => ({
    caseBaseImageUri: model.caseBaseImageUri ?? model.caseBackImageUri ?? model.iconUri,
    caseBackImageUri: model.caseBackImageUri ?? model.caseBaseImageUri ?? model.iconUri,
    caseLineImageUri: model.caseLineImageUri,
    caseMaskImageUri: model.caseMaskImageUri,
    caseModelGlbUri: model.caseModelGlbUri,
  });

  const currentBrand = useMemo(
    () => brands.find((item) => item.key === selectedBrand) ?? brands[0] ?? null,
    [brands, selectedBrand]
  );

  useEffect(() => {
    let cancelled = false;

    const loadBrands = async () => {
      setLoadingBrands(true);

      try {
        const nextBrands = await listCatalogBrands();

        if (cancelled) {
          return;
        }

        setBrands(nextBrands);
        setSelectedBrand((current) =>
          current && nextBrands.some((brand) => brand.key === current) ? current : (nextBrands[0]?.key ?? '')
        );
      } catch {
        if (cancelled) {
          return;
        }

        setBrands([]);
        setSelectedBrand('');
      } finally {
        if (!cancelled) {
          setLoadingBrands(false);
        }
      }
    };

    void loadBrands();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadModels = async () => {
      if (!currentBrand) {
        setModels([]);
        setSelectedModel(null);
        setLoadingModels(false);
        return;
      }

      setModels([]);
      setSelectedModel(null);
      setLoadingModels(true);

      try {
        const nextModels = await listCatalogModelsByBrand(currentBrand);

        if (cancelled) {
          return;
        }

        setModels(nextModels);
        setSelectedModel((current) => (current && nextModels.some((item) => item.name === current) ? current : null));
      } catch {
        if (cancelled) {
          return;
        }

        setModels([]);
        setSelectedModel(null);
      } finally {
        if (!cancelled) {
          setLoadingModels(false);
        }
      }
    };

    void loadModels();

    return () => {
      cancelled = true;
    };
  }, [currentBrand]);

  /**
   * 选中机型后，按入口模式新增工作区或替换当前工作区。
   */
  const handleSelectModel = async (model: CatalogModel) => {
    if (!currentBrand || submittingModelId) {
      return;
    }

    setSubmittingModelId(model.id ?? model.name);
    setSelectedModel(model.name);

    try {
      const modelAssets = buildModelAssets(model);
      void prefetchDeviceModelAssets(model, 'normal');
      void prefetchCatalogEffectModels('normal');

      const nextDraft =
        routeMode === 'replace' && routeDraftId
          ? await replaceDraftDevice(routeDraftId, {
              brandId: currentBrand.id,
              brandLogoUri: currentBrand.logoUri,
              ...modelAssets,
              modelId: model.id,
              modelName: model.name,
              brandName: currentBrand.label,
            })
          : await createDiyDraft({
              modelName: model.name,
              brandName: currentBrand.label,
              brandLogoUri: currentBrand.logoUri,
              ...modelAssets,
            });

      if (!nextDraft) {
        setSelectedModel(null);
        return;
      }

      await updateDraftProductSelection(nextDraft.draftId, {
        brandId: currentBrand.id,
        brandLogoUri: currentBrand.logoUri,
        ...modelAssets,
        modelId: model.id,
      });

      await setActiveDiyDraftId(nextDraft.draftId);
      router.dismissTo('/home' as Href);
    } catch {
      setSelectedModel(null);
    } finally {
      setSubmittingModelId(null);
    }
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#FFFFFF',
        paddingTop: insets.top,
      }}>
      <View
        style={{
          height: scaleSize(44),
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: scaleSize(12),
          paddingRight: scaleSize(16),
        }}>
        <Pressable
          accessibilityRole="button"
          onPress={safeBack}
          style={{
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: scaleSize(2),
          }}>
          <Svg width={scaleSize(24)} height={scaleSize(24)} viewBox="0 0 24 24" fill="none">
            <Path
              d="M15 4L7 12L15 20"
              stroke="#222222"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Pressable>

        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(16),
            fontWeight: '500',
          }}>
          选择手机型号
        </Text>

        <View style={{ flex: 1 }} />

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/missing-device-model')}
          style={{
            paddingLeft: scaleSize(12),
            paddingVertical: scaleSize(6),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(14),
              fontWeight: '400',
            }}>
            未找到手机型号？
          </Text>
        </Pressable>
      </View>

      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          minHeight: 0,
        }}>
        <BrandSwitchTabs
          items={brands.map(({ key, label, logoUri }) => ({ key, label, logoUri }))}
          selectedKey={selectedBrand}
          onChange={(key) => {
            if (submittingModelId) {
              return;
            }
            setSelectedBrand(key);
            setSelectedModel(null);
          }}
        />

        <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingBottom: bottomSafeSpacing,
            }}>
            {/* {loadingBrands || loadingModels ? (
              <View
                style={{
                  minHeight: scaleSize(200),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#A0A0A0',
                    fontSize: scaleSize(13),
                  }}>
                  正在加载机型列表...
                </Text>
              </View>
            ) : null} */}

            {!loadingBrands && !loadingModels && models.length === 0 ? (
              <View
                style={{
                  minHeight: scaleSize(200),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#A0A0A0',
                    fontSize: scaleSize(13),
                  }}>
                  当前品牌暂无机型数据
                </Text>
              </View>
            ) : null}

            {models.map((model, index) => {
              const modelName = model.name;
              const isSelected = selectedModel !== null && modelName === selectedModel;
              const isSubmittingCurrentModel = submittingModelId === model.id;

              return (
                <Pressable
                  key={`${currentBrand?.key ?? 'brand'}-${model.id ?? modelName}-${index}`}
                  disabled={Boolean(submittingModelId)}
                  onPress={() => {
                    void handleSelectModel(model);
                  }}
                  style={{
                    minHeight: scaleSize(63),
                    backgroundColor: '#FFFFFF',
                    position: 'relative',
                    opacity: submittingModelId && !isSubmittingCurrentModel ? 0.55 : 1,
                  }}>
                  {isSelected ? (
                    <View
                      style={{
                        position: 'absolute',
                        left: scaleSize(12),
                        right: 0,
                        top: 0,
                        bottom: 0,
                        backgroundColor: '#EDEDED',
                      }}
                    />
                  ) : null}

                  <View
                    style={{
                      minHeight: scaleSize(63),
                      paddingLeft: scaleSize(28),
                      paddingRight: scaleSize(20),
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}>
                    <Text
                      style={{
                        color: '#222222',
                        fontSize: scaleSize(13),
                        fontWeight: '400',
                      }}>
                      {isSubmittingCurrentModel ? `${modelName}  处理中...` : modelName}
                    </Text>
                  </View>

                  <View
                    style={{
                      position: 'absolute',
                      left: scaleSize(12),
                      right: 0,
                      bottom: 0,
                      height: 0.5,
                      backgroundColor: '#E5E5E5',
                    }}
                  />
                </Pressable>
              );
            })}

            <View style={{ minHeight: scaleSize(156), backgroundColor: '#FFFFFF' }} />
          </ScrollView>
        </View>
      </View>
    </View>
  );
}
