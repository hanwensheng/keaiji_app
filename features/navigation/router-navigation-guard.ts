import { router } from 'expo-router';

/**
 * 全局导航防连点守卫。
 *
 * expo-router 的 `useRouter()` 返回的是同一个 router 单例
 * （node_modules/expo-router/build/hooks.js），因此在这里包一层即可覆盖
 * 全项目所有 `router.push / replace / navigate / back` 调用，页面无需逐个按钮改造。
 *
 * 规则：同一导航方法 + 同一目标在窗口期内重复触发时直接丢弃。
 * 只拦截“连点产生的重复导航”，不做业务级节流；提交、支付等异步按钮
 * 仍应保留各自的 loading / in-flight 锁。
 */
export const DEFAULT_NAVIGATION_LOCK_MS = 500;

type NavigationGuard = {
  shouldBlock(method: string, target: unknown, now?: number): boolean;
  reset(): void;
};

function serializeNavigationTarget(target: unknown) {
  if (typeof target === 'string') {
    return target;
  }

  if (target === null || target === undefined) {
    return '';
  }

  if (typeof target === 'object') {
    try {
      return JSON.stringify(target);
    } catch {
      return String(target);
    }
  }

  return String(target);
}

/**
 * 创建可注入时钟的导航守卫，便于单测。
 */
export function createNavigationGuard(lockMs = DEFAULT_NAVIGATION_LOCK_MS): NavigationGuard {
  let lastNavigation: { key: string; at: number } | null = null;

  return {
    shouldBlock(method, target, now = Date.now()) {
      const key = `${method}:${serializeNavigationTarget(target)}`;

      if (lastNavigation && lastNavigation.key === key && now - lastNavigation.at < lockMs) {
        return true;
      }

      lastNavigation = { key, at: now };
      return false;
    },
    reset() {
      lastNavigation = null;
    },
  };
}

const INSTALL_FLAG = '__keaijiNavigationGuardInstalled';

type InstallableRouter = typeof router & { [INSTALL_FLAG]?: boolean };

/**
 * 给 expo-router 单例安装防连点守卫；重复调用只安装一次。
 */
export function installRouterNavigationGuard(lockMs = DEFAULT_NAVIGATION_LOCK_MS) {
  const installableRouter = router as InstallableRouter;

  if (installableRouter[INSTALL_FLAG]) {
    return;
  }

  installableRouter[INSTALL_FLAG] = true;

  const guard = createNavigationGuard(lockMs);

  function guardNavigation<Args extends unknown[]>(
    method: string,
    navigate: (...args: Args) => void
  ) {
    return (...args: Args) => {
      if (guard.shouldBlock(method, args[0])) {
        return;
      }

      navigate(...args);
    };
  }

  router.push = guardNavigation('push', router.push);
  router.replace = guardNavigation('replace', router.replace);
  router.navigate = guardNavigation('navigate', router.navigate);
  router.back = guardNavigation('back', router.back);
  router.dismiss = guardNavigation('dismiss', router.dismiss);
  router.dismissAll = guardNavigation('dismissAll', router.dismissAll);
  router.dismissTo = guardNavigation('dismissTo', router.dismissTo);
}
