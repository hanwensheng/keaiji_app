import { HomeActiveIcon } from './home-active-icon';
import { HomeInactiveIcon } from './home-inactive-icon';
import { HotActiveIcon } from './hot-active-icon';
import { HotInactiveIcon } from './hot-inactive-icon';
import { MineActiveIcon } from './mine-active-icon';
import { MineInactiveIcon } from './mine-inactive-icon';

type TabBarIconProps = {
  name: 'home' | 'hot' | 'mine';
  focused: boolean;
  activeColor?: string;
  inactiveColor?: string;
  size?: number;
};

/**
 * 根据 tab 名称与选中状态切换对应图标。
 */
export function TabBarIcon({
  name,
  focused,
  activeColor = '#0A7EA4',
  inactiveColor = '#AAAAAA',
  size = 18,
}: TabBarIconProps) {
  if (name === 'home') {
    return focused ? (
      <HomeActiveIcon size={size} color={activeColor} />
    ) : (
      <HomeInactiveIcon size={size} color={inactiveColor} />
    );
  }

  if (name === 'hot') {
    return focused ? (
      <HotActiveIcon size={size} color={activeColor} />
    ) : (
      <HotInactiveIcon size={size} color={inactiveColor} />
    );
  }

  return focused ? (
    <MineActiveIcon size={size} color={activeColor} />
  ) : (
    <MineInactiveIcon size={size} color={inactiveColor} />
  );
}
