import { type ReactNode } from 'react';
import { Pressable, Text, View, type DimensionValue, type TextStyle } from 'react-native';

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
  titleStyle?: TextStyle;
  descriptionStyle?: TextStyle;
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
  titleStyle,
  descriptionStyle,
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
          paddingTop: scaleSize(20),
          paddingHorizontal: scaleSize(20),
          paddingBottom: resolvedBottomPadding,
        }}>
        {showCloseIcon ? (
          <View
            style={{
              height: scaleSize(28),
              alignItems: 'flex-end',
              justifyContent: 'center',
            }}>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={{
                width: scaleSize(28),
                height: scaleSize(28),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#9B9B9B',
                  fontSize: scaleSize(20),
                  lineHeight: scaleSize(20),
                  fontWeight: '300',
                }}>
                ×
              </Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={{
              height: scaleSize(28),
              alignItems: 'center',
              justifyContent: 'center',
              opacity: 0,
            }}>
            <View />
          </Pressable>
        )}

        <View
          style={{
            marginTop: scaleSize(12),
            alignItems: isCentered ? 'center' : 'stretch',
          }}>
          <Text
            style={[
              {
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(20),
                fontWeight: '600',
                textAlign: isCentered ? 'center' : 'left',
              },
              titleStyle,
            ]}>
            {title}
          </Text>
        </View>

        {description ? (
          <Text
            style={[
              {
                marginTop: scaleSize(12),
                color: '#999999',
                fontSize: scaleSize(12),
                lineHeight: scaleSize(18),
                textAlign: isCentered ? 'center' : 'left',
              },
              descriptionStyle,
            ]}>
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
