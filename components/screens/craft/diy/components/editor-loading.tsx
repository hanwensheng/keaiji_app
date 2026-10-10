import { Text, View } from 'react-native';

/** 沿用旧入口的加载文案、颜色与布局。 */
export function EditorLoading() {
  return (
    <View style={{ flex: 1, backgroundColor: '#F2F2F2', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#222222', fontSize: 14 }}>正在加载 DIY 编辑器...</Text>
    </View>
  );
}
