import { Stack } from 'expo-router';

import { SelectCraftScreenContent } from '@/components/select/select-craft-screen';

/**
 * 带底部 tabbar 的选择工艺页面包装层。
 */
export default function SelectCraftTabScreen() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SelectCraftScreenContent />
    </>
  );
}
