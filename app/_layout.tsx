import { DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { Stack, router, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { useEffect, useState } from "react";
import { Text, TextInput, View, Pressable } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { initializeAuthSession, registerAuthInterceptorHandlers } from "@/api";
import { GlobalToastHost } from "@/components/ui/global-toast-host";
import { AppVersionUpdateHost } from "@/components/app-version/app-version-update-host";
import { BrandLogo } from "@/components/ui/brand-logo";
import { NetworkFloatingMonitor } from "@/components/ui/network-floating-monitor";
import { getLatestLoginReturnTo } from "@/features/account/login-return-to";
import { initializeAccountDraftSession, endAccountSession } from "@/features/account/repository";
import { useAppResetSignal } from "@/features/app-cache";
import { installRouterNavigationGuard } from "@/features/navigation/router-navigation-guard";

installRouterNavigationGuard();

if (__DEV__) {
  require("../utils/reactotron");
}

export const unstable_settings = {
  anchor: "(tabs)",
};

type FontScalingComponent = {
  defaultProps?: {
    allowFontScaling?: boolean;
    maxFontSizeMultiplier?: number;
  };
};

function disableFontScaling(Component: FontScalingComponent) {
  Component.defaultProps = {
    ...(Component.defaultProps ?? {}),
    allowFontScaling: false,
    maxFontSizeMultiplier: 1,
  };
}

disableFontScaling(Text as FontScalingComponent);
disableFontScaling(TextInput as FontScalingComponent);

/**
 * 应用根布局。
 * 负责挂载主题、状态栏以及全局路由栈。
 */
export default function RootLayout() {
  const pathname = usePathname();
  const appResetVersion = useAppResetSignal();
  const [authInitializationError, setAuthInitializationError] = useState(false);
  const [authInitializationAttempt, setAuthInitializationAttempt] = useState(0);
  const [isAuthSessionReady, setIsAuthSessionReady] = useState(false);
  const [fontsLoaded, fontLoadError] = useFonts({
    "SmileySans-Oblique": require("@/assets/fonts/diy-commercial/SmileySans-Oblique.ttf"),
    "SourceHanSansSC-Regular": require("@/assets/fonts/diy-commercial/SourceHanSansSC-Regular.otf"),
    "SourceHanSansSC-Bold": require("@/assets/fonts/diy-commercial/SourceHanSansSC-Bold.otf"),
    "AlibabaPuHuiTi-Regular": require("@/assets/fonts/diy-commercial/AlibabaPuHuiTi-Regular.ttf"),
    "AlibabaPuHuiTi-SemiBold": require("@/assets/fonts/diy-commercial/AlibabaPuHuiTi-SemiBold.ttf"),
    AlimamaDaoLiTi: require("@/assets/fonts/diy-commercial/AlimamaDaoLiTi.ttf"),
    "AlimamaDongFangDaKai-Regular": require("@/assets/fonts/diy-commercial/AlimamaDongFangDaKai-Regular.ttf"),
    "AlimamaShuHeiTi-Bold": require("@/assets/fonts/diy-commercial/AlimamaShuHeiTi-Bold.ttf"),
    "DingTalk-JinBuTi": require("@/assets/fonts/diy-commercial/DingTalk-JinBuTi.ttf"),
  });

  useEffect(() => {
    let active = true;
    setAuthInitializationError(false);

    void initializeAuthSession().then(initializeAccountDraftSession).then(() => {
      if (active) {
        registerAuthInterceptorHandlers({
          async onAuthExpired() {
            const returnTo = getLatestLoginReturnTo();
            await endAccountSession();
            if (/^\/(home|hot|select-device-model|select-effect|select-material)(\?|$)/.test(returnTo)) {
              router.dismissAll();
              router.replace('/home');
              return;
            }
            router.replace({
              pathname: "/mine-login",
              params: {
                returnTo,
              },
            });
          },
        });
        setIsAuthSessionReady(true);
      }
    }).catch(() => {
      if (active) setAuthInitializationError(true);
    });

    return () => {
      active = false;
    };
  }, [authInitializationAttempt]);

  if (!isAuthSessionReady || (!fontsLoaded && !fontLoadError)) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style="dark" translucent backgroundColor="transparent" />
        <KeyboardProvider>
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#FFFDE5",
            }}
          >
            <BrandLogo size={110} />
            {authInitializationError && (
              <Pressable onPress={() => setAuthInitializationAttempt(value => value + 1)} style={{ padding: 20 }}>
                <Text>账号草稿加载失败，点击重试</Text>
              </Pressable>
            )}
            <Text
              style={{
                marginTop: 20,
                color: "#000000",
                fontSize: 16,
                fontWeight: "400",
              }}
            >
              刻爱记
            </Text>
          </View>
        </KeyboardProvider>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <ThemeProvider value={DefaultTheme}>
          <Stack
            key={appResetVersion}
            screenOptions={{
              headerShown: false,
              gestureEnabled: true,
            }}
          >
            <Stack.Screen
              name="index"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="(tabs)"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="select-device-model"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="select-effect"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="design-preview"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="effect-model-preview"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="material-model-preview"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="select-material"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="my-design-detail"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="hot-work-detail"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="diy-editor"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="diy-image-crop"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="missing-device-model"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="missing-device-model-success"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-login"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="mine-phone-login"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="mine-login-code"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="mine-settings"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-account-security"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-system-permissions"
              options={{ headerShown: false }}
            />
            <Stack.Screen name="mine-about" options={{ headerShown: false }} />
            <Stack.Screen name="mine-faq" options={{ headerShown: false }} />
            <Stack.Screen
              name="mine-help-feedback"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-invite-friends"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-service-allowance"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-coupons"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-addresses"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-address-create"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-address-edit"
              options={{ headerShown: false }}
            />
            <Stack.Screen name="mine-orders" options={{ headerShown: false }} />
            <Stack.Screen name="cutout-recharge-records" options={{ headerShown: false }} />
            <Stack.Screen
              name="order-confirm"
              options={{ headerShown: false, gestureEnabled: true }}
            />
            <Stack.Screen
              name="order-detail"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="order-review"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="order-success"
              options={{ headerShown: false, gestureEnabled: true }}
            />
            <Stack.Screen
              name="mine-set-phone-verify"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-set-phone"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="mine-account-deletion"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="service-agreement"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="privacy-policy"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="account-deletion-agreement"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="carrier-auth-agreements"
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="legal-webview"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="welcome-gift"
              options={{ headerShown: false }}
            />
          </Stack>
          <StatusBar
            style={
              pathname === "/select-effect" ||
              pathname === "/effect-model-preview" ||
              pathname === "/material-model-preview" ||
              pathname === "/design-preview" ||
              pathname === "/my-design-detail"
                ? "light"
                : "dark"
            }
            translucent
            backgroundColor="transparent"
          />
          <GlobalToastHost />
          <AppVersionUpdateHost />
          {/* <NetworkFloatingMonitor /> */}
          </ThemeProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
