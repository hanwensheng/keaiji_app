import { memo } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

type DiyEditorFooterProps = {
  /** 点击预览时触发。 */
  onPreview: () => void;
  /** 点击提交时触发。 */
  onSubmit: () => void;
  /** 是否处于提交中。 */
  submitting?: boolean;
  /** 是否正在打开预览。 */
  previewing?: boolean;
  /** 是否允许提交当前设计。 */
  submitDisabled?: boolean;
};

/**
 * 编辑器底部操作区。
 */
export const DiyEditorFooter = memo(function DiyEditorFooter({
  onPreview,
  onSubmit,
  submitting = false,
  previewing = false,
  submitDisabled = false,
}: DiyEditorFooterProps) {
  const { scaleSize } = useDesignScale();
  const bottomInset = useBottomSafeSpacing({ minimum: scaleSize(24) });
  const topGap = Math.max(scaleSize(16), 14);

  return (
    <View
      style={{
        backgroundColor: '#F2F2F2',
        minHeight: scaleSize(68) + topGap + bottomInset,
        paddingTop: topGap,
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
          disabled={previewing}
          style={{
            width: scaleSize(100),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: previewing ? '#F7F7F7' : '#FFFFFF',
            borderWidth: 1,
            borderColor: previewing ? '#B8B8B8' : '#222222',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {previewing ? (
            <ActivityIndicator size="small" color="#222222" />
          ) : (
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(16),
                fontWeight: '500',
              }}>
              预览
            </Text>
          )}
        </Pressable>

        <Pressable
          onPress={onSubmit}
          disabled={submitting || submitDisabled}
          style={{
            width: scaleSize(220),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: submitting || submitDisabled ? '#B8B8B8' : '#222222',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: submitting || submitDisabled ? '#F5F5F5' : '#FFFFFF',
              fontSize: scaleSize(16),
              fontWeight: '500',
            }}>
            {submitting ? '正在生成...' : '提交制作'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
});
