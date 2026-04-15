import { ScrollView } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

/**
 * 服务协议占位页。
 */
export default function ServiceAgreementScreen() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 24 }}>
      <ThemedView style={{ gap: 16 }}>
        <ThemedText variant="title">服务协议</ThemedText>
        <ThemedText selectable>
          这里是服务协议占位页。后续可替换为真实协议内容或 WebView 页面。
        </ThemedText>
      </ThemedView>
    </ScrollView>
  );
}
