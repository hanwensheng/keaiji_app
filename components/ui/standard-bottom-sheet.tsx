import { type ReactNode } from 'react';
import { Pressable, Text, View, type DimensionValue } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';

import { BottomSheetModal } from './bottom-sheet-modal';

type StandardBottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  minHeight?: DimensionValue;
  closeOnOverlayPress?: boolean;
  contentAlign?: 'left' | 'center';
  keyboardAvoiding?: boolean;
  bottomPadding?: number;
  showCloseIcon?: boolean;
};

/**
 * 业务通用的半屏底部弹层封装。
 * 在基础弹层上统一了标题、说明文案、拖拽条和安全区处理。
 */
export function StandardBottomSheet({
  visible,
  onClose,
  onAfterClose,
  title,
  description,
  children,
  minHeight,
  closeOnOverlayPress = true,
  contentAlign = 'left',
  keyboardAvoiding = false,
  bottomPadding,
  showCloseIcon = false,
}: StandardBottomSheetProps) {
  const { scaleSize } = useDesignScale();
  const isCentered = contentAlign === 'center';
  const safeBottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    extra: scaleSize(20),
  });
  const resolvedBottomPadding = bottomPadding !== undefined ? Math.max(bottomPadding, safeBottomPadding) : safeBottomPadding;

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress={closeOnOverlayPress}
      keyboardAvoiding={keyboardAvoiding}
      sheetStyle={minHeight !== undefined ? { minHeight } : undefined}>
      <View
        style={{
          paddingTop: scaleSize(12),
          paddingHorizontal: scaleSize(20),
          paddingBottom: resolvedBottomPadding,
        }}>
        <View
          style={{
            alignSelf: 'center',
            width: scaleSize(48),
            height: scaleSize(4),
            borderRadius: 999,
            backgroundColor: '#D8D8D8',
          }}
        />

        <Text
          style={{
            marginTop: scaleSize(16),
            color: '#222222',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(20),
            fontWeight: '600',
            textAlign: isCentered ? 'center' : 'left',
          }}>
          {title}
        </Text>

        {showCloseIcon ? (
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={{
              position: 'absolute',
              right: scaleSize(16),
              top: scaleSize(28),
              width: scaleSize(32),
              height: scaleSize(32),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#9B9B9B',
                fontSize: scaleSize(24),
                lineHeight: scaleSize(28),
                fontWeight: '300',
              }}>
              ×
            </Text>
          </Pressable>
        ) : null}

        {description ? (
          <Text
            style={{
              marginTop: scaleSize(8),
              color: '#999999',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(18),
              textAlign: isCentered ? 'center' : 'left',
            }}>
            {description}
          </Text>
        ) : null}

        <View
          style={{
            marginTop: scaleSize(18),
            alignItems: isCentered ? 'center' : 'stretch',
          }}>
          {children}
        </View>
      </View>
    </BottomSheetModal>
  );
}
