import { Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';
import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';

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

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title={`当前手机型号：${currentModel}`}
      description="抱歉，暂时不支持该机型"
      contentAlign="center"
      showCloseIcon
      titleStyle={{
        fontSize: scaleSize(17),
        lineHeight: scaleSize(24),
        fontWeight: '600',
      }}
      descriptionStyle={{
        marginTop: scaleSize(4),
        color: '#222222',
        fontSize: scaleSize(17),
        lineHeight: scaleSize(24),
        fontWeight: '600',
      }}>
      <View
        style={{
          alignItems: 'center',
          width: '100%',
        }}>
        <View
          style={{
            flexDirection: 'row',
            gap: scaleSize(15),
            marginTop: scaleSize(28),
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
    </StandardBottomSheet>
  );
}
