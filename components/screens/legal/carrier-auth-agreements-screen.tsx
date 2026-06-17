import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { MineCard, MinePageShell } from '@/components/mine';
import { resolveCurrentCarrierAuthAgreement } from '@/features/account/one-tap-client';
import { useDesignScale } from '@/hooks/use-design-scale';

export function CarrierAuthAgreementsScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const [isResolving, setIsResolving] = useState(true);

  const resolveAndOpenAgreement = useCallback(async () => {
    setIsResolving(true);
    const agreement = await resolveCurrentCarrierAuthAgreement({ force: true });

    if (agreement) {
      router.replace({
        pathname: '/legal-webview',
        params: {
          title: agreement.title,
          url: agreement.url,
        },
      });
      return;
    }

    setIsResolving(false);
  }, [router]);

  useEffect(() => {
    void resolveAndOpenAgreement();
  }, [resolveAndOpenAgreement]);

  return (
    <MinePageShell title="运营商认证服务条款" onBack={() => router.back()} bodyPaddingTop={14}>
      <MineCard
        style={{
          paddingTop: scaleSize(16),
          paddingBottom: scaleSize(18),
        }}>
        <Text
          style={{
            color: '#555555',
            fontSize: scaleSize(13),
            lineHeight: scaleSize(20),
          }}>
          {isResolving
            ? '正在识别当前用于认证的运营商...'
            : '暂未识别到当前运营商。请确认设备已插卡并开启蜂窝数据网络后重试。'}
        </Text>

        {!isResolving ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void resolveAndOpenAgreement();
            }}
            style={{
              marginTop: scaleSize(18),
              height: scaleSize(44),
              borderRadius: scaleSize(999),
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(20),
                fontWeight: '500',
              }}>
              重新识别
            </Text>
          </Pressable>
        ) : null}
      </MineCard>
    </MinePageShell>
  );
}
