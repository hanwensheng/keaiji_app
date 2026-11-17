import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

const DIALOG_CLOSE_ICON = require('../../assets/images/ui/diy-editor/dialog-close.png');

export type ConfirmDialogModalProps = {
  visible: boolean;
  title: string;
  message?: string;
  footerText?: string;
  cancelLabel?: string;
  confirmLabel: string;
  loading?: boolean;
  loadingLabel?: string;
  dismissible?: boolean;
  confirmDisabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** 应用内统一的居中确认弹窗，适用于缺图、价格变动、退款等二次确认。 */
export function ConfirmDialogModal({
  visible,
  title,
  message,
  footerText,
  cancelLabel = '取消',
  confirmLabel,
  loading = false,
  loadingLabel,
  dismissible = true,
  confirmDisabled = false,
  onCancel,
  onConfirm,
}: ConfirmDialogModalProps) {
  const { height, scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();
  const bottomSafeSpacing = useBottomSafeSpacing();
  const edgeSpacing = scaleSize(24);
  const maxDialogHeight = Math.max(0, height - insets.top - bottomSafeSpacing - edgeSpacing * 2);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      hardwareAccelerated
      presentationStyle="overFullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={dismissible && !loading ? onCancel : undefined}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.45)',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: insets.top + edgeSpacing,
          paddingBottom: bottomSafeSpacing + edgeSpacing,
          paddingLeft: insets.left + edgeSpacing,
          paddingRight: insets.right + edgeSpacing,
        }}>
        <Pressable
          disabled={!dismissible || loading}
          onPress={onCancel}
          style={{ position: 'absolute', inset: 0 }}
        />
        <View
          style={{
            width: '100%',
            maxWidth: scaleSize(352),
            maxHeight: Math.min(scaleSize(640), maxDialogHeight),
            flexShrink: 1,
            borderRadius: scaleSize(16),
            backgroundColor: '#FFFFFF',
            padding: scaleSize(24),
          }}>
          {dismissible ? (
            <Pressable
              disabled={loading}
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel="关闭"
              hitSlop={6}
              style={{
                position: 'absolute',
                right: scaleSize(4),
                top: scaleSize(4),
                width: scaleSize(48),
                height: scaleSize(48),
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 2,
                elevation: 2,
              }}>
              <Image source={DIALOG_CLOSE_ICON} style={{ width: scaleSize(36), height: scaleSize(36) }} />
            </Pressable>
          ) : null}
          <Text
            style={{
              flexShrink: 0,
              paddingRight: dismissible ? scaleSize(32) : 0,
              color: '#15171E',
              fontSize: scaleSize(18),
              lineHeight: scaleSize(26),
              fontWeight: '600',
            }}>
            {title}
          </Text>
          {message ? (
            <ScrollView
              style={{ marginTop: scaleSize(16), flexGrow: 0, flexShrink: 1 }}
              contentContainerStyle={{ paddingBottom: scaleSize(4) }}
              showsVerticalScrollIndicator={false}
              bounces={false}>
              <Text
                style={{
                  color: '#666666',
                  fontSize: scaleSize(15),
                  lineHeight: scaleSize(24),
                }}>
                {message}
              </Text>
            </ScrollView>
          ) : null}
          {footerText ? (
            <Text
              style={{
                flexShrink: 0,
                marginTop: scaleSize(12),
                color: '#999999',
                fontSize: scaleSize(13),
                lineHeight: scaleSize(20),
              }}>
              {footerText}
            </Text>
          ) : null}
          <View
            style={{
              flexShrink: 0,
              marginTop: scaleSize(24),
              flexDirection: 'row',
              gap: scaleSize(12),
            }}>
            {cancelLabel ? (
              <Pressable
                disabled={loading}
                onPress={onCancel}
                style={{
                  flex: 1,
                  minHeight: 44,
                  paddingVertical: scaleSize(12),
                  paddingHorizontal: scaleSize(8),
                  borderRadius: scaleSize(24),
                  borderWidth: 1,
                  borderColor: '#15171E',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text style={{ color: '#15171E', fontSize: scaleSize(15), fontWeight: '500', textAlign: 'center' }}>
                  {cancelLabel}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              disabled={loading || confirmDisabled}
              onPress={onConfirm}
              style={{
                flex: 1,
                minHeight: 44,
                paddingVertical: scaleSize(12),
                paddingHorizontal: scaleSize(8),
                borderRadius: scaleSize(24),
                backgroundColor: '#15171E',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: loading || confirmDisabled ? 0.65 : 1,
              }}>
              {loading ? (
                loadingLabel ? (
                  <Text style={{ color: '#FFFFFF', fontSize: scaleSize(15), fontWeight: '500', textAlign: 'center' }}>
                    {loadingLabel}
                  </Text>
                ) : (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                )
              ) : (
                <Text style={{ color: '#FFFFFF', fontSize: scaleSize(15), fontWeight: '500', textAlign: 'center' }}>
                  {confirmLabel}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
