import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { MinePageShell, MinePrimaryButton, MineSecondaryButton } from '@/components/mine';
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

        <Text
          style={{
            marginTop: scaleSize(10),
            color: '#8A8A8A',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(20),
          }}>
          订单已提交，可在我的订单中查看进度
        </Text>

        <View
          style={{
            marginTop: scaleSize(128),
            width: '100%',
            gap: scaleSize(12),
          }}>
          <MinePrimaryButton label="查看订单" onPress={() => router.replace('/mine-orders')} />
          <MineSecondaryButton label="返回首页" onPress={() => router.replace('/home')} />
        </View>
      </View>
    </MinePageShell>
  );
}
