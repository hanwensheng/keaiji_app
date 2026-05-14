import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PhoneCaseDesignPreview } from '@/components/phone-case';
import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyBackIcon } from './diy-editor-icons';

type DiyEditorPreviewModalProps = {
  /** 是否显示预览。 */
  visible: boolean;
  /** 预览图 URI。 */
  imageUri?: string;
  /** 3D 模型地址。 */
  modelUrl?: string;
  /** 3D base Mesh 手机背图贴图。 */
  baseTextureUri?: string;
  /** 3D background Mesh 贴图。 */
  backgroundTextureUri?: string;
  /** 3D foreground Mesh 贴图。 */
  foregroundTextureUri?: string;
  /** 遮罩图。 */
  maskTextureUri?: string;
  /** 是否允许模型 Z 轴旋转。 */
  allowZRotation?: boolean;
  /** 关闭时触发。 */
  onClose: () => void;
};

/**
 * DIY 成图预览层。
 */
export function DiyEditorPreviewModal({
  visible,
  imageUri,
  modelUrl,
  baseTextureUri,
  backgroundTextureUri,
  foregroundTextureUri,
  maskTextureUri,
  allowZRotation = false,
  onClose,
}: DiyEditorPreviewModalProps) {
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen">
      <View style={{ flex: 1, backgroundColor: '#111111' }}>
        <View
          style={{
            paddingTop: insets.top,
            paddingHorizontal: scaleSize(16),
            backgroundColor: '#111111',
          }}>
          <View
            style={{
              height: scaleSize(44),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={onClose}
              style={{
                width: scaleSize(36),
                height: scaleSize(36),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <DiyBackIcon size={scaleSize(24)} color="#FFFFFF" />
            </Pressable>

            <View style={{ flex: 1, paddingHorizontal: scaleSize(12) }}>
              <Text
                numberOfLines={1}
                style={{
                  color: '#FFFFFF',
                  fontSize: scaleSize(16),
                  lineHeight: scaleSize(20),
                  fontWeight: '600',
                  textAlign: 'center',
                }}>
                成图预览
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  marginTop: scaleSize(2),
                  color: 'rgba(255,255,255,0.64)',
                  fontSize: scaleSize(11),
                  lineHeight: scaleSize(14),
                  textAlign: 'center',
                }}>
                检查位置、清晰度和边缘效果
              </Text>
            </View>

            <View style={{ width: scaleSize(36), height: scaleSize(36) }} />
          </View>
        </View>

        <View
          style={{
            flex: 1,
            paddingHorizontal: scaleSize(10),
            paddingTop: scaleSize(10),
            paddingBottom: Math.max(insets.bottom, scaleSize(8)),
          }}>
          <View
            style={{
              flex: 1,
              borderRadius: scaleSize(18),
              backgroundColor: '#101010',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}>
            <PhoneCaseDesignPreview
              modelUrl={modelUrl}
              baseTextureUri={baseTextureUri}
              backgroundTextureUri={backgroundTextureUri}
              foregroundTextureUri={foregroundTextureUri}
              maskTextureUri={maskTextureUri}
              fallbackImageUri={imageUri}
              allowZRotation={allowZRotation}
              style={{
                width: '100%',
                height: '100%',
                backgroundColor: '#101010',
              }}
              imageStyle={{
                width: '94%',
                height: '94%',
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
