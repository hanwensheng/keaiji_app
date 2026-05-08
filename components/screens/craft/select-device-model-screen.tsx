import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View, type ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { BrandSwitchTabs } from '@/components/device-model/brand-switch-tabs';
import { listCatalogBrands, listCatalogModelsByBrand, type CatalogBrand, type CatalogModel } from '@/features/catalog';
import {
  createDiyDraft,
  replaceDraftDevice,
  setActiveDiyDraftId,
  updateDraftProductSelection,
} from '@/features/diy-editor/repository';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

const DEFAULT_MODEL_ICON = require('@/assets/images/phone-icon.png');

/**
 * 统一提取机型图标，没有配置时回退到默认图标。
 */
const getModelIconSource = (model: CatalogModel): ImageSourcePropType => {
  if (!model.iconUri) {
    return DEFAULT_MODEL_ICON;
  }

  return { uri: model.iconUri };
};

/**
 * 选择手机型号页面。
 */
export function SelectDeviceModelScreen() {
  const router = useRouter();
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
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const routeMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const routeDraftId = Array.isArray(params.draftId) ? params.draftId[0] : params.draftId;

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
        return;
      }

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
    if (!currentBrand) {
      return;
    }

    setSelectedModel(model.name);

    const nextDraft =
      routeMode === 'replace' && routeDraftId
        ? await replaceDraftDevice(routeDraftId, {
            brandId: currentBrand.id,
            caseBaseImageUri: model.caseBaseImageUri ?? model.iconUri,
            modelId: model.id,
            modelName: model.name,
            brandName: currentBrand.label,
          })
        : await createDiyDraft({
            modelName: model.name,
            brandName: currentBrand.label,
            caseBaseImageUri: model.caseBaseImageUri ?? model.iconUri,
          });

    if (!nextDraft) {
      return;
    }

    await updateDraftProductSelection(nextDraft.draftId, {
      brandId: currentBrand.id,
      caseBaseImageUri: model.caseBaseImageUri ?? model.iconUri,
      modelId: model.id,
    });

    await setActiveDiyDraftId(nextDraft.draftId);
    router.dismissAll();
    router.replace({
      pathname: '/home',
      params: {
        draftId: nextDraft.draftId,
        model: nextDraft.product.modelName,
        brand: nextDraft.product.brandName,
      },
    });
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
          onPress={() => router.back()}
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
            lineHeight: scaleSize(22),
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
              lineHeight: scaleSize(16),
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
          items={brands.map(({ key, label }) => ({ key, label }))}
          selectedKey={selectedBrand}
          onChange={(key) => {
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
            {loadingBrands || loadingModels ? (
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
                    lineHeight: scaleSize(18),
                  }}>
                  正在加载机型列表...
                </Text>
              </View>
            ) : null}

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
                    lineHeight: scaleSize(18),
                  }}>
                  当前品牌暂无机型数据
                </Text>
              </View>
            ) : null}

            {models.map((model, index) => {
              const modelName = model.name;
              const modelIconSource = getModelIconSource(model);
              const isSelected = selectedModel !== null && modelName === selectedModel;

              return (
                <Pressable
                  key={`${currentBrand?.key ?? 'brand'}-${model.id ?? modelName}-${index}`}
                  onPress={() => {
                    void handleSelectModel(model);
                  }}
                  style={{
                    minHeight: scaleSize(63),
                    backgroundColor: '#FFFFFF',
                    position: 'relative',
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
                    <Image
                      source={modelIconSource}
                      style={{
                        width: scaleSize(20),
                        height: scaleSize(42),
                        marginRight: scaleSize(10),
                      }}
                      resizeMode="contain"
                    />
                    <Text
                      style={{
                        color: '#222222',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(14),
                        fontWeight: '400',
                      }}>
                      {modelName}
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
