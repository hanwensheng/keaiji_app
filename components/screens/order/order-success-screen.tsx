import { usePreventRemove } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import { OrderSuccessIcon } from '@/components/order';
import { useDesignScale } from '@/hooks/use-design-scale';

export function OrderSuccessScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const [allowRemove, setAllowRemove] = useState(false);
  const returningRef = useRef(false);

  const goBackToMyDesigns = () => {
    if (returningRef.current) {
      return;
    }

    returningRef.current = true;
    setAllowRemove(true);
    requestAnimationFrame(() => {
      router.replace({
        pathname: '/home',
        params: { tab: 'my-designs', draftId: undefined, model: undefined,
          brand: undefined, preserveSubmittedDraft: undefined, submitOnReady: undefined },
      });
    });
  };

  // A native edge swipe normally pops to the stale underlying home instance.
  // Route it through the same replace path as the visible back controls.
  usePreventRemove(!allowRemove, () => {
    goBackToMyDesigns();
  });

  return (
    <MinePageShell
      title=""
      onBack={goBackToMyDesigns}
      backgroundColor="#FFFFFF"
      bodyPaddingTop={34}
      showBack
      scrollable={false}>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
        }}>
        <View style={{ marginTop: scaleSize(20) }}>
          <OrderSuccessIcon size={scaleSize(60)} />
        </View>

        <Text
          style={{
            marginTop: scaleSize(46),
            color: '#222222',
            fontSize: scaleSize(20),
            fontWeight: '700',
          }}>
          下单成功
        </Text>

        <View
          style={{
            marginTop: scaleSize(126),
            width: '100%',
          }}>
          <Pressable
            accessibilityRole="button"
            onPress={goBackToMyDesigns}
            style={{
              width: '100%',
              height: scaleSize(49),
              borderRadius: 999,
              borderWidth: 1,
              borderColor: '#222222',
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(16),
                fontWeight: '600',
              }}>
              返回首页
            </Text>
          </Pressable>
        </View>
      </View>
    </MinePageShell>
  );
}
