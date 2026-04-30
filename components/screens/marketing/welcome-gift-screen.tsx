import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import { useDesignScale } from '@/hooks/use-design-scale';

export function WelcomeGiftScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();

  return (
    <MinePageShell
      title="新人礼包"
      onBack={() => router.back()}
      backgroundColor="#FFFFFF"
      bodyPaddingTop={12}
      contentContainerStyle={{
        paddingBottom: scaleSize(36),
      }}>
      <View
        style={{
          minHeight: scaleSize(220),
          borderRadius: scaleSize(20),
          backgroundColor: '#F7F7F7',
          paddingHorizontal: scaleSize(18),
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text
          style={{
            color: '#999999',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(20),
          }}>
          暂无礼包数据
        </Text>
      </View>
    </MinePageShell>
  );
}
