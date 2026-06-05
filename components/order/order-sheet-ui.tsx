import { type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { createButtonLabelStyle } from '@/components/ui/button-text';

type OrderSheetContainerProps = {
  visible: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  title?: string;
  children: ReactNode;
  closeOnOverlayPress?: boolean;
  closeDisabled?: boolean;
  scrollable?: boolean;
  keyboardAvoiding?: boolean;
  bodyTopSpacing?: number;
  sheetStyle?: ViewStyle;
  contentStyle?: ViewStyle;
  overlayColor?: string;
  overlayOpacity?: number;
  closeIconPlacement?: 'inline' | 'topRight';
  titleAlign?: 'center' | 'left';
  titleHorizontalInset?: number;
};

type OrderSheetButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'filled' | 'outline';
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  style?: ViewStyle;
  textStyle?: TextStyle;
};

type OrderSheetDualActionsProps = {
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  confirmVariant?: 'filled' | 'outline';
  disabled?: boolean;
  confirmLoading?: boolean;
  confirmLoadingLabel?: string;
  marginTop?: number;
};

function OrderSheetCloseIcon({ size, color = '#999999' }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function OrderSheetContainer({
  visible,
  onClose,
  onAfterClose,
  title,
  children,
  closeOnOverlayPress = true,
  closeDisabled = false,
  scrollable = false,
  keyboardAvoiding = false,
  bodyTopSpacing,
  sheetStyle,
  contentStyle,
  overlayColor,
  overlayOpacity,
  closeIconPlacement = 'inline',
  titleAlign = 'center',
  titleHorizontalInset = 0,
}: OrderSheetContainerProps) {
  const { scaleSize } = useDesignScale();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const topSpacing = bodyTopSpacing ?? scaleSize(title ? 18 : 12);
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const maxSheetHeight = Math.max(scaleSize(240), height - insets.top - scaleSize(24));
  const bodyMaxHeight = Math.max(scaleSize(180), maxSheetHeight - scaleSize(98) - bottomPadding);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress={!closeDisabled && closeOnOverlayPress}
      keyboardAvoiding={keyboardAvoiding}
      overlayColor={overlayColor}
      overlayOpacity={overlayOpacity}
      sheetStyle={{
        minHeight: scaleSize(264),
        maxHeight: maxSheetHeight,
        ...(sheetStyle ?? {}),
      }}>
      <View
        style={{
          paddingTop: scaleSize(18),
          paddingHorizontal: scaleSize(14),
          paddingBottom: bottomPadding,
          ...(contentStyle ?? {}),
        }}>
        {closeIconPlacement === 'topRight' ? (
          <>
            <Pressable
              accessibilityRole="button"
              disabled={closeDisabled}
              onPress={onClose}
              style={{
                position: 'absolute',
                top: scaleSize(24),
                right: scaleSize(20),
                width: scaleSize(16),
                height: scaleSize(16),
                alignItems: 'center',
                justifyContent: 'center',
                opacity: closeDisabled ? 0.45 : 1,
              }}>
              <OrderSheetCloseIcon size={scaleSize(16)} />
            </Pressable>
            {title ? (
              <Text
                style={{
                  marginHorizontal: scaleSize(titleHorizontalInset),
                  color: '#222222',
                  fontSize: scaleSize(20),
                  lineHeight: scaleSize(20),
                  fontStyle: 'normal',
                  fontWeight: '500',
                  textAlign: titleAlign,
                  includeFontPadding: false,
                }}>
                {title}
              </Text>
            ) : null}
          </>
        ) : (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
            }}>
            <View style={{ width: scaleSize(24) }} />

            <View style={{ flex: 1, alignItems: titleAlign === 'center' ? 'center' : 'stretch' }}>
              {title ? (
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(20),
                    lineHeight: scaleSize(20),
                    fontStyle: 'normal',
                    fontWeight: '500',
                    textAlign: titleAlign,
                    includeFontPadding: false,
                  }}>
                  {title}
                </Text>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={closeDisabled}
              onPress={onClose}
              style={{
                width: scaleSize(24),
                height: scaleSize(24),
                alignItems: 'flex-end',
                justifyContent: 'center',
                opacity: closeDisabled ? 0.45 : 1,
              }}>
              <OrderSheetCloseIcon size={scaleSize(16)} />
            </Pressable>
          </View>
        )}

        {scrollable ? (
          <ScrollView
            bounces={false}
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            style={{
              marginTop: topSpacing,
              maxHeight: bodyMaxHeight,
            }}
            contentContainerStyle={{
              paddingBottom: scaleSize(4),
            }}
            keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        ) : (
          <View
            style={{
              marginTop: topSpacing,
            }}>
            {children}
          </View>
        )}
      </View>
    </BottomSheetModal>
  );
}

export function OrderSheetButton({
  label,
  onPress,
  variant = 'filled',
  disabled = false,
  loading = false,
  loadingLabel,
  style,
  textStyle,
}: OrderSheetButtonProps) {
  const { scaleSize } = useDesignScale();
  const isFilled = variant === 'filled';
  const isDisabled = disabled || loading;
  const buttonLabel = loading ? loadingLabel ?? label : label;

  return (
    <Pressable
      disabled={isDisabled}
      onPress={onPress}
      style={[
        {
          height: scaleSize(50),
          borderRadius: 999,
          borderWidth: isFilled ? 0 : 1,
          borderColor: '#222222',
          backgroundColor: isFilled ? '#222222' : '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: scaleSize(16),
          opacity: isDisabled ? 0.62 : 1,
        },
        style,
      ]}>
      <Text
        style={[
          createButtonLabelStyle({
            color: isFilled ? '#FFFFFF' : '#222222',
            fontSize: scaleSize(16),
            fontWeight: '600',
          }),
          textStyle,
        ]}>
        {buttonLabel}
      </Text>
    </Pressable>
  );
}

export function OrderSheetDualActions({
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  confirmVariant = 'filled',
  disabled = false,
  confirmLoading = false,
  confirmLoadingLabel,
  marginTop,
}: OrderSheetDualActionsProps) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        marginTop: marginTop ?? scaleSize(24),
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: scaleSize(15),
      }}>
      <OrderSheetButton
        label={cancelLabel}
        onPress={onCancel}
        variant="outline"
        disabled={disabled}
        style={{ width: scaleSize(160), borderColor: '#ABABAB' }}
        textStyle={createButtonLabelStyle({ color: '#222222', fontSize: scaleSize(14), fontWeight: '400' })}
      />
      <OrderSheetButton
        label={confirmLabel}
        onPress={onConfirm}
        variant={confirmVariant}
        disabled={disabled}
        loading={confirmLoading}
        loadingLabel={confirmLoadingLabel}
        style={{ width: scaleSize(160) }}
        textStyle={createButtonLabelStyle({ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '500' })}
      />
    </View>
  );
}
