import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

/** 纹理生成期间覆盖工作区触摸，沿用页面的 previewing 状态，不另设锁或草稿。
 * 失败/后台/失焦均由预览事务释放；Android 系统返回由该事务的 BackHandler 消费。 */
export function WorkspacePreviewLock({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View style={styles.overlay} accessibilityViewIsModal accessibilityLiveRegion="polite">
      <ActivityIndicator color="#222222" />
      <Text style={styles.label}>正在生成预览图</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 1000, elevation: 1000,
    backgroundColor: 'rgba(255,255,255,0.6)', alignItems: 'center', justifyContent: 'center' },
  label: { marginTop: 12, fontSize: 14, color: '#222222' },
});
