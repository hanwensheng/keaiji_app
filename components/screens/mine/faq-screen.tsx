import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import { loadGeneralSetting } from '@/features/general-setting';
import { useDesignScale } from '@/hooks/use-design-scale';

export function FaqScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const [faqText, setFaqText] = useState('');

  useEffect(() => {
    let cancelled = false;

    void loadGeneralSetting()
      .then((setting) => {
        if (!cancelled) {
          setFaqText(setting.askedQuestions ?? '');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFaqText('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <MinePageShell title="常见问题" onBack={() => router.back()}>
      {faqText ? (
        <Text
          selectable
          style={{
            color: '#666666',
            fontSize: scaleSize(13),
            lineHeight: scaleSize(21),
          }}>
          {faqText}
        </Text>
      ) : (
        <View
          style={{
            paddingVertical: scaleSize(36),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#999999',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}>
            暂无常见问题
          </Text>
        </View>
      )}
    </MinePageShell>
  );
}
