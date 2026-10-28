import { ActivityIndicator, Image, Modal, Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

const DIALOG_CLOSE_ICON = require('../../assets/images/ui/diy-editor/dialog-close.png');

export type DiyMissingForegroundDialogProps = {
  visible: boolean;
  missingScene?: 'background' | 'foreground';
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  title?: string;
  message?: string;
  cancelLabel?: string;
  confirmLabel?: string;
};

/** 双层设计缺少某一场景时，统一确认是否以纯透明继续制作。 */
export function DiyMissingForegroundDialog({
  visible,
  missingScene = 'foreground',
  submitting,
  onCancel,
  onConfirm,
  title,
  message,
  cancelLabel = '取消',
  confirmLabel = '确认',
}: DiyMissingForegroundDialogProps) {
  const { scaleSize } = useDesignScale();
  const sceneLabel = missingScene === 'background' ? '背景图' : '前景图';
  const dialogTitle = title ?? sceneLabel + '缺失';
  const dialogMessage = message ?? '您还没有上传' + sceneLabel + '，确定' + sceneLabel + '为纯透明制作吗？';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable
        disabled={submitting}
        onPress={onCancel}
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.45)',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={{
            width: scaleSize(300),
            height: scaleSize(176),
            borderRadius: scaleSize(8),
            backgroundColor: '#FFFFFF',
            padding: scaleSize(20),
          }}>
          <Pressable
            disabled={submitting}
            onPress={onCancel}
            hitSlop={8}
            style={{
              position: 'absolute',
              right: scaleSize(8),
              top: scaleSize(8),
              width: scaleSize(36),
              height: scaleSize(36),
            }}>
            <Image
              source={DIALOG_CLOSE_ICON}
              style={{ width: scaleSize(36), height: scaleSize(36) }}
            />
          </Pressable>
          <Text style={{ color: '#15171E', fontSize: scaleSize(16), fontWeight: '500' }}>
            {dialogTitle}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(12),
              width: scaleSize(244),
              color: '#666666',
              fontSize: scaleSize(14),
            }}>
            {dialogMessage}
          </Text>
          <View
            style={{
              position: 'absolute',
              left: scaleSize(20),
              right: scaleSize(20),
              bottom: scaleSize(20),
              flexDirection: 'row',
              gap: scaleSize(12),
            }}>
            <Pressable
              disabled={submitting}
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
            <Pressable
              disabled={submitting}
              onPress={onConfirm}
              style={{
                flex: 1,
                height: scaleSize(38),
                borderRadius: scaleSize(19),
                backgroundColor: '#15171E',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: submitting ? 0.65 : 1,
              }}>
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '500' }}>
                  {confirmLabel}
                </Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
