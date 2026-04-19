import { Modal, Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

type PrivacyConsentModalProps = {
  visible: boolean;
  onReject: () => void;
  onAccept: () => void;
  onOpenAgreement: () => void;
  onOpenPrivacy: () => void;
};

/**
 * 首次启动时展示的隐私协议确认弹窗。
 * 样式按 Figma 导出稿还原，保持首页协议提示的视觉一致性。
 */
export function PrivacyConsentModal({
  visible,
  onReject,
  onAccept,
  onOpenAgreement,
  onOpenPrivacy,
}: PrivacyConsentModalProps) {
  const { scaleSize } = useDesignScale();

  return (
    <Modal
      animationType="fade"
      hardwareAccelerated
      onRequestClose={onReject}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible={visible}>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(0, 0, 0, 0.61)',
          paddingHorizontal: scaleSize(24),
        }}>
        <View
          style={{
            width: scaleSize(306),
            minHeight: scaleSize(514),
            borderRadius: scaleSize(6),
            backgroundColor: '#FFFFFF',
            paddingTop: scaleSize(45),
            paddingBottom: scaleSize(31),
            paddingHorizontal: scaleSize(23),
          }}>
          <Text
            style={{
              width: scaleSize(259),
              alignSelf: 'center',
              color: '#222222',
              fontSize: scaleSize(16),
              fontWeight: '600',
              lineHeight: scaleSize(22),
              textAlign: 'center',
            }}>
            壳爱记用户服务协议及隐私政策提示
          </Text>

          <Text
            style={{
              marginTop: scaleSize(36),
              width: scaleSize(257),
              color: '#222222',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(22),
            }}>
            感谢你对壳爱记的信任！{'\n'}
            依据监管要求特向你说明如下：{'\n'}
            1、为向你提供DIY相关基本功能，我们会收集、使用必要的信息；{'\n'}
            2、为保障你的账号与使用安全，你需要授权我们获取你的设备权限，你有权拒绝或取消授权，取消后将不影响你使用我们提供的其他服务；{'\n'}
            3、为了正常识别手机设备，运营商网络，保证账号安全，我们需要获取手机/电话权限；
          </Text>

          <Text
            style={{
              marginTop: scaleSize(37),
              width: scaleSize(252),
              color: '#222222',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(22),
            }}>
            阅读完整版
            <Text
              style={{ color: '#1206F3' }}
              onPress={onOpenAgreement}>
              《服务协议》
            </Text>
            和
            <Text
              style={{ color: '#1307FF' }}
              onPress={onOpenPrivacy}>
              《隐私政策》
            </Text>
            了解全部条款内容
          </Text>

          <View
            style={{
              marginTop: scaleSize(31),
              flexDirection: 'row',
              justifyContent: 'space-between',
            }}>
            <Pressable
              onPress={onReject}
              style={{
                width: scaleSize(90),
                height: scaleSize(43),
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: scaleSize(999),
                borderWidth: 1,
                borderColor: '#222222',
                backgroundColor: '#FFFFFF',
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(16),
                  fontWeight: '500',
                }}>
                不同意
              </Text>
            </Pressable>

            <Pressable
              onPress={onAccept}
              style={{
                width: scaleSize(90),
                height: scaleSize(43),
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: scaleSize(999),
                backgroundColor: '#222222',
              }}>
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: scaleSize(16),
                  fontWeight: '500',
                }}>
                同意
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
