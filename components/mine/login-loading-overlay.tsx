import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

export function LoginLoadingOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;

  return (
    <View
      accessibilityViewIsModal
      accessibilityRole="progressbar"
      accessibilityLabel="登录中，请稍候"
      style={styles.overlay}>
      <View style={styles.card}>
        <ActivityIndicator size="large" color="#FFFFFF" />
        <Text style={styles.label}>登录中，请稍候</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  card: {
    minWidth: 150,
    paddingHorizontal: 24,
    paddingVertical: 22,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(34, 34, 34, 0.92)',
  },
  label: { marginTop: 12, color: '#FFFFFF', fontSize: 14 },
});
