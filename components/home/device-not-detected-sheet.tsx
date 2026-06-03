import { Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';
import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';

type DeviceNotDetectedSheetProps = {
  visible: boolean;
  onClose: () => void;
  onSelectModel: () => void;
};

/**
 * 未识别到机型时展示的提示弹层。
 */
export function DeviceNotDetectedSheet({
  visible,
  onClose,
  onSelectModel,
}: DeviceNotDetectedSheetProps) {
  const { scaleSize } = useDesignScale();

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="抱歉！未识别出您的手机型号"
      contentAlign="center"
      showCloseIcon
      minHeight={scaleSize(264)}
      titleStyle={{
        marginTop: scaleSize(6),
        color: '#222222',
        fontSize: scaleSize(20),
        lineHeight: scaleSize(20),
        fontStyle: 'normal',
        fontWeight: '500',
        includeFontPadding: false,
      }}>
      <View
        style={{
          alignItems: 'center',
          width: '100%',
        }}>
        <Pressable
          onPress={onSelectModel}
          style={{
            marginTop: scaleSize(30),
            width: '100%',
            height: scaleSize(50),
            borderRadius: 999,
            backgroundColor: '#222222',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: scaleSize(16),
            paddingVertical: scaleSize(12),
          }}>
          <Text
            style={{
              color: '#FFFFFF',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(20),
              fontWeight: '500',
              includeFontPadding: false,
            }}>
            选择手机型号
          </Text>
        </Pressable>
      </View>
    </StandardBottomSheet>
  );
}
