import { Modal, Pressable, Text, View } from 'react-native';

import { createButtonLabelStyle } from '@/components/ui/button-text';
import { useDesignScale } from '@/hooks/use-design-scale';

type DraftDeleteDialogModalProps = {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  loading?: boolean;
};

function CloseIcon({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <View
        style={{
          position: 'absolute',
          width: size * 0.68,
          height: 1,
          backgroundColor: '#1E1E1E',
          transform: [{ rotate: '45deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: size * 0.68,
          height: 1,
          backgroundColor: '#1E1E1E',
          transform: [{ rotate: '-45deg' }],
        }}
      />
    </View>
  );
}

/**
 * 首页手机草稿的删除确认弹窗。
 * 这是整份本地草稿的不可恢复操作，使用居中 Dialog 与普通半屏业务 Sheet 区分。
 */
export function DraftDeleteDialogModal({
  visible,
  onCancel,
  onConfirm,
  loading = false,
}: DraftDeleteDialogModalProps) {
  const { scaleSize } = useDesignScale();

  return (
    <Modal
      animationType="fade"
      hardwareAccelerated
      navigationBarTranslucent
      onRequestClose={loading ? undefined : onCancel}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible={visible}>
      <View
        accessibilityViewIsModal
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: scaleSize(20),
          backgroundColor: 'rgba(0, 0, 0, 0.50)',
        }}>
        <Pressable
          accessibilityRole="button"
          disabled={loading}
          onPress={onCancel}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />

        <View
          style={{
            width: scaleSize(300),
            maxWidth: '100%',
            borderRadius: scaleSize(8),
            backgroundColor: '#FFFFFF',
            padding: scaleSize(20),
            shadowColor: '#0C0C0D',
            shadowOpacity: 0.14,
            shadowRadius: scaleSize(16),
            shadowOffset: { width: 0, height: scaleSize(8) },
            elevation: 12,
          }}>
          <Pressable
            accessibilityLabel="关闭删除草稿弹窗"
            accessibilityRole="button"
            disabled={loading}
            hitSlop={scaleSize(10)}
            onPress={onCancel}
            style={{
              position: 'absolute',
              top: scaleSize(14),
              right: scaleSize(14),
              width: scaleSize(20),
              height: scaleSize(20),
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 2,
            }}>
            <CloseIcon size={scaleSize(16)} />
          </Pressable>

          <View style={{ paddingRight: scaleSize(28) }}>
            <Text
              style={{
                color: '#1E1E1E',
                fontSize: scaleSize(18),
                fontWeight: '600',
                lineHeight: scaleSize(22),
                letterSpacing: -scaleSize(0.36),
              }}>
              删除并清空数据
            </Text>
            <Text
              style={{
                marginTop: scaleSize(12),
                color: 'rgba(30, 30, 30, 0.50)',
                fontSize: scaleSize(14),
                fontWeight: '400',
                lineHeight: scaleSize(20),
              }}>
              删除后，您的数据将无法恢复
            </Text>
          </View>

          <View
            style={{
              marginTop: scaleSize(24),
              flexDirection: 'row',
              justifyContent: 'flex-end',
              gap: scaleSize(16),
            }}>
            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={onCancel}
              style={{
                minWidth: scaleSize(68),
                height: scaleSize(38),
                paddingHorizontal: scaleSize(16),
                borderRadius: scaleSize(19),
                borderWidth: 1,
                borderColor: '#1E1E1E',
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: loading ? 0.65 : 1,
              }}>
              <Text
                style={createButtonLabelStyle({
                  color: '#1E1E1E',
                  fontSize: scaleSize(14),
                  fontWeight: '400',
                })}>
                取消
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={onConfirm}
              style={{
                minWidth: scaleSize(68),
                height: scaleSize(38),
                paddingHorizontal: scaleSize(16),
                borderRadius: scaleSize(19),
                backgroundColor: '#1C1C1E',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: loading ? 0.65 : 1,
              }}>
              <Text
                style={createButtonLabelStyle({
                  color: '#FFFFFF',
                  fontSize: scaleSize(14),
                  fontWeight: '400',
                })}>
                确认
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
