import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { SelectionPageShell } from '@/components/select/selection-page-shell';
import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';
import { useDesignScale } from '@/hooks/use-design-scale';

/**
 * 工艺页底部弹层类型。
 */
type SheetType = 'effect' | 'material' | 'pattern' | null;

/**
 * 步骤卡片组件属性。
 */
type StepCardProps = {
  /** 步骤序号。 */
  index: string;
  /** 步骤标题。 */
  title: string;
  /** 步骤说明文案。 */
  subtitle: string;
  /** 当前已选值。 */
  value?: string;
  /** 是否高亮为激活状态。 */
  active?: boolean;
  /** 点击卡片后的回调。 */
  onPress?: () => void;
  /** 设计稿缩放方法。 */
  scaleSize: (value: number) => number;
};

/** 工艺选项模拟数据。 */
const EFFECT_OPTIONS = ['浮雕亮光', '哑光浮雕', '镜面闪粉', '立体幻彩'];
/** 材质选项模拟数据。 */
const MATERIAL_OPTIONS = ['液态硅胶', '磨砂硬壳', '透明防摔', '亲肤素皮'];
/** 图案选项模拟数据。 */
const PATTERN_OPTIONS = ['樱花星轨', '奶油云朵', '像素霓虹', '极简字母'];
/** Figma 选中态占位图。 */
const EFFECT_PLACEHOLDER_IMAGE = require('../../assets/images/gongyi-default.png');

/**
 * 已选状态的小勾选徽标。
 */
