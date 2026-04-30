import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignScale } from '@/hooks/use-design-scale';

const HOT_TOP_GAP = 8;
const HOT_TAB_HEIGHT = 48;

export function HotWorksScreen() {
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const shellTopBase = insets.top + scaleSize(HOT_TOP_GAP);
  const topPanelHeight = shellTopBase + scaleSize(HOT_TAB_HEIGHT);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#FFFFFF',
      }}>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: topPanelHeight,
          backgroundColor: '#FFFFFF',
          zIndex: 2,
        }}
      />

      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: shellTopBase,
          height: scaleSize(HOT_TAB_HEIGHT),
          paddingHorizontal: scaleSize(20),
          justifyContent: 'center',
          zIndex: 3,
        }}>
        <Text
          style={{
            color: '#15171E',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(24),
            fontWeight: '600',
          }}>
          热门作品
        </Text>
      </View>

      <View
        style={{
          flex: 1,
          paddingTop: topPanelHeight,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text
          style={{
            color: '#999999',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(20),
          }}>
          暂无作品数据
        </Text>
      </View>
    </View>
  );
}
