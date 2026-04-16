import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { SelectionPageShell } from '@/components/select/selection-page-shell';
import {
  EFFECT_OPTIONS,
  IMAGE_OPTIONS,
  MATERIAL_OPTIONS,
  MATERIAL_VARIANTS,
  getOptionTitleByKey,
  getSecondaryTitleByKey,
} from '@/components/select/select-options';
import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';
import { useDesignScale } from '@/hooks/use-design-scale';

/**
 * 工艺中间页底部弹层类型。
 */
type SheetType = 'image' | null;

/**
 * 工艺页步骤卡片属性。
 */
type StepCardProps = {
  /** 步骤序号。 */
  index: string;
  /** 步骤标题。 */
  title: string;
  /** 默认提示文案。 */
  subtitle: string;
  /** 当前已选值。 */
  value?: string;
  /** 是否高亮展示。 */
  active?: boolean;
  /** 是否显示左侧预览图。 */
  showPreview?: boolean;
  /** 选中后展示在预览态下的补充说明。 */
  selectedDescription?: string;
  /** 点击卡片时触发。 */
  onPress: () => void;
  /** 设计稿缩放函数。 */
  scaleSize: (value: number) => number;
};

const EFFECT_PLACEHOLDER_IMAGE = require('@/assets/images/gongyi-default.png');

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
 * 当前选中态的小勾选徽标。
 */
function CheckBadge({
  scaleSize,
  dark = false,
}: {
  scaleSize: (value: number) => number;
  dark?: boolean;
}) {
  return (
    <Svg width={scaleSize(14)} height={scaleSize(14)} viewBox="0 0 14 14" fill="none">
      <Circle cx="7" cy="7" r="6.5" stroke={dark ? '#FFFFFF' : '#222222'} />
      <Circle cx="7" cy="7" r="5" fill={dark ? '#FFFFFF' : '#222222'} />
      <Path
        d="M4.4 7.2L6.1 8.9L9.7 5.3"
        stroke={dark ? '#222222' : '#FFFFFF'}
        strokeWidth={1.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 效果卡片内的小图预览。
 */
function EffectPreview({ scaleSize }: { scaleSize: (value: number) => number }) {
  return (
    <View
      style={{
        width: scaleSize(36),
        height: scaleSize(72),
        borderRadius: scaleSize(10),
        overflow: 'hidden',
        backgroundColor: '#D9D9D9',
      }}>
      <Image
        source={EFFECT_PLACEHOLDER_IMAGE}
        style={{ width: '100%', height: '100%' }}
        resizeMode="cover"
      />
    </View>
  );
}

/**
 * 手机工艺页的步骤卡片。
 */
function StepCard({
  index,
  title,
  subtitle,
  value,
  active = false,
  showPreview = false,
  selectedDescription,
  onPress,
  scaleSize,
}: StepCardProps) {
  const primaryColor = active ? '#222222' : '#999999';
  const arrowColor = active ? '#222222' : '#CCCCCC';
  const withPreview = showPreview && Boolean(value);
  const cardHeight = withPreview ? scaleSize(142) : scaleSize(94);

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: '100%',
        height: cardHeight,
        borderRadius: scaleSize(16),
        backgroundColor: '#F7F7F7',
        paddingLeft: scaleSize(20),
        paddingRight: scaleSize(20),
        paddingTop: scaleSize(24),
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text
          style={{
            color: primaryColor,
            fontSize: scaleSize(14),
            lineHeight: scaleSize(14),
            fontStyle: 'italic',
            fontWeight: active ? '700' : '500',
          }}>
          {index}
        </Text>
        <Text
          style={{
            marginLeft: scaleSize(20),
            color: primaryColor,
            fontSize: scaleSize(14),
            lineHeight: scaleSize(14),
            fontWeight: active ? '500' : '400',
          }}>
          {title}
        </Text>
      </View>

      <View
        style={{
          marginTop: scaleSize(20),
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: withPreview ? 'flex-start' : 'center',
        }}>
        {withPreview ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(14), flex: 1 }}>
            <EffectPreview scaleSize={scaleSize} />
            <View style={{ gap: scaleSize(10), flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(6) }}>
                <CheckBadge scaleSize={scaleSize} />
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(12),
                    lineHeight: scaleSize(12),
                    fontWeight: '500',
                  }}>
                  {value}
                </Text>
              </View>
              <Text
                style={{
                  color: '#999999',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  fontWeight: '400',
                }}>
                {selectedDescription ?? subtitle}
              </Text>
            </View>
          </View>
        ) : (
          <Text
            style={{
              flex: 1,
              color: value ? '#222222' : '#999999',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(16),
              fontWeight: value ? '500' : '400',
            }}>
            {value ?? subtitle}
          </Text>
        )}

        <Svg width={scaleSize(12)} height={scaleSize(12)} viewBox="0 0 12 12" fill="none">
          <Path
            d="M3.2 2L7.3 6L3.2 10"
            stroke={arrowColor}
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    </Pressable>
  );
}

