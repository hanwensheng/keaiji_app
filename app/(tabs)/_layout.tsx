import { Tabs, useRouter } from 'expo-router';

import { getAccessToken } from '@/api';
import { FloatingTabBar } from '@/components/tab-icons/floating-tab-bar';
import { useCurrentRouteReturnTo } from '@/hooks/use-current-route-return-to';

/**
 * 底部 tab 导航布局。
 */
export default function TabLayout() {
  const router = useRouter();
  const currentReturnTo = useCurrentRouteReturnTo();

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerTitleAlign: 'center',
        tabBarShowLabel: true,
        tabBarHideOnKeyboard: true,
      }}>
      <Tabs.Screen
        name="home"
        options={{
          title: '首页',
          headerShown: false,
          tabBarLabel: '首页',
        }}
      />
      <Tabs.Screen
        name="hot"
        options={{
          title: '热门作品',
          headerShown: false,
          tabBarLabel: '热门作品',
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
            router.push({
              pathname: '/mine-login',
              params: {
                returnTo: currentReturnTo || '/mine',
              },
            });
          },
        }}
        options={{
          title: '我的',
          headerShown: false,
          tabBarLabel: '我的',
        }}
      />
    </Tabs>
  );
}
