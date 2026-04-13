import { useRouter } from 'expo-router';
import { Modal, Pressable, Text, View } from 'react-native';

type WelcomeGiftModalProps = {
  visible: boolean;
  onDismiss: () => void;
  onUse: () => void;
};

export function WelcomeGiftModal({
  visible,
  onDismiss,
  onUse,
}: WelcomeGiftModalProps) {
  const router = useRouter();

  return (
    <Modal animationType="fade" transparent visible={visible}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.35)',
          justifyContent: 'center',
          padding: 24,
        }}>
        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 22,
            overflow: 'hidden',
          }}>
          <View
            style={{
              height: 168,
              backgroundColor: '#F7F1EA',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ fontSize: 66 }}>🎉</Text>
          </View>

          <View style={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 22, gap: 16 }}>
            <View
              style={{
                borderRadius: 16,
                backgroundColor: '#FFF6F6',
                borderWidth: 1,
                borderColor: '#F4D8D8',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                padding: 14,
              }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ color: '#FF2C2C', fontSize: 32, fontWeight: '700' }}>¥50</Text>
                <Text style={{ color: '#FF3B30', fontSize: 13 }}>新人券</Text>
              </View>

              <View style={{ flex: 2, gap: 6 }}>
                <Text style={{ color: '#222222', fontSize: 18, fontWeight: '700' }}>恭喜获得新人礼包</Text>
                <Text style={{ color: '#777777', fontSize: 13 }}>无使用门槛</Text>
                <Text style={{ color: '#FF3B30', fontSize: 14, fontWeight: '600' }}>23:59:59 后过期</Text>
              </View>

              <Pressable
                onPress={() => {
                  onUse();
                  router.push('/welcome-gift');
                }}
                style={{
                  backgroundColor: '#FF2C2C',
                  borderRadius: 8,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                }}>
                <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '600' }}>使用</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => {
                onUse();
                router.push('/welcome-gift');
              }}
              style={{
                backgroundColor: '#111111',
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 14,
              }}>
              <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '600' }}>立即使用</Text>
            </Pressable>

            <Pressable
              onPress={onDismiss}
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 4,
              }}>
              <Text style={{ color: '#8A8A8A', fontSize: 15 }}>随便看看</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
