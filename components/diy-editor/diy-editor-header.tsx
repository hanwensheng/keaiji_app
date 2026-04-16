import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DiySceneKey } from '@/features/diy-editor/types';
import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyBackIcon, DiyHeaderSceneIcon } from './diy-editor-icons';

type DiyEditorHeaderProps = {
  /** 当前选中的场景。 */
  activeScene: DiySceneKey;
  /** 点击返回时触发。 */
  onBack: () => void;
  /** 切换场景时触发。 */
  onSelectScene: (scene: DiySceneKey) => void;
};

/**
 * DIY 编辑器顶部标题区。
 * 顶部结构严格按设计稿处理，不展示手机型号，只保留返回与场景切换。
 */
export function DiyEditorHeader({
  activeScene,
  onBack,
  onSelectScene,
}: DiyEditorHeaderProps) {
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const isBackgroundActive = activeScene === 'background';

  return (
    <View
      style={{
        paddingTop: insets.top,
        backgroundColor: '#F7F7F7',
      }}>
      <View
        style={{
          height: scaleSize(44),
          width: scaleSize(375),
          alignSelf: 'center',
          position: 'relative',
        }}>
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          onPress={onBack}
          style={{
            position: 'absolute',
            left: scaleSize(12),
            top: scaleSize(10),
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <DiyBackIcon size={scaleSize(24)} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => onSelectScene('background')}
          style={{
            position: 'absolute',
            left: scaleSize(72),
            top: scaleSize(isBackgroundActive ? 14 : 15),
            height: scaleSize(28),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: isBackgroundActive ? '#15171E' : '#999999',
              fontSize: scaleSize(isBackgroundActive ? 16 : 14),
              lineHeight: scaleSize(isBackgroundActive ? 16 : 16),
              fontWeight: isBackgroundActive ? '500' : '400',
            }}>
            1. 设计背景图
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => onSelectScene('foreground')}
          style={{
            position: 'absolute',
            left: scaleSize(204),
            top: scaleSize(!isBackgroundActive ? 14 : 15),
            height: scaleSize(28),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: !isBackgroundActive ? '#15171E' : '#999999',
              fontSize: scaleSize(!isBackgroundActive ? 16 : 14),
              lineHeight: scaleSize(16),
              fontWeight: !isBackgroundActive ? '500' : '400',
            }}>
            2. 设计前景图
          </Text>
        </Pressable>

        <View
          style={{
            position: 'absolute',
            left: scaleSize(isBackgroundActive ? 72 : 209),
            bottom: scaleSize(2),
            width: scaleSize(isBackgroundActive ? 91 : 91),
            height: scaleSize(2),
            borderRadius: 999,
            backgroundColor: '#222222',
          }}
        />

        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: scaleSize(12),
            top: scaleSize(14),
            width: scaleSize(16),
            height: scaleSize(16),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <DiyHeaderSceneIcon size={scaleSize(16)} color="#666666" />
        </View>
      </View>
    </View>
  );
}
