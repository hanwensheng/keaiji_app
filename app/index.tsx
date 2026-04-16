import { Redirect, type Href } from 'expo-router';

const HOME_ROUTE = '/select-craft' as Href;

/**
 * 根路径入口，直接重定向到首页。
 */
export default function IndexScreen() {
  return <Redirect href={HOME_ROUTE} />;
}
