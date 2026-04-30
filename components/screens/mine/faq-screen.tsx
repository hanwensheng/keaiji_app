import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import { useDesignScale } from '@/hooks/use-design-scale';

export function FaqScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();

  return (
    <MinePageShell title="常见问题" onBack={() => router.back()}>
      <View
        style={{
          paddingVertical: scaleSize(36),
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text
          style={{
            color: '#999999',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(20),
          }}>
          暂无常见问题
        </Text>
      </View>
    </MinePageShell>
  );
}
