import { useRouter } from 'expo-router';
import { Modal, Pressable, Text, View } from 'react-native';

type PrivacyConsentModalProps = {
  visible: boolean;
  onReject: () => void;
  onAccept: () => void;
  onOpenAgreement: () => void;
  onOpenPrivacy: () => void;
};

export function PrivacyConsentModal({
  visible,
  onReject,
  onAccept,
  onOpenAgreement,
  onOpenPrivacy,
}: PrivacyConsentModalProps) {
  const router = useRouter();

  return (
    <Modal animationType="fade" transparent visible={visible}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.45)',
          justifyContent: 'center',
          padding: 24,
        }}>
        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 18,
            paddingHorizontal: 18,
            paddingVertical: 24,
            gap: 18,
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: 20,
              fontWeight: '700',
              textAlign: 'center',
            }}>
            完爱记用户服务协议及隐私政策提示
          </Text>

          <View style={{ gap: 8 }}>
            <Text style={{ color: '#222222', fontSize: 15, lineHeight: 24 }}>
              感谢你对完爱记的信任！
            </Text>
            <Text style={{ color: '#222222', fontSize: 15, lineHeight: 24 }}>
              依据监管要求对你说明如下：
            </Text>
            <Text style={{ color: '#222222', fontSize: 15, lineHeight: 24 }}>
              1. 为向你提供 DIY 相关基础功能，我们会收集、使用必要的信息；
            </Text>
            <Text style={{ color: '#222222', fontSize: 15, lineHeight: 24 }}>
              2. 为保障你的账号与使用安全，你需要授权我们读取你的设备权限，你有权拒绝或取消授权，取消后将不影响你使用我们提供的其他服务；
            </Text>
            <Text style={{ color: '#222222', fontSize: 15, lineHeight: 24 }}>
              3. 为了正常识别手机设备，运营商网络，保证账号安全，我们需要获取手机/电话权限；
            </Text>
          </View>

          <Text style={{ color: '#555555', fontSize: 14, lineHeight: 22 }}>
            阅读完整版
            <Text
              style={{ color: '#3A6EF6' }}
              onPress={() => {
                onOpenAgreement();
                router.push('/service-agreement');
              }}>
              《服务协议》
            </Text>
            {' '}和{' '}
            <Text
              style={{ color: '#3A6EF6' }}
              onPress={() => {
                onOpenPrivacy();
                router.push('/privacy-policy');
              }}>
              《隐私政策》
            </Text>
            {' '}了解全部条款内容
          </Text>

          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Pressable
              onPress={onReject}
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 999,
                borderWidth: 1,
                borderColor: '#1F1F1F',
                paddingVertical: 12,
              }}>
              <Text style={{ color: '#1F1F1F', fontSize: 16, fontWeight: '500' }}>不同意</Text>
            </Pressable>

            <Pressable
              onPress={onAccept}
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 999,
                backgroundColor: '#1F1F1F',
                paddingVertical: 12,
              }}>
              <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '600' }}>同意</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
