import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="抱歉！未识别出您的手机型号"
      contentAlign="center"
      minHeight={scaleSize(232) + insets.bottom}>
      <View
        style={{
          alignItems: 'center',
          gap: scaleSize(36),
          width: '100%',
        }}>
        <Pressable
          onPress={onSelectModel}
          style={{
            width: '100%',
            minHeight: scaleSize(50),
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
            }}>
            选择手机型号
          </Text>
        </Pressable>
      </View>
    </StandardBottomSheet>
  );
}
