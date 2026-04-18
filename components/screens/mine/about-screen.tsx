import { useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';

import { MinePageShell, MinePrimaryButton, MineSecondaryButton, MINE_LOGO_SOURCE } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 关于我们页。
 */
export function AboutScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const version = '1.2.3';

  return (
    <>
      <MinePageShell title="关于我们" onBack={() => router.back()} scrollable={false}>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            paddingTop: scaleSize(70),
          }}>
          <Image
            source={MINE_LOGO_SOURCE}
            style={{
              width: scaleSize(78),
              height: scaleSize(78),
              borderRadius: scaleSize(24),
            }}
            resizeMode="contain"
          />

          <Text
            style={{
              marginTop: scaleSize(18),
              color: '#222222',
              fontSize: scaleSize(32),
              lineHeight: scaleSize(38),
              fontWeight: '700',
            }}>
            壳爱记
          </Text>

          <Text
            style={{
              marginTop: scaleSize(8),
              color: '#666666',
              fontSize: scaleSize(18),
              lineHeight: scaleSize(24),
            }}>
            v.{version}
          </Text>

          <View
            style={{
              width: '100%',
              marginTop: scaleSize(58),
              gap: scaleSize(16),
              alignItems: 'center',
            }}>
            <MinePrimaryButton
              label="检查更新"
              onPress={() => showToast('当前已经是最新版本')}
              style={{ width: scaleSize(236), height: scaleSize(44) }}
            />
            <MineSecondaryButton
              label="吐个槽"
              onPress={() => router.push('/mine-help-feedback')}
              style={{ width: scaleSize(204), height: scaleSize(42) }}
            />
          </View>

          <View
            style={{
              marginTop: 'auto',
              paddingBottom: scaleSize(18),
              alignItems: 'center',
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Pressable onPress={() => router.push('/service-agreement')}>
                <Text
                  style={{
                    color: '#8A8A8A',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(18),
                  }}>
                  用户协议
                </Text>
              </Pressable>
              <Text style={{ marginHorizontal: scaleSize(12), color: '#C8C8C8' }}>|</Text>
              <Pressable onPress={() => router.push('/privacy-policy')}>
                <Text
                  style={{
                    color: '#8A8A8A',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(18),
                  }}>
                  隐私政策
                </Text>
              </Pressable>
              <Text style={{ marginHorizontal: scaleSize(12), color: '#C8C8C8' }}>|</Text>
              <Text
                style={{
                  color: '#8A8A8A',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(18),
                }}>
                B2-20090059-1624A
              </Text>
            </View>

            <Text
              style={{
                marginTop: scaleSize(12),
                color: '#B0B0B0',
                fontSize: scaleSize(12),
                lineHeight: scaleSize(18),
                textAlign: 'center',
              }}>
              Copyright @2018 - 2026 KeAiJi Inc.{'\n'}All Rights Reserved.
            </Text>
          </View>
        </View>
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
