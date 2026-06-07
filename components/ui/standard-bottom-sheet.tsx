import { type ReactNode } from 'react';
import { Pressable, Text, View, type DimensionValue, type TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useDesignScale } from '@/hooks/use-design-scale';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';

import { BottomSheetModal } from './bottom-sheet-modal';

const STANDARD_BOTTOM_SHEET_MIN_HEIGHT = 264;

function StandardSheetCloseIcon({ size, color = '#999999' }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M4 4L12 12M12 4L4 12" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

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
  showCloseIcon = true,
  titleStyle,
  descriptionStyle,
}: StandardBottomSheetProps) {
  const { scaleSize } = useDesignScale();
  const isCentered = contentAlign === 'center';
  const safeBottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const resolvedMinHeight =
    typeof minHeight === 'number' ? Math.max(minHeight, scaleSize(STANDARD_BOTTOM_SHEET_MIN_HEIGHT)) : minHeight ?? scaleSize(STANDARD_BOTTOM_SHEET_MIN_HEIGHT);
  const resolvedBottomPadding = bottomPadding !== undefined ? Math.max(bottomPadding, safeBottomPadding) : safeBottomPadding;

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress={closeOnOverlayPress}
      keyboardAvoiding={keyboardAvoiding}
      sheetStyle={{ minHeight: resolvedMinHeight }}>
      <View
        style={{
          minHeight: resolvedMinHeight,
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
              <StandardSheetCloseIcon size={scaleSize(16)} />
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
            // marginTop: scaleSize(10),
            alignItems: isCentered ? 'center' : 'stretch',
          }}>
          <Text
            style={[
              {
                color: '#222222',
                fontSize: scaleSize(20),
                lineHeight: scaleSize(20),
                fontStyle: 'normal',
                fontWeight: '500',
                textAlign: isCentered ? 'center' : 'left',
                includeFontPadding: false,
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
                color: '#222222',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(24),
                fontStyle: 'normal',
                fontWeight: '400',
                textAlign: isCentered ? 'center' : 'left',
                includeFontPadding: false,
              },
              descriptionStyle,
            ]}>
            {description}
          </Text>
        ) : null}

        <View
          style={{
            flexGrow: 1,
            marginTop: scaleSize(18),
            alignItems: isCentered ? 'center' : 'stretch',
            justifyContent: 'flex-end',
          }}>
          {children}
        </View>
      </View>
    </BottomSheetModal>
  );
}
