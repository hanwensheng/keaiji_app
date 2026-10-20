import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

/** 共用的页面忙反馈；触摸由遮罩阻断，返回和异步取消由调用方事务管理。 */
export function DiyBusyOverlay({ visible, label = '正在生成预览图' }: { visible: boolean; label?: string }) {
  if (!visible) return null;
  return (
    <View style={styles.overlay} accessibilityViewIsModal accessibilityLiveRegion="polite">
      <ActivityIndicator color="#222222" />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 1000, elevation: 1000,
    backgroundColor: 'rgba(255,255,255,0.6)', alignItems: 'center', justifyContent: 'center' },
  label: { marginTop: 12, fontSize: 14, color: '#222222' },
});
