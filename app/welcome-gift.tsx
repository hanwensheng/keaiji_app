import { ScrollView } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

export default function WelcomeGiftScreen() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 24 }}>
      <ThemedView style={{ gap: 16 }}>
        <ThemedText variant="title">新人礼包</ThemedText>
        <ThemedText selectable>
          这里是新人礼包详情页占位。后续可以接入优惠券详情、使用规则和跳转链路。
        </ThemedText>
      </ThemedView>
    </ScrollView>
  );
}
