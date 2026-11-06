import { ActivityIndicator, Image, Modal, Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

const DIALOG_CLOSE_ICON = require('../../assets/images/ui/diy-editor/dialog-close.png');

export type ConfirmDialogModalProps = {
  visible: boolean;
  title: string;
  message?: string;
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
  cancelLabel = '取消',
  confirmLabel,
  loading = false,
  loadingLabel,
  dismissible = true,
  confirmDisabled = false,
  onCancel,
  onConfirm,
}: ConfirmDialogModalProps) {
  const { scaleSize } = useDesignScale();
  console.log('66666666666')

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      hardwareAccelerated
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={dismissible && !loading ? onCancel : undefined}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.45)',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Pressable
          disabled={!dismissible || loading}
          onPress={onCancel}
          style={{ position: 'absolute', inset: 0 }}
        />
        <View
          style={{
            width: scaleSize(300),
            height: scaleSize(176),
            borderRadius: scaleSize(8),
            backgroundColor: '#FFFFFF',
            padding: scaleSize(20),
          }}>
          <Pressable
            disabled={!dismissible || loading}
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
          <Text style={{ color: '#15171E', fontSize: scaleSize(16), fontWeight: '500' }}>{title}</Text>
          {message ? (
            <Text
              style={{
                marginTop: scaleSize(12),
                width: scaleSize(244),
                color: '#666666',
                fontSize: scaleSize(14),
              }}>
              {message}
            </Text>
          ) : null}
          <View
            style={{
              position: 'absolute',
              left: scaleSize(20),
              right: scaleSize(20),
              bottom: scaleSize(20),
              flexDirection: 'row',
              gap: scaleSize(12),
            }}>
            {cancelLabel ? (
              <Pressable
                disabled={loading}
                onPress={onCancel}
                style={{
                  flex: 1,
                  height: scaleSize(38),
                  borderRadius: scaleSize(19),
                  borderWidth: 1,
                  borderColor: '#15171E',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text style={{ color: '#15171E', fontSize: scaleSize(14), fontWeight: '500' }}>
                  {cancelLabel}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              disabled={loading || confirmDisabled}
              onPress={onConfirm}
              style={{
                flex: 1,
                height: scaleSize(38),
                borderRadius: scaleSize(19),
                backgroundColor: '#15171E',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: loading || confirmDisabled ? 0.65 : 1,
              }}>
              {loading ? (
                loadingLabel ? (
                  <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '500' }}>
                    {loadingLabel}
                  </Text>
                ) : (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                )
              ) : (
                <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '500' }}>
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
