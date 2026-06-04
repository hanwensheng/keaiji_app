import type { Href, Router } from 'expo-router';

/**
 * 登录完成后回到业务页，同时避免登录页残留在业务页返回栈里。
 */
export function returnAfterLogin(router: Router, returnTo?: string | null, fallback: Href = '/mine') {
  const target = (returnTo?.trim() || fallback) as Href;
  router.dismissTo(target);
}
