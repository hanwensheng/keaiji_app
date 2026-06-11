import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Image, Text, View } from 'react-native';

import { useLaunchGates } from '@/hooks/use-launch-gates';

/**
 * App 启动页。
 * 作为系统 splash 与 home 路由之间的无感衔接帧。
 *
 * 视觉对齐原则：
 * - 背景色与 app.json 中 expo-splash-screen 的 backgroundColor 严格一致。
 * - logo 居中、尺寸严格等于 splash imageWidth（200dp），位置与 splash 完全重合，
 *   避免 "splash 大 logo → launch 小 logo → home" 的缩放跳变。
 * - 设计稿要求保留的 "壳爱记" 文字使用绝对定位放在 logo 下方，不挤占 logo
 *   的中心位置，所以从 splash 切换过来时 logo 不会"上移"产生二次跳动。
 */
const LAUNCH_SPLASH_IMAGE_SIZE = 200;
const LAUNCH_BRAND_TEXT = '壳爱记';
const LAUNCH_BRAND_TEXT_OFFSET = 24;

export function LaunchScreen() {
  const router = useRouter();
  const { isReady } = useLaunchGates();

  useFocusEffect(
    useCallback(() => {
      return undefined;
    }, [])
  );

  useEffect(() => {
    if (isReady) {
      router.replace('/home');
    }
  }, [isReady, router]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FFFFFF',
      }}>
      <Image
        source={require('@/assets/desktop-icons/keaiji-logo-256.png')}
        resizeMode="contain"
        style={{
          width: LAUNCH_SPLASH_IMAGE_SIZE,
          height: LAUNCH_SPLASH_IMAGE_SIZE,
        }}
      />
      <Text
        style={{
          position: 'absolute',
          top: '50%',
          marginTop: LAUNCH_SPLASH_IMAGE_SIZE / 2 + LAUNCH_BRAND_TEXT_OFFSET,
          color: '#222222',
          fontSize: 22,
          lineHeight: 26,
          fontWeight: '600',
          letterSpacing: 2,
        }}>
        {LAUNCH_BRAND_TEXT}
      </Text>
    </View>
  );
}
