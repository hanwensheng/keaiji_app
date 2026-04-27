import { Tabs, useRouter } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getAccessToken } from '@/api';
import { TabBarIcon } from '@/components/tab-icons/tab-bar-icon';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * 底部 tab 导航布局。
 */
export default function TabLayout() {
  const router = useRouter();
  const colorScheme = useColorScheme() ?? 'light';
  const insets = useSafeAreaInsets();
  const activeColor = Colors[colorScheme].tabActive;
  const tabBarContentHeight = 54;
  const tabBarBottomInset = Math.max(insets.bottom, 0);
  const tabBarHeight = tabBarContentHeight + tabBarBottomInset;

  return (
    <Tabs
      screenOptions={{
        headerTitleAlign: 'center',
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: '#999999',
        tabBarShowLabel: true,
        tabBarHideOnKeyboard: true,
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#F0F0F0',
          height: tabBarHeight,
          paddingTop: 2,
          paddingBottom: tabBarBottomInset,
        },
        tabBarIconStyle: {
          marginBottom: 4,
          marginTop: 0,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          lineHeight: 12,
          fontWeight: '400',
          margin: 0,
          padding: 0,
        },
      }}>
      <Tabs.Screen
        name="home"
        options={{
          title: '首页',
          headerShown: false,
          tabBarLabel: '首页',
          tabBarIcon: ({ focused }) => (
            <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
              <TabBarIcon
                name="home"
                focused={focused}
                size={20}
                activeColor={activeColor}
                inactiveColor="#AAAAAA"
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="hot"
        options={{
          title: '热门作品',
          headerShown: false,
          tabBarLabel: '热门作品',
          tabBarIcon: ({ focused }) => (
            <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
              <TabBarIcon
                name="hot"
                focused={focused}
                size={20}
                activeColor={activeColor}
                inactiveColor="#AAAAAA"
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="mine"
        listeners={{
          tabPress: (event) => {
            if (getAccessToken()) {
              return;
            }

            event.preventDefault();
            router.push('/mine-login');
          },
        }}
        options={{
          title: '我的',
          headerShown: false,
          tabBarLabel: '我的',
          tabBarIcon: ({ focused }) => (
            <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
              <TabBarIcon
                name="mine"
                focused={focused}
                size={20}
                activeColor={activeColor}
                inactiveColor="#AAAAAA"
              />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}
