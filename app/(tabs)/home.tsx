import { View } from 'react-native';

import { SelectCraftScreen } from '@/components/screens';

/**
 * 带底部 tabbar 的首页与手机工艺中间页。
 */
export default function HomeTabScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <SelectCraftScreen />
    </View>
  );
}
