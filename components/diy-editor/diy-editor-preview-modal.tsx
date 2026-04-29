import { Modal, Image, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyBackIcon } from './diy-editor-icons';

type DiyEditorPreviewModalProps = {
  /** 是否显示预览。 */
  visible: boolean;
  /** 预览图 URI。 */
  imageUri?: string;
  /** 关闭时触发。 */
  onClose: () => void;
};

/**
 * DIY 成图预览层。
 */
export function DiyEditorPreviewModal({
  visible,
  imageUri,
  onClose,
}: DiyEditorPreviewModalProps) {
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen">
      <View style={{ flex: 1, backgroundColor: '#111111' }}>
        <View
          style={{
            paddingTop: insets.top + scaleSize(2),
            paddingHorizontal: scaleSize(16),
            paddingBottom: scaleSize(8),
            flexDirection: 'row',
            alignItems: 'center',
          }}>
          <Pressable onPress={onClose} style={{ width: scaleSize(24), height: scaleSize(24) }}>
            <DiyBackIcon size={scaleSize(24)} color="#FFFFFF" />
          </Pressable>
          <Text
            style={{
              marginLeft: scaleSize(12),
              color: '#FFFFFF',
              fontSize: scaleSize(18),
              lineHeight: scaleSize(24),
              fontWeight: '700',
            }}>
            成图预览
          </Text>
        </View>

        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'flex-start',
            paddingHorizontal: scaleSize(20),
            paddingTop: scaleSize(8),
          }}>
          {imageUri ? (
            <Image
              source={{ uri: imageUri }}
              resizeMode="contain"
              style={{ width: '100%', height: '92%' }}
            />
          ) : (
            <View
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14) }}>暂无可预览内容</Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}
