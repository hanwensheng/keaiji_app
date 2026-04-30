import { ScrollView } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

export function PrivacyPolicyScreen() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 24 }}>
      <ThemedView style={{ gap: 16 }}>
        <ThemedText variant="title">隐私政策</ThemedText>
        <ThemedText selectable>暂无隐私政策内容</ThemedText>
      </ThemedView>
    </ScrollView>
  );
}
