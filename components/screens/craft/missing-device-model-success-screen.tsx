import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { BackHandler, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useDesignScale } from '@/hooks/use-design-scale';

/**
 * 登记成功页面中的成功图标。
 */
function SuccessIcon({ scaleSize }: { scaleSize: (value: number) => number }) {
  return (
    <View
      style={{
        width: scaleSize(60),
        height: scaleSize(60),
        borderRadius: 999,
        backgroundColor: '#222222',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <View
        style={{
          width: scaleSize(42),
          height: scaleSize(50),
          borderRadius: scaleSize(8),
          backgroundColor: '#FFFFFF',
          paddingTop: scaleSize(9),
          paddingHorizontal: scaleSize(8),
          position: 'relative',
          overflow: 'hidden',
        }}>
        <View
          style={{
            width: scaleSize(22),
            height: scaleSize(4),
            borderRadius: 999,
            backgroundColor: '#2D2F34',
          }}
        />
        <View
          style={{
            width: scaleSize(22),
            height: scaleSize(4),
            borderRadius: 999,
            backgroundColor: '#2D2F34',
            marginTop: scaleSize(4),
          }}
        />
        <View
          style={{
            width: scaleSize(14),
            height: scaleSize(4),
            borderRadius: 999,
            backgroundColor: '#2D2F34',
            marginTop: scaleSize(4),
          }}
        />

        <View
          style={{
            position: 'absolute',
            right: scaleSize(5),
            bottom: scaleSize(6),
          }}>
          <Svg width={scaleSize(18)} height={scaleSize(14)} viewBox="0 0 18 14" fill="none">
            <Path
              d="M1.5 7.4L6.5 12.4L16.5 2.4"
              stroke="#222222"
              strokeWidth={2.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      </View>
    </View>
  );
}

/**
 * 缺少机型登记成功页。
 */
export function MissingDeviceModelSuccessScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const goHome = useCallback(() => {
    router.replace('/home');
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        goHome();
        return true;
      });

      return () => {
        subscription.remove();
      };
    }, [goHome])
  );

  return (
    <View
        style={{
          flex: 1,
          backgroundColor: '#F7F7F7',
          paddingTop: insets.top,
        }}>
        <View
          style={{
            height: scaleSize(44),
            flexDirection: 'row',
            alignItems: 'center',
            paddingLeft: scaleSize(12),
            paddingRight: scaleSize(16),
          }}>
          <Pressable
            accessibilityRole="button"
            onPress={goHome}
            style={{
              width: scaleSize(24),
              height: scaleSize(24),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Svg width={scaleSize(24)} height={scaleSize(24)} viewBox="0 0 24 24" fill="none">
              <Path
                d="M15 4L7 12L15 20"
                stroke="#222222"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>
        </View>

        <View
          style={{
            flex: 1,
            alignItems: 'center',
            paddingHorizontal: scaleSize(20),
          }}>
          <View
            style={{
              marginTop: scaleSize(48),
              alignItems: 'center',
            }}>
            <SuccessIcon scaleSize={scaleSize} />

            <Text
              style={{
                marginTop: scaleSize(48),
                color: '#15171E',
                fontSize: scaleSize(20),
                lineHeight: scaleSize(20),
                fontWeight: '500',
                textAlign: 'center',
              }}>
              登记成功
            </Text>

            <Text
              style={{
                marginTop: scaleSize(24),
                width: scaleSize(295),
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(24),
                fontWeight: '400',
                textAlign: 'center',
              }}>
              您的请求我们已经收到，后续结果会通过短信或App通知告知您！
            </Text>
          </View>

          <Pressable
            onPress={goHome}
            style={{
              width: '100%',
              minHeight: scaleSize(50),
              marginTop: scaleSize(86),
              borderRadius: 999,
              borderWidth: 1,
              borderColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: scaleSize(16),
              paddingVertical: scaleSize(12),
              backgroundColor: '#FFFFFF',
            }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(20),
                fontWeight: '500',
              }}>
              返回首页
            </Text>
          </Pressable>
        </View>
      </View>
  );
}
