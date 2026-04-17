import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View, type ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { BrandSwitchTabs } from '@/components/device-model/brand-switch-tabs';
import {
  createDiyDraft,
  replaceDraftDevice,
  setActiveDiyDraftId,
} from '@/features/diy-editor/repository';
import { useDesignScale } from '@/hooks/use-design-scale';

type DeviceModelItem = string | { name: string; icon?: string };
type BrandOption = {
  key: string;
  label: string;
  models: DeviceModelItem[];
};

const DEFAULT_MODEL_ICON = require('@/assets/images/phone-icon.png');

/**
 * 统一提取机型名称，兼容字符串和对象两种数据结构。
 */
const getModelName = (model: DeviceModelItem) => {
  return typeof model === 'string' ? model : model.name;
};

/**
 * 统一提取机型图标，没有配置时回退到默认图标。
 */
const getModelIconSource = (model: DeviceModelItem): ImageSourcePropType => {
  if (typeof model === 'string' || !model.icon) {
    return DEFAULT_MODEL_ICON;
  }
  return { uri: model.icon };
};

/**
 * 品牌与机型模拟数据。
 */
const BRAND_OPTIONS: BrandOption[] = [
  {
    key: 'apple',
    label: '苹果',
    models: [
      'iPhone 17 Pro Max',
      'iPhone 17 Pro',
      'iPhone 17',
      'iPhone 16 Pro Max',
      'iPhone 16 Pro',
      'iPhone 16 plus',
      'iPhone 16',
      'iPhone 15 Pro Max',
      'iPhone 15 Pro',
    ],
  },
  { key: 'huawei', label: '华为', models: ['Mate 70 Pro', 'Pura 70 Ultra', 'nova 13 Pro'] },
  { key: 'xiaomi', label: '小米', models: ['小米 15 Ultra', '小米 15 Pro', '小米 14'] },
  { key: 'oppo', label: 'OPPO', models: ['Find X8 Ultra', 'Reno 13 Pro', 'A5 Pro'] },
  { key: 'vivo', label: 'vivo', models: ['X200 Pro', 'X Fold3', 'S20 Pro'] },
  { key: 'redmi', label: '红米', models: ['K80 Pro', 'Turbo 4', 'Note 14 Pro+'] },
  { key: 'honor', label: '荣耀', models: ['Magic 7 Pro', 'Magic V3', '荣耀 300 Pro'] },
  { key: 'samsung', label: '三星', models: ['Galaxy S25 Ultra', 'Galaxy Z Fold6', 'Galaxy A56'] },
  { key: 'meizu', label: '魅族', models: ['魅族 21 Pro', '魅族 21', '魅蓝 20'] },
  { key: 'oneplus', label: '一加', models: ['一加 13', 'Ace 5 Pro', 'Ace 3V'] },
  { key: 'realme', label: 'Realme', models: ['GT 7 Pro', 'Neo 7', 'V60 Pro'] },
  { key: 'nubia', label: '努比亚', models: ['Z70 Ultra', '红魔 10 Pro', 'Flip 2'] },
];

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
  const [selectedBrand, setSelectedBrand] = useState('apple');
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const routeMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const routeDraftId = Array.isArray(params.draftId) ? params.draftId[0] : params.draftId;

  /**
   * 根据当前品牌 key 获取对应机型列表。
   */
  const currentBrand = useMemo(
    () => BRAND_OPTIONS.find((item) => item.key === selectedBrand) ?? BRAND_OPTIONS[0],
    [selectedBrand]
  );

  /**
   * 选中机型后，按入口模式新增工作区或替换当前工作区。
   */
  const handleSelectModel = async (modelName: string) => {
    setSelectedModel(modelName);

    const nextDraft =
      routeMode === 'replace' && routeDraftId
        ? await replaceDraftDevice(routeDraftId, {
            modelName,
            brandName: currentBrand.label,
          })
        : await createDiyDraft({
            modelName,
            brandName: currentBrand.label,
          });

    if (!nextDraft) {
      return;
    }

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
            items={BRAND_OPTIONS.map(({ key, label }) => ({ key, label }))}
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
                paddingBottom: insets.bottom,
              }}>
              {currentBrand.models.map((model, index) => {
                const modelName = getModelName(model);
                const modelIconSource = getModelIconSource(model);
                const isSelected = selectedModel !== null && modelName === selectedModel;

                return (
                  <Pressable
                    key={`${currentBrand.key}-${modelName}-${index}`}
                    onPress={() => {
                      void handleSelectModel(modelName);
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
