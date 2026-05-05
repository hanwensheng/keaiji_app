import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

import { TabBarIcon } from './tab-bar-icon';

type SupportedTabName = 'home' | 'hot' | 'mine';

const TAB_LABELS: Record<SupportedTabName, string> = {
  home: '首页',
  hot: '热门作品',
  mine: '我的',
};
const TAB_BACKGROUND_COLORS: Record<SupportedTabName, string> = {
  home: '#FFFFFF',
  hot: '#FFFFFF',
  mine: '#F6F6F6',
};

function isSupportedTabName(value: string): value is SupportedTabName {
  return value === 'home' || value === 'hot' || value === 'mine';
}

/**
 * 设计稿对应的悬浮胶囊底部导航栏。
 */
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { scaleSize } = useDesignScale();
  const { width: windowWidth } = useWindowDimensions();
  const bottomInset = useBottomSafeSpacing({ minimum: scaleSize(10) });
  const tabBarWidth = Math.min(scaleSize(345), windowWidth - scaleSize(24));
  const focusedRouteName = state.routes[state.index]?.name;
  const tabBackgroundColor = isSupportedTabName(focusedRouteName)
    ? TAB_BACKGROUND_COLORS[focusedRouteName]
    : 'transparent';

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingTop: scaleSize(6),
        paddingBottom: bottomInset,
        backgroundColor: tabBackgroundColor,
      }}>
      <View
        pointerEvents="auto"
        style={{
          alignSelf: 'center',
          width: tabBarWidth,
          height: scaleSize(57),
          borderRadius: scaleSize(28.5),
          borderWidth: 0.5,
          borderColor: '#E5E5E5',
          backgroundColor: '#FFFFFF',
          flexDirection: 'row',
          paddingHorizontal: scaleSize(8),
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: scaleSize(2) },
          shadowOpacity: 0.035,
          shadowRadius: scaleSize(8),
          elevation: 2,
        }}>
        {state.routes.map((route, index) => {
          if (!isSupportedTabName(route.name)) {
            return null;
          }

          const { options } = descriptors[route.key];
          const isFocused = state.index === index;
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : typeof options.title === 'string'
                ? options.title
                : TAB_LABELS[route.name];

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              testID={options.tabBarButtonTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                gap: scaleSize(5),
              }}>
              <View
                style={{
                  width: scaleSize(24),
                  height: scaleSize(24),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <TabBarIcon
                  name={route.name}
                  focused={isFocused}
                  size={scaleSize(22)}
                  activeColor="#333333"
                  inactiveColor="#8B8B8B"
                />
              </View>

              <Text
                style={{
                  color: isFocused ? '#333333' : '#8B8B8B',
                  fontSize: scaleSize(10),
                  lineHeight: scaleSize(12),
                  fontWeight: isFocused ? '500' : '400',
                  textAlign: 'center',
                }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
