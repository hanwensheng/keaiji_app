import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Image, Text, View } from 'react-native';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useLaunchGates } from '@/hooks/use-launch-gates';

/**
 * App 启动页。
 * 首次启动时承接隐私协议确认，确认后再进入首页开始创作。
 */
export function LaunchScreen() {
  const router = useRouter();
  const { height, scaleSize } = useDesignScale();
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
  const logoTopOffset = Math.max(scaleSize(276), height * 0.34);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        backgroundColor: '#FFFEF2',
      }}>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: logoTopOffset,
          alignItems: 'center',
        }}>
        <Image
          source={require('@/assets/desktop-icons/keaiji-logo-256.png')}
          resizeMode="contain"
          style={{
            width: scaleSize(110),
            height: scaleSize(110),
          }}
        />
        <Text
          style={{
            marginTop: scaleSize(18),
            color: '#111111',
            fontSize: scaleSize(17),
            lineHeight: scaleSize(24),
            fontWeight: '400',
          }}>
          壳爱记
        </Text>
      </View>

    </View>
  );
}
