import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

/**
 * 我的页面占位。
 */
export default function MineScreen() {
  return (
    <ThemedView style={styles.container}>
      <ThemedText variant="title">我的</ThemedText>
      <ThemedText style={styles.text}>这里是个人中心页入口，后续可以放用户信息、作品管理和设置项。</ThemedText>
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
