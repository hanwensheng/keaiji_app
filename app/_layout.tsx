import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { useColorScheme } from '@/hooks/use-color-scheme';

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="service-agreement" options={{ title: '服务协议' }} />
        <Stack.Screen name="privacy-policy" options={{ title: '隐私政策' }} />
        <Stack.Screen name="welcome-gift" options={{ title: '新人礼包' }} />
      </Stack>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}