/**
 * 手机工艺页主体内容。
 * 这是机型选择后的中间页，负责承接效果、材质、图片三个入口。
 */
export function SelectCraftScreenContent() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    model?: string | string[];
    selectedEffect?: string | string[];
    selectedMaterial?: string | string[];
    selectedVariant?: string | string[];
    selectedImage?: string | string[];
  }>();
  const [activeSheet, setActiveSheet] = useState<SheetType>(null);
  const [selectedEffectKey, setSelectedEffectKey] = useState<string | null>(null);
  const [selectedMaterialKey, setSelectedMaterialKey] = useState<string | null>(null);
  const [selectedVariantKey, setSelectedVariantKey] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  const currentModel = getSingleParam(params.model)?.trim() || 'iPhone 17 Pro Max';

  /**
   * 接收子页面返回的路由参数并恢复选择状态。
   */
  useEffect(() => {
    const nextEffectKey = getSingleParam(params.selectedEffect);
    const nextMaterialKey = getSingleParam(params.selectedMaterial);
    const nextVariantKey = getSingleParam(params.selectedVariant);
    const nextImage = getSingleParam(params.selectedImage);

    if (nextEffectKey && EFFECT_OPTIONS.some((item) => item.key === nextEffectKey)) {
      setSelectedEffectKey(nextEffectKey);
    } else {
      setSelectedEffectKey(null);
    }

    if (nextMaterialKey && MATERIAL_OPTIONS.some((item) => item.key === nextMaterialKey)) {
      setSelectedMaterialKey(nextMaterialKey);
    }

    if (nextVariantKey && MATERIAL_VARIANTS.some((item) => item.key === nextVariantKey)) {
      setSelectedVariantKey(nextVariantKey);
    }

    if (nextImage && IMAGE_OPTIONS.includes(nextImage)) {
      setSelectedImage(nextImage);
    }
  }, [
    params.selectedEffect,
    params.selectedImage,
    params.selectedMaterial,
    params.selectedVariant,
  ]);

  const selectedEffectTitle = getOptionTitleByKey(EFFECT_OPTIONS, selectedEffectKey);
  const selectedMaterialTitle = getOptionTitleByKey(MATERIAL_OPTIONS, selectedMaterialKey);
  const selectedVariantTitle = getSecondaryTitleByKey(MATERIAL_VARIANTS, selectedVariantKey);
  const materialValue =
    selectedMaterialTitle && selectedVariantTitle
      ? `${selectedMaterialTitle} · ${selectedVariantTitle}`
      : selectedMaterialTitle || undefined;

  /**
   * 清空当前工艺页里的已选设计，恢复为初始状态。
   */
  const resetDesignSelections = () => {
    setSelectedEffectKey(null);
    setSelectedMaterialKey(null);
    setSelectedVariantKey(null);
    setSelectedImage(null);
    setActiveSheet(null);
  };

  return (
    <>
      <SelectionPageShell
        model={currentModel}
        onChangeModel={() => router.push('/select-device-model')}
        onDeleteDesign={resetDesignSelections}>
        <View
          style={{
            paddingTop: scaleSize(52),
            paddingHorizontal: scaleSize(20),
            gap: scaleSize(12),
          }}>
          <StepCard
            index="1."
            title="选择效果"
            subtitle="选择手机壳效果"
            value={selectedEffectTitle}
            active={Boolean(selectedEffectKey)}
            showPreview={Boolean(selectedEffectKey)}
            selectedDescription="已完成效果配置，可返回重新切换。"
            onPress={() =>
              router.push({
                pathname: '/select-effect',
                params: {
                  model: currentModel,
                  selectedEffect: selectedEffectKey,
                  selectedMaterial: selectedMaterialKey ?? '',
                  selectedVariant: selectedVariantKey ?? '',
                  selectedImage: selectedImage ?? '',
                },
              })
            }
            scaleSize={scaleSize}
          />

          <StepCard
            index="2."
            title="选择材质"
            subtitle="选择手机壳材质"
            value={materialValue}
            active={Boolean(selectedMaterialKey)}
            showPreview={Boolean(selectedMaterialKey)}
            selectedDescription="已完成材质配置，可返回重新切换。"
            onPress={() =>
              router.push({
                pathname: '/select-material',
                params: {
                  model: currentModel,
                  selectedEffect: selectedEffectKey,
                  selectedMaterial: selectedMaterialKey ?? '',
                  selectedVariant: selectedVariantKey ?? '',
                  selectedImage: selectedImage ?? '',
                },
              })
            }
            scaleSize={scaleSize}
          />

          <StepCard
            index="3."
            title="选择图片"
            subtitle="上传或选择图片"
            value={selectedImage ?? undefined}
            active={Boolean(selectedImage)}
            showPreview={Boolean(selectedImage)}
            selectedDescription="已完成图片选择，可返回重新替换。"
            onPress={() => setActiveSheet('image')}
            scaleSize={scaleSize}
          />
        </View>
      </SelectionPageShell>

      <StandardBottomSheet
        visible={activeSheet === 'image'}
        onClose={() => setActiveSheet(null)}
        title="选择图片"
        description="这里先用弹出层模拟图片来源，后续可以替换成真实上传或相册选择。"
        minHeight="46%">
        <View style={{ gap: scaleSize(10) }}>
          {IMAGE_OPTIONS.map((option) => {
            const selected = option === selectedImage;

            return (
              <Pressable
                key={option}
                onPress={() => {
                  setSelectedImage(option);
                  setActiveSheet(null);
                }}
                style={{
                  minHeight: scaleSize(72),
                  borderRadius: scaleSize(14),
                  backgroundColor: selected ? '#222222' : '#F7F7F7',
                  paddingHorizontal: scaleSize(14),
                  paddingVertical: scaleSize(12),
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(12), flex: 1 }}>
                  <Image
                    source={EFFECT_PLACEHOLDER_IMAGE}
                    resizeMode="cover"
                    style={{
                      width: scaleSize(36),
                      height: scaleSize(36),
                      borderRadius: scaleSize(10),
                      backgroundColor: '#D9D9D9',
                    }}
                  />
                  <Text
                    style={{
                      color: selected ? '#FFFFFF' : '#222222',
                      fontSize: scaleSize(14),
                      lineHeight: scaleSize(18),
                      fontWeight: selected ? '600' : '500',
                    }}>
                    {option}
                  </Text>
                </View>
                {selected ? <CheckBadge dark scaleSize={scaleSize} /> : null}
              </Pressable>
            );
          })}
        </View>
      </StandardBottomSheet>
    </>
  );
}
