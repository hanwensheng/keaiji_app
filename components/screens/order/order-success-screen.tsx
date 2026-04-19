import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import { OrderSuccessIcon } from '@/components/order';
import { useDesignScale } from '@/hooks/use-design-scale';

export function OrderSuccessScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();

  return (
    <MinePageShell
      title=""
      onBack={() => router.replace('/home')}
      backgroundColor="#FFFFFF"
      bodyPaddingTop={40}
      showBack
      scrollable={false}>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
        }}>
        <View style={{ marginTop: scaleSize(36) }}>
          <OrderSuccessIcon size={scaleSize(72)} />
        </View>

        <Text
          style={{
            marginTop: scaleSize(22),
            color: '#222222',
            fontSize: scaleSize(22),
            lineHeight: scaleSize(28),
            fontWeight: '700',
          }}>
          下单成功
        </Text>

        <View
          style={{
            marginTop: scaleSize(146),
            width: '100%',
          }}>
          <Pressable
            onPress={() => router.replace('/home')}
            style={{
              width: '100%',
              height: scaleSize(48),
              borderRadius: 999,
              borderWidth: 1,
              borderColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(18),
                lineHeight: scaleSize(22),
                fontWeight: '500',
              }}>
              返回首页
            </Text>
          </Pressable>
        </View>
      </View>
    </MinePageShell>
  );
}
