import { Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';

type UnsupportedDeviceSheetProps = {
  visible: boolean;
  currentModel: string;
  onClose: () => void;
  onRegisterModel: () => void;
  onDesignOtherModel: () => void;
};

/**
 * 当前机型暂不支持时展示的提示弹层。
 */
export function UnsupportedDeviceSheet({
  visible,
  currentModel,
  onClose,
  onRegisterModel,
  onDesignOtherModel,
}: UnsupportedDeviceSheetProps) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(24),
    extra: scaleSize(16),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress
      overlayColor="#000000"
      overlayOpacity={0.32}
      sheetStyle={{
        minHeight: scaleSize(236),
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
      }}>
      <View
        style={{
          width: '100%',
          paddingTop: scaleSize(22),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={{
            position: 'absolute',
            right: scaleSize(16),
            top: scaleSize(14),
            width: scaleSize(32),
            height: scaleSize(32),
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
          }}>
          <Text
            style={{
              color: '#9B9B9B',
              fontSize: scaleSize(22),
              lineHeight: scaleSize(24),
              fontWeight: '300',
            }}>
            ×
          </Text>
        </Pressable>

        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(17),
            lineHeight: scaleSize(24),
            fontWeight: '600',
            textAlign: 'center',
            paddingHorizontal: scaleSize(20),
          }}>
          当前手机型号：{currentModel}
        </Text>
        <Text
          style={{
            marginTop: scaleSize(4),
            color: '#222222',
            fontSize: scaleSize(17),
            lineHeight: scaleSize(24),
            fontWeight: '600',
            textAlign: 'center',
          }}>
          抱歉，暂时不支持该机型
        </Text>

        <View
          style={{
            flexDirection: 'row',
            gap: scaleSize(15),
            marginTop: scaleSize(42),
          }}>
          <Pressable
            onPress={onRegisterModel}
            style={{
              width: scaleSize(160),
              height: scaleSize(50),
              borderRadius: 999,
              borderWidth: 1,
              borderColor: '#15171E',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#15171E',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(14),
                fontWeight: '500',
              }}>
              登记手机型号
            </Text>
          </Pressable>

          <Pressable
            onPress={onDesignOtherModel}
            style={{
              width: scaleSize(160),
              height: scaleSize(50),
              borderRadius: 999,
              backgroundColor: '#15171E',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(14),
                fontWeight: '500',
              }}>
              设计其他型号手机
            </Text>
          </Pressable>
        </View>
      </View>
    </BottomSheetModal>
  );
}
