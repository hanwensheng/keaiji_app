import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

/**
 * 热门作品页占位。
 */
export default function HotWorksScreen() {
  return (
    <ThemedView style={styles.container}>
      <ThemedText variant="title">热门作品</ThemedText>
      <ThemedText style={styles.text}>这里是热门作品页入口，后续可以展示热榜、推荐作品和分类筛选。</ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
  },
  text: {
    fontSize: 16,
    lineHeight: 24,
  },
});
