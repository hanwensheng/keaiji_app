import { Stack } from 'expo-router';

import { SelectCraftScreenContent } from '@/components/select/select-craft-screen';

/**
 * 无底部 tabbar 的手机工艺中间页。
 */
export default function SelectCraftScreen() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SelectCraftScreenContent />
    </>
  );
}
