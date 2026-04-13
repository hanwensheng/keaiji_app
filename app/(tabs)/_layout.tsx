import { Tabs } from 'expo-router';

import { TabBarIcon } from '@/components/tab-icons/tab-bar-icon';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function TabLayout() {
  const colorScheme = useColorScheme() ?? 'light';

  return (
      <Tabs
      screenOptions={{
        headerTitleAlign: 'center',
        tabBarActiveTintColor: Colors[colorScheme].tabActive,
        tabBarInactiveTintColor: Colors[colorScheme].tabIcon,
      }}>
      <Tabs.Screen
        name="home/index"
        options={{
          title: '首页',
          tabBarLabel: '首页',
          tabBarIcon: ({ focused }) => (
            <TabBarIcon
              name="home"
              focused={focused}
              activeColor={Colors[colorScheme].tabActive}
              inactiveColor={Colors[colorScheme].tabIcon}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="hot/index"
        options={{
          title: '热门作品',
          tabBarLabel: '热门作品',
          tabBarIcon: ({ focused }) => (
            <TabBarIcon
              name="hot"
              focused={focused}
              activeColor={Colors[colorScheme].tabActive}
              inactiveColor={Colors[colorScheme].tabIcon}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="mine/index"
        options={{
          title: '我的',
          tabBarLabel: '我的',
          tabBarIcon: ({ focused }) => (
            <TabBarIcon
              name="mine"
              focused={focused}
              activeColor={Colors[colorScheme].tabActive}
              inactiveColor={Colors[colorScheme].tabIcon}
            />
          ),
        }}
      />
    </Tabs>
  );
}