function CheckBadge({
  scaleSize,
  dark = false,
}: Pick<StepCardProps, 'scaleSize'> & { dark?: boolean }) {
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
 * 卡片内的图片预览占位。
 */
function EffectPreview({ scaleSize }: Pick<StepCardProps, 'scaleSize'>) {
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
 * 选择步骤卡片。
 */
function StepCard({
  index,
  title,
  subtitle,
  value,
  active = false,
  onPress,
  scaleSize,
}: StepCardProps) {
  const primaryColor = active ? '#222222' : '#999999';
  const arrowColor = active ? '#222222' : '#CCCCCC';
  const showPreview = active && Boolean(value);
  const height = showPreview ? scaleSize(142) : scaleSize(94);

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: '100%',
        height,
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
          alignItems: showPreview ? 'flex-start' : 'center',
        }}>
        {showPreview ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(14) }}>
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
                {subtitle}
              </Text>
            </View>
          </View>
        ) : (
          <Text
            style={{
              color: value ? '#222222' : '#999999',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(12),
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
 * 选择工艺页的主体内容。
 * 该组件被 tab 页面复用，从而保留底部 tabbar。
 */
export function SelectCraftScreenContent() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    model?: string;
    selectedEffect?: string;
    selectedMaterial?: string;
    selectedPattern?: string;
  }>();
  const [activeSheet, setActiveSheet] = useState<SheetType>('effect');
  const [selectedEffect, setSelectedEffect] = useState(EFFECT_OPTIONS[0]);
  const [selectedMaterial, setSelectedMaterial] = useState<string | null>(null);
  const [selectedPattern, setSelectedPattern] = useState<string | null>(null);
  const currentModel =
    typeof params.model === 'string' && params.model.trim().length > 0 ? params.model : '17pro-1';

  /**
   * 接收来自材质页的返回参数，并恢复当前选择状态。
   */
  useEffect(() => {
    if (typeof params.selectedEffect === 'string' && EFFECT_OPTIONS.includes(params.selectedEffect)) {
      setSelectedEffect(params.selectedEffect);
    }

    if (
      typeof params.selectedMaterial === 'string' &&
      MATERIAL_OPTIONS.includes(params.selectedMaterial)
    ) {
      setSelectedMaterial(params.selectedMaterial);
    }

    if (
      typeof params.selectedPattern === 'string' &&
      PATTERN_OPTIONS.includes(params.selectedPattern)
    ) {
      setSelectedPattern(params.selectedPattern);
    }
  }, [params.selectedEffect, params.selectedMaterial, params.selectedPattern]);

  /**
   * 根据当前激活步骤动态生成底部弹层配置。
   */
  const sheetConfig = useMemo(() => {
    if (activeSheet === 'effect') {
      return {
        title: '选择效果',
        options: EFFECT_OPTIONS,
        value: selectedEffect,
        onSelect: setSelectedEffect,
      };
    }

    if (activeSheet === 'material') {
      return {
        title: '选择材质',
        options: MATERIAL_OPTIONS,
        value: selectedMaterial,
        onSelect: setSelectedMaterial,
      };
    }

    if (activeSheet === 'pattern') {
      return {
        title: '选择图案',
        options: PATTERN_OPTIONS,
        value: selectedPattern,
        onSelect: setSelectedPattern,
      };
    }

    return null;
  }, [activeSheet, selectedEffect, selectedMaterial, selectedPattern]);

  return (
    <>
      <SelectionPageShell
        model={currentModel}
        onChangeModel={() => router.push('/select-device-model')}>
        <View
          style={{
            paddingTop: scaleSize(52),
            paddingHorizontal: scaleSize(20),
            gap: scaleSize(12),
          }}>
          <StepCard
            index="1."
            title="选择效果"
            subtitle="选择设计工艺"
            value={selectedEffect}
            active
            onPress={() => setActiveSheet('effect')}
            scaleSize={scaleSize}
          />
          <StepCard
            index="2."
            title="选择材质"
            subtitle="选择手机壳材质"
            value={selectedMaterial ?? undefined}
            active={Boolean(selectedMaterial)}
            onPress={() =>
              router.push({
                pathname: '/select-material',
                params: {
                  model: currentModel,
                  selectedEffect,
                  selectedMaterial: selectedMaterial ?? '',
                  selectedPattern: selectedPattern ?? '',
                },
              })
            }
            scaleSize={scaleSize}
          />
          <StepCard
            index="3."
            title="选择图案"
            subtitle="轻松DIY图案"
            value={selectedPattern ?? undefined}
            active={Boolean(selectedPattern)}
            onPress={() => setActiveSheet('pattern')}
            scaleSize={scaleSize}
          />

          <Pressable
            onPress={() =>
              router.push({
                pathname: '/select-material',
                params: {
                  model: currentModel,
                  selectedEffect,
                  selectedMaterial: selectedMaterial ?? '',
                  selectedPattern: selectedPattern ?? '',
                },
              })
            }
            style={{
              marginTop: scaleSize(12),
              height: scaleSize(52),
              borderRadius: scaleSize(16),
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
                fontWeight: '600',
              }}>
              去选择材质
            </Text>
          </Pressable>
        </View>
      </SelectionPageShell>

      <StandardBottomSheet
        visible={Boolean(sheetConfig)}
        onClose={() => setActiveSheet(null)}
        title={sheetConfig?.title ?? ''}
        description="这里先用弹出层模拟一些可选数据，后续可以直接替换成真实接口内容。"
        minHeight="50%">
        {sheetConfig ? (
          <View style={{ gap: scaleSize(10) }}>
            {sheetConfig.options.map((option) => {
              const selected = option === sheetConfig.value;

              return (
                <Pressable
                  key={option}
                  onPress={() => {
                    sheetConfig.onSelect(option);
                    setActiveSheet(null);
                  }}
                  style={{
                    minHeight: scaleSize(88),
                    borderRadius: scaleSize(14),
                    backgroundColor: selected ? '#222222' : '#F7F7F7',
                    paddingHorizontal: scaleSize(14),
                    paddingVertical: scaleSize(12),
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'flex-start',
                      gap: scaleSize(12),
                      flex: 1,
                    }}>
                    <Image
                      source={EFFECT_PLACEHOLDER_IMAGE}
                      resizeMode="cover"
                      style={{
                        width: scaleSize(36),
                        height: scaleSize(72),
                        borderRadius: scaleSize(10),
                        backgroundColor: '#D9D9D9',
                      }}
                    />

                    <View style={{ flex: 1, alignItems: 'flex-start' }}>
                      <Text
                        style={{
                          color: selected ? '#FFFFFF' : '#222222',
                          fontSize: scaleSize(14),
                          lineHeight: scaleSize(18),
                          fontWeight: selected ? '600' : '500',
                          textAlign: 'left',
                        }}>
                        {option}
                      </Text>
                      <Text
                        style={{
                          marginTop: scaleSize(6),
                          color: selected ? 'rgba(255,255,255,0.72)' : '#999999',
                          fontSize: scaleSize(12),
                          lineHeight: scaleSize(16),
                          textAlign: 'left',
                        }}>
                        {sheetConfig.title}示意图
                      </Text>
                    </View>
                  </View>
                  {selected ? <CheckBadge dark scaleSize={scaleSize} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </StandardBottomSheet>
    </>
  );
}
