import type { Href, Router } from 'expo-router';

/**
 * 登录完成后回到业务页，同时清除整段认证子栈。
 *
 * 短信登录会经过“登录方式 -> 手机号 -> 验证码”多页；仅 replace 当前页会让
 * returnTo 的返回按钮回到手机号或验证码页。先回到业务栈根，再压入目标页。
 */
export function returnAfterLogin(router: Router, returnTo?: string | null, fallback: Href = '/mine') {
  const target = (returnTo?.trim() || fallback) as Href;
  router.dismissAll();
  router.push(target);
}
