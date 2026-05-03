import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DiySceneKey } from '@/features/diy-editor/types';
import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyBackIcon, DiyHelpCircleIcon } from './diy-editor-icons';

type DiyEditorHeaderProps = {
  /** 当前选中的场景。 */
  activeScene: DiySceneKey;
  /** 点击返回时触发。 */
  onBack: () => void;
  /** 点击帮助时触发。 */
  onHelp: () => void;
  /** 切换场景时触发。 */
  onSelectScene: (scene: DiySceneKey) => void;
};

/**
 * DIY 编辑器顶部标题区。
 * 顶部结构严格按设计稿处理，不展示手机型号，只保留返回与场景切换。
 */
export const DiyEditorHeader = memo(function DiyEditorHeader({
  activeScene,
  onBack,
  onHelp,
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
          height: scaleSize(52),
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
            left: scaleSize(14),
            top: scaleSize(14),
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <DiyBackIcon size={scaleSize(24)} />
        </Pressable>

        <View
          style={{
            position: 'absolute',
            left: scaleSize(70),
            right: scaleSize(70),
            top: 0,
            bottom: 0,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: scaleSize(18),
          }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onSelectScene('background')}
            style={{
              height: scaleSize(52),
              minWidth: scaleSize(106),
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
            }}>
            <Text
              style={{
                color: isBackgroundActive ? '#15171E' : '#999999',
                fontSize: scaleSize(isBackgroundActive ? 15 : 14),
                lineHeight: scaleSize(20),
                fontWeight: isBackgroundActive ? '500' : '400',
              }}>
              1. 设计背景图
            </Text>
            {isBackgroundActive ? (
              <View
                style={{
                  position: 'absolute',
                  bottom: 0,
                  width: scaleSize(80),
                  height: scaleSize(2),
                  borderRadius: 999,
                  backgroundColor: '#222222',
                }}
              />
            ) : null}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => onSelectScene('foreground')}
            style={{
              height: scaleSize(52),
              minWidth: scaleSize(106),
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
            }}>
            <Text
              style={{
                color: !isBackgroundActive ? '#15171E' : '#999999',
                fontSize: scaleSize(!isBackgroundActive ? 15 : 14),
                lineHeight: scaleSize(20),
                fontWeight: !isBackgroundActive ? '500' : '400',
              }}>
              2. 设计前景图
            </Text>
            {!isBackgroundActive ? (
              <View
                style={{
                  position: 'absolute',
                  bottom: 0,
                  width: scaleSize(80),
                  height: scaleSize(2),
                  borderRadius: 999,
                  backgroundColor: '#222222',
                }}
              />
            ) : null}
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          onPress={onHelp}
          style={{
            position: 'absolute',
            right: scaleSize(14),
            top: scaleSize(17),
            width: scaleSize(18),
            height: scaleSize(18),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <DiyHelpCircleIcon size={scaleSize(18)} color="#666666" />
        </Pressable>
      </View>
    </View>
  );
});
