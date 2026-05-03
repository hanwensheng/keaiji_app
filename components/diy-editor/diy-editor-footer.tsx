import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignScale } from '@/hooks/use-design-scale';

type DiyEditorFooterProps = {
  /** 点击预览时触发。 */
  onPreview: () => void;
  /** 点击提交时触发。 */
  onSubmit: () => void;
  /** 是否处于提交中。 */
  submitting?: boolean;
};

/**
 * 编辑器底部操作区。
 */
export const DiyEditorFooter = memo(function DiyEditorFooter({
  onPreview,
  onSubmit,
  submitting = false,
}: DiyEditorFooterProps) {
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, scaleSize(12));

  return (
    <View
      style={{
        backgroundColor: '#F7F7F7',
        minHeight: scaleSize(76) + bottomInset,
        paddingTop: scaleSize(8),
        paddingBottom: bottomInset,
      }}>
      <View
        style={{
          width: scaleSize(335),
          alignSelf: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
        <Pressable
          onPress={onPreview}
          style={{
            width: scaleSize(100),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: '#FFFFFF',
            borderWidth: 1,
            borderColor: '#222222',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(20),
              fontWeight: '500',
            }}>
            预览
          </Text>
        </Pressable>

        <Pressable
          onPress={onSubmit}
          style={{
            width: scaleSize(220),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: submitting ? '#555555' : '#222222',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#FFFFFF',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(20),
              fontWeight: '500',
            }}>
            {submitting ? '正在生成...' : '提交设计'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
});
