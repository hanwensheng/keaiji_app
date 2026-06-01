import { type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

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
};

type OrderSheetButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'filled' | 'outline';
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  style?: ViewStyle;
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
};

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
}: OrderSheetContainerProps) {
  const { scaleSize } = useDesignScale();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const topSpacing = bodyTopSpacing ?? scaleSize(title ? 18 : 12);
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    extra: scaleSize(20),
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
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
          }}>
          <View style={{ width: scaleSize(24) }} />

          <View style={{ flex: 1, alignItems: 'center' }}>
            {title ? (
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(18),
                  lineHeight: scaleSize(24),
                  fontWeight: '700',
                  textAlign: 'center',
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
            <Text
              style={{
                color: '#B0B0B0',
                fontSize: scaleSize(20),
                lineHeight: scaleSize(20),
              }}>
              ×
            </Text>
          </Pressable>
        </View>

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
          minHeight: scaleSize(50),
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
        style={{
          color: isFilled ? '#FFFFFF' : '#222222',
          fontSize: scaleSize(16),
          lineHeight: scaleSize(20),
          fontWeight: '600',
        }}>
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
}: OrderSheetDualActionsProps) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        marginTop: scaleSize(24),
        flexDirection: 'row',
        gap: scaleSize(16),
      }}>
      <OrderSheetButton
        label={cancelLabel}
        onPress={onCancel}
        variant="outline"
        disabled={disabled}
        style={{ flex: 1 }}
      />
      <OrderSheetButton
        label={confirmLabel}
        onPress={onConfirm}
        variant={confirmVariant}
        disabled={disabled}
        loading={confirmLoading}
        loadingLabel={confirmLoadingLabel}
        style={{ flex: 1 }}
      />
    </View>
  );
}
