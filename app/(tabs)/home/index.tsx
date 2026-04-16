import { Redirect } from 'expo-router';

/**
 * 旧首页路由兼容入口。
 * 统一重定向到真正的首页 `select-craft`，避免 tab 高亮与页面职责分离。
 */
export default function HomeRedirectScreen() {
  return <Redirect href="/select-craft" />;
}
