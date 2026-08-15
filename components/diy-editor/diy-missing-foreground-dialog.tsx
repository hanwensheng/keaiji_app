import { ActivityIndicator, Image, Modal, Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

const DIALOG_CLOSE_ICON = require('../../assets/images/ui/diy-editor/dialog-close.png');

type DiyMissingForegroundDialogProps = {
  visible: boolean;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** 双层设计未上传前景图时，统一确认是否以纯透明前景继续制作。 */
export function DiyMissingForegroundDialog({
  visible,
  submitting,
  onCancel,
  onConfirm,
}: DiyMissingForegroundDialogProps) {
  const { scaleSize } = useDesignScale();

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
            前景图缺失
          </Text>
          <Text
            style={{
              marginTop: scaleSize(12),
              width: scaleSize(244),
              color: '#666666',
              fontSize: scaleSize(14),
            }}>
            您还没有上传前景图，确定前景图为纯透明制作吗？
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
                取消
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
                  确认
                </Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
