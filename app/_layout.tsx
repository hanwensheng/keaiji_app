import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useColorScheme } from '@/hooks/use-color-scheme';

export const unstable_settings = {
  anchor: '(tabs)',
};

/**
 * 应用根布局。
 * 负责挂载主题、状态栏以及全局路由栈。
 */
export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="select-device-model" options={{ headerShown: false }} />
          <Stack.Screen name="select-effect" options={{ headerShown: false }} />
          <Stack.Screen name="select-material" options={{ headerShown: false }} />
          <Stack.Screen name="my-design-detail" options={{ headerShown: false }} />
          <Stack.Screen name="diy-editor" options={{ headerShown: false }} />
          <Stack.Screen name="diy-image-crop" options={{ headerShown: false }} />
          <Stack.Screen name="missing-device-model" options={{ headerShown: false }} />
          <Stack.Screen name="missing-device-model-success" options={{ headerShown: false }} />
          <Stack.Screen name="service-agreement" options={{ title: '服务协议' }} />
          <Stack.Screen name="privacy-policy" options={{ title: '隐私政策' }} />
          <Stack.Screen name="welcome-gift" options={{ title: '新人礼包' }} />
        </Stack>
        <StatusBar style="auto" />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
