import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function loadModule(path, dependencies) {
  const exports = {};
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  vm.runInNewContext(outputText, {
    exports,
    require: (name) => {
      assert.ok(name in dependencies, 'Missing dependency: ' + name);
      return dependencies[name];
    },
  });
  return exports;
}

function setup({ platform = 'ios', current = '1.0.56', data } = {}) {
  const calls = [];
  const repository = loadModule('./repository.ts', {
    'expo-application': { nativeApplicationVersion: current },
    'expo-constants': { default: {} },
    'react-native': { Platform: { OS: platform } },
    '@/api': { unwrapApiResult: (result) => result.data },
    '@/api/modules': {
      appApi: { getVersion: async (...args) => { calls.push(args); return { data }; } },
    },
  });
  return { ...repository, calls };
}

test('数字版本比较忽略双方 V/v 前缀，旧版、同版、缺失及无效版本不提示更新', async () => {
  for (const [current, versionCode, expected] of [
    ['1.0.56', 'V1.0.0', false],
    ['v1.0.56', 'V1.0.56', false],
    ['V1.0.56', 'v1.0.57', true],
    ['1.0.56', '1.0.100', true],
    ['1.9.9', 'V1.10.0', true],
    ['1.0.56', '  v1.0.57  ', true],
    ['1.0', 'V1.0.0', false],
    ['1.0.56', undefined, false],
    ['1.0.56', 'invalid', false],
  ]) {
    const result = await setup({ current, data: { versionCode } }).checkAppVersion();
    assert.equal(result.hasUpdate, expected, current + ' vs ' + versionCode);
  }
});

test('iOS 请求平台 1，Android 请求平台 2，空结果回退平台 0，检查无需登录', async () => {
  for (const [platform, expected] of [['ios', 1], ['android', 2]]) {
    const repository = setup({ platform, data: { versionCode: 'V1.0.57' } });
    await repository.checkAppVersion();
    assert.equal(repository.calls[0][0], expected);
    assert.equal(repository.calls[0][2].skipAuth, true);
    assert.equal(repository.calls[0][2].skipAuthRefresh, true);
    const empty = setup({ platform });
    await empty.checkAppVersion();
    assert.deepEqual(empty.calls.map(([code]) => code), [expected, 0]);
  }
});

test('兼容数字及字符串更新类型，展示版本不重复 V 前缀，下载链接保持原样', async () => {
  for (const updateType of [1, '1', 2, '2']) {
    const downloadUrl = 'https://example.com/V1.0.57.apk';
    const result = await setup({ data: { versionCode: 'V1.0.57', updateType, downloadUrl } }).checkAppVersion();
    assert.equal(result.updateType, Number(updateType));
    assert.equal(result.latestVersion, '1.0.57');
    assert.equal(result.downloadUrl, downloadUrl);
  }
});

