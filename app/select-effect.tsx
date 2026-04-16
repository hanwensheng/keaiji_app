import { Stack } from 'expo-router';

import { SelectEffectScreenContent } from '@/components/select/select-effect-screen';

/**
 * 无底部 tabbar 的选择效果页面。
 */
export default function SelectEffectScreen() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SelectEffectScreenContent />
    </>
  );
}
