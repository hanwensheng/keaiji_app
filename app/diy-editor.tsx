import { Stack } from 'expo-router';

import { DiyEditorScreen } from '@/components/diy-editor/diy-editor-screen';

/**
 * DIY 图片编辑器页面。
 * 该页面是手机工艺流程中的第三步正式编辑区，不展示 tabbar。
 */
export default function DiyEditorRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <DiyEditorScreen />
    </>
  );
}