function setupScreen(result, openURL = async () => {}) {
  const state = [];
  const toasts = [];
  let cursor = 0;
  const jsx = (type, props) => ({ type, props });
  const { AppVersionUpdateDialog } = loadModule('../../components/app-version/app-version-update-dialog.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Linking: { openURL } },
    '@/components/ui/confirm-dialog-modal': { ConfirmDialogModal: 'Dialog' },
    '@/hooks/use-transient-toast': { useTransientToast: () => ({ showToast: (message) => toasts.push(message) }) },
  });
  const { AboutScreen } = loadModule('../../components/screens/mine/about-screen.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    react: {
      useState: (initial) => {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], (value) => { state[index] = value; }];
      },
      useEffect: () => {},
      useRef: () => ({ current: null }),
    },
    'expo-router': { useRouter: () => ({}) },
    'react-native': { Linking: { openURL }, Pressable: 'Pressable', Text: 'Text', View: 'View' },
    '@/components/mine': { MinePageShell: 'MinePageShell' },
    '@/components/ui/brand-logo': { BrandLogo: 'BrandLogo' },
    '@/components/ui/confirm-dialog-modal': { ConfirmDialogModal: 'Dialog' },
    '@/components/app-version/app-version-update-dialog': { AppVersionUpdateDialog },
    '@/features/app-cache': {},
    '@/features/app-version': { checkAppVersion: async () => result, getCurrentAppVersionDisplay: () => '1.0.56' },
    '@/features/home-entry-animation/repository': {},
    '@/hooks/use-bottom-safe-spacing': { useBottomSafeSpacing: () => 0 },
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: (value) => value }) },
    '@/hooks/use-transient-toast': { useTransientToast: () => ({ showToast: (message) => toasts.push(message) }) },
  });
  const nodes = (node) => !node || typeof node !== 'object' ? [] :
    [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
  const render = () => { cursor = 0; return nodes(AboutScreen()); };
  return {
    toasts,
    dialog: () => AppVersionUpdateDialog(render().find((node) => node.type === AppVersionUpdateDialog).props)?.props ?? { visible: false },
    check: async () => {
      render().find((node) => node.type === 'Pressable' && node.props.children?.props?.children === '检查更新').props.onPress();
      await new Promise(setImmediate);
    },
  };
}

test('可选更新可取消；强制更新不可关闭，打开链接成功或失败后仍保留提示', async () => {
  for (const updateType of [1, 2]) {
    for (const outcome of ['success', 'failure', 'missing']) {
      const links = [];
      const screen = setupScreen({ hasUpdate: true, updateType, latestVersion: '1.0.57',
        downloadUrl: outcome === 'missing' ? undefined : 'https://example.com/app.apk' }, async (url) => {
        links.push(url);
        if (outcome === 'failure') throw new Error('test');
      });
      await screen.check();
      assert.equal(screen.dialog().visible, true);
      assert.equal(screen.dialog().dismissible, updateType === 1);
      assert.equal(screen.dialog().cancelLabel, updateType === 1 ? '稍后再说' : '');
      assert.equal(screen.dialog().footerText, '最新版本：v1.0.57');
      assert.equal(screen.dialog().message.includes('1.0.57'), false);
      screen.dialog().onCancel();
      assert.equal(screen.dialog().visible, updateType === 2);
      await screen.check();
      screen.dialog().onConfirm();
      await new Promise(setImmediate);
      assert.equal(screen.dialog().visible, updateType === 2);
      assert.equal(links.length, outcome === 'missing' ? 0 : 1);
      assert.equal(screen.toasts.length, outcome === 'success' ? 0 : 1);
    }
  }
});

test('无新版本时不弹窗，即便接口标记强制更新', async () => {
  const screen = setupScreen({ hasUpdate: false, updateType: 2 });
  await screen.check();
  assert.equal(screen.dialog().visible, false);
  assert.deepEqual(screen.toasts, ['当前已经是最新版本']);
});

function setupAutomaticCheck(checkAppVersion, initiallyEnabled = true) {
  let state = null;
  let lastEnabled;
  let enabled = initiallyEnabled;
  let pendingEffect;
  let cleanup;
  let listener;
  let removed = false;
  const { useAppVersionCheck } = loadModule('./use-app-version-check.ts', {
    react: {
      useState: () => [state, (value) => { state = value; }],
      useEffect: (effect, [nextEnabled]) => {
        if (lastEnabled !== nextEnabled) {
          cleanup?.();
          lastEnabled = nextEnabled;
          pendingEffect = effect;
        }
      },
    },
    'react-native': { AppState: {
      currentState: 'active',
      addEventListener: (_event, callback) => {
        listener = callback;
        return { remove: () => { removed = true; listener = undefined; } };
      },
    } },
    './repository': { checkAppVersion },
  });
  const render = (nextEnabled = enabled) => {
    enabled = nextEnabled;
    const result = useAppVersionCheck(enabled);
    if (pendingEffect) {
      const effect = pendingEffect;
      pendingEffect = undefined;
      cleanup = effect();
    }
    return result;
  };
  render();
  return {
    render,
    changeState: (nextState) => listener?.(nextState),
    unmount: () => cleanup?.(),
    removed: () => removed,
  };
}

