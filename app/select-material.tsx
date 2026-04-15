import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { SelectionPageShell } from '@/components/select/selection-page-shell';
import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';
import { useDesignScale } from '@/hooks/use-design-scale';

const PLACEHOLDER_IMAGE = require('../assets/images/gongyi-default.png');

/**
 * 材质静态模拟数据。
 */
const MATERIAL_OPTIONS = [
  {
    key: 'liquid-silicone',
    title: '液态硅胶',
    subtitle: '柔软包边，手感细腻',
    description: '适合日常通勤，贴合度高，整体偏轻薄。',
  },
  {
    key: 'matte-hard',
    title: '磨砂硬壳',
    subtitle: '硬挺利落，触感干爽',
    description: '边角线条更清晰，适合偏简洁的图案表达。',
  },
  {
    key: 'clear-protect',
    title: '透明防摔',
    subtitle: '高透展示，四角缓冲',
    description: '适合突出机身颜色，也方便做局部工艺叠加。',
  },
  {
    key: 'vegan-leather',
    title: '亲肤素皮',
    subtitle: '细纹表面，质感更高级',
    description: '整体气质更稳重，适合高饱和度印花与烫印。',
  },
];

/**
 * 材质快速选择胶囊。
 */
function MaterialChip({
  label,
  active,
  onPress,
  scaleSize,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  scaleSize: (value: number) => number;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: scaleSize(16),
        minHeight: scaleSize(40),
        borderRadius: 999,
        backgroundColor: active ? '#222222' : '#F7F7F7',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text
        style={{
          color: active ? '#FFFFFF' : '#222222',
          fontSize: scaleSize(13),
          lineHeight: scaleSize(16),
          fontWeight: active ? '600' : '500',
        }}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * 选择材质页面。
 * 复用与选择工艺一致的骨架和统一半屏弹层。
 */
export default function SelectMaterialScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    model?: string;
    selectedEffect?: string;
    selectedMaterial?: string;
    selectedPattern?: string;
  }>();
  const currentModel =
    typeof params.model === 'string' && params.model.trim().length > 0 ? params.model : '17pro-1';
  const defaultMaterial =
    typeof params.selectedMaterial === 'string' && params.selectedMaterial.length > 0
      ? MATERIAL_OPTIONS.find((item) => item.title === params.selectedMaterial)?.key ?? MATERIAL_OPTIONS[0].key
      : MATERIAL_OPTIONS[0].key;
  const [selectedKey, setSelectedKey] = useState(defaultMaterial);
  const [showSheet, setShowSheet] = useState(false);

  /**
   * 根据当前 key 获取完整的材质对象，便于页面展示与回传。
   */
  const selectedMaterial = useMemo(
    () => MATERIAL_OPTIONS.find((item) => item.key === selectedKey) ?? MATERIAL_OPTIONS[0],
    [selectedKey]
  );

  /**
   * 确认材质后返回工艺页，并把当前结果通过路由参数回填。
   */
  const backToCraft = () => {
    router.replace({
      pathname: '/(tabs)/select-craft',
      params: {
        model: currentModel,
        selectedEffect: typeof params.selectedEffect === 'string' ? params.selectedEffect : '',
        selectedMaterial: selectedMaterial.title,
        selectedPattern: typeof params.selectedPattern === 'string' ? params.selectedPattern : '',
      },
    });
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SelectionPageShell model={currentModel} onChangeModel={() => router.push('/select-device-model')}>
        <View
          style={{
            flex: 1,
            paddingTop: scaleSize(44),
            paddingHorizontal: scaleSize(20),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(24),
              lineHeight: scaleSize(30),
              fontWeight: '700',
            }}>
            选择材质
          </Text>
          <Text
            style={{
              marginTop: scaleSize(8),
              color: '#999999',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(18),
            }}>
            页面结构沿用选择工艺的视觉语言，这里先用静态数据模拟材质方案与预览效果。
          </Text>

          <View
            style={{
              marginTop: scaleSize(24),
              borderRadius: scaleSize(20),
              backgroundColor: '#F7F7F7',
              padding: scaleSize(18),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-start',
              gap: scaleSize(16),
            }}>
            <Image
              source={PLACEHOLDER_IMAGE}
              resizeMode="cover"
              style={{
                width: scaleSize(104),
                height: scaleSize(164),
                borderRadius: scaleSize(16),
                backgroundColor: '#D9D9D9',
              }}
            />

            <View style={{ flex: 1, alignItems: 'flex-start' }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(18),
                  lineHeight: scaleSize(22),
                  fontWeight: '700',
                }}>
                {selectedMaterial.title}
              </Text>
              <Text
                style={{
                  marginTop: scaleSize(8),
                  color: '#666666',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(18),
                  fontWeight: '500',
                }}>
                {selectedMaterial.subtitle}
              </Text>
              <Text
                style={{
                  marginTop: scaleSize(10),
                  color: '#999999',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(18),
                }}>
                {selectedMaterial.description}
              </Text>

              <Pressable
                onPress={() => setShowSheet(true)}
                style={{
                  marginTop: scaleSize(16),
                  minHeight: scaleSize(36),
                  paddingHorizontal: scaleSize(14),
                  borderRadius: 999,
                  backgroundColor: '#222222',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#FFFFFF',
                    fontSize: scaleSize(12),
                    lineHeight: scaleSize(16),
                    fontWeight: '600',
                  }}>
                  查看半屏选择层
                </Text>
              </Pressable>
            </View>
          </View>

          <View
            style={{
              marginTop: scaleSize(24),
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: scaleSize(10),
            }}>
            {MATERIAL_OPTIONS.map((item) => (
              <MaterialChip
                key={item.key}
                label={item.title}
                active={item.key === selectedKey}
                onPress={() => setSelectedKey(item.key)}
                scaleSize={scaleSize}
              />
            ))}
          </View>

          <View
            style={{
              marginTop: scaleSize(24),
              borderRadius: scaleSize(16),
              backgroundColor: '#F7F7F7',
              padding: scaleSize(18),
              gap: scaleSize(12),
            }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
                fontWeight: '600',
              }}>
              材质建议
            </Text>
            {[
              '整体布局与选择工艺页保持一致，避免页面风格跳动。',
              '底部弹出层继续复用统一组件，所有占位图与文案都整体居左。',
              '后续接真实数据时，只需要替换材质数组与图片地址即可。',
            ].map((item) => (
              <Text
                key={item}
                style={{
                  color: '#777777',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(18),
                }}>
                {item}
              </Text>
            ))}
          </View>

          <Pressable
            onPress={backToCraft}
            style={{
              marginTop: scaleSize(24),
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
              确认材质并返回工艺
            </Text>
          </Pressable>
        </View>
      </SelectionPageShell>

      <StandardBottomSheet
        visible={showSheet}
        onClose={() => setShowSheet(false)}
        title="选择材质"
        description="这里和选择工艺统一复用同一个半屏弹出层组件，图片与文字全部保持左对齐。"
        minHeight="50%">
        <View style={{ gap: scaleSize(10) }}>
          {MATERIAL_OPTIONS.map((item) => {
            const selected = item.key === selectedKey;

            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  setSelectedKey(item.key);
                  setShowSheet(false);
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
                    source={PLACEHOLDER_IMAGE}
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
                      {item.title}
                    </Text>
                    <Text
                      style={{
                        marginTop: scaleSize(6),
                        color: selected ? 'rgba(255,255,255,0.72)' : '#999999',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(16),
                        textAlign: 'left',
                      }}>
                      {item.subtitle}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      </StandardBottomSheet>
    </>
  );
}
