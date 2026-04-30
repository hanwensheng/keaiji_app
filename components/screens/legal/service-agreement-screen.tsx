import { ScrollView } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

export function ServiceAgreementScreen() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 24 }}>
      <ThemedView style={{ gap: 16 }}>
        <ThemedText variant="title">服务协议</ThemedText>
        <ThemedText selectable>暂无服务协议内容</ThemedText>
      </ThemedView>
    </ScrollView>
  );
}