const flush = () => new Promise(setImmediate);

test('自动检查仅显示更高版本的强制更新；可选更新、同版本及失败均不弹窗', async () => {
  for (const [result, expected] of [
    [{ hasUpdate: true, updateType: 2 }, true],
    [{ hasUpdate: true, updateType: 1 }, false],
    [{ hasUpdate: false, updateType: 2 }, false],
    [new Error('offline'), false],
  ]) {
    let calls = 0;
    const automatic = setupAutomaticCheck(async (options) => {
      calls += 1;
      assert.equal(options.silent, true);
      if (result instanceof Error) throw result;
      return result;
    });
    await flush();
    assert.equal(calls, 1);
    assert.equal(automatic.render() !== null, expected);
    automatic.unmount();
    assert.equal(automatic.removed(), true);
  }
});

test('启动门禁未结束时不检查，放行后检查；后台返回含 iOS inactive 过渡均重新请求', async () => {
  let calls = 0;
  const automatic = setupAutomaticCheck(async () => { calls += 1; return { hasUpdate: false }; }, false);
  await flush();
  assert.equal(calls, 0);
  automatic.render(true);
  await flush();
  assert.equal(calls, 1);
  automatic.changeState('inactive');
  automatic.changeState('active');
  await flush();
  assert.equal(calls, 1, '通知栏等临时 inactive 不重复检查');
  for (const states of [['background', 'active'], ['background', 'inactive', 'active']]) {
    for (const state of states) automatic.changeState(state);
    await flush();
  }
  assert.equal(calls, 3);
  automatic.unmount();
});

test('重新打开应用不复用上次检查结果；重查失败保留已有强制提示，卸载后不更新状态', async () => {
  let calls = 0;
  const required = { hasUpdate: true, updateType: 2 };
  const check = async () => {
    calls += 1;
    if (calls === 2) throw new Error('offline');
    return required;
  };
  const first = setupAutomaticCheck(check);
  await flush();
  assert.equal(first.render(), required);
  first.changeState('background');
  first.changeState('active');
  await flush();
  assert.equal(first.render(), required);
  first.unmount();
  const second = setupAutomaticCheck(check);
  await flush();
  assert.equal(calls, 3);
  second.unmount();
  let resolve;
  const pending = setupAutomaticCheck(() => new Promise((done) => { resolve = done; }));
  pending.unmount();
  resolve(required);
  await flush();
  assert.equal(pending.render(), null);
});

test('全局更新入口等待启动及协议页面结束，之后不随页面切换重置', () => {
  let pathname = '/';
  let enabled = false;
  let effect;
  const checks = [];
  const { AppVersionUpdateHost } = loadModule('../../components/app-version/app-version-update-host.tsx', {
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
    'expo-router': { usePathname: () => pathname },
    react: {
      useState: () => [enabled, (value) => { enabled = value; }],
      useEffect: (callback) => { effect = callback; },
    },
    '@/features/app-version/use-app-version-check': {
      useAppVersionCheck: (value) => { checks.push(value); return null; },
    },
    './app-version-update-dialog': { AppVersionUpdateDialog: 'UpdateDialog' },
  });
  for (const route of ['/', '/privacy-policy', '/service-agreement', '/']) {
    pathname = route;
    AppVersionUpdateHost();
    effect();
    assert.equal(checks.at(-1), false);
  }
  pathname = '/home';
  AppVersionUpdateHost();
  effect();
  AppVersionUpdateHost();
  assert.equal(checks.at(-1), true);
  pathname = '/privacy-policy';
  AppVersionUpdateHost();
  effect();
  assert.equal(checks.at(-1), true);
});
