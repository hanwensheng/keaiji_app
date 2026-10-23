/**
 * 导航防连点守卫回归：同目标窗口期内只放行一次，不同目标/方法互不影响。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const module = { exports: {} };
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, {
    module,
    exports: module.exports,
    require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error('未提供依赖：' + name);
    },
  });
  return module.exports;
}

function createMockExpoRouter() {
  const calls = [];
  const record = (method) => (...args) => calls.push({ method, args });

  return {
    calls,
    expoRouter: {
      router: {
        push: record('push'),
        replace: record('replace'),
        navigate: record('navigate'),
        back: record('back'),
        dismiss: record('dismiss'),
        dismissAll: record('dismissAll'),
        dismissTo: record('dismissTo'),
      },
    },
  };
}

const { createNavigationGuard, installRouterNavigationGuard } = load(
  './router-navigation-guard.ts',
  { 'expo-router': { router: {} } }
);

test('同目标在窗口期内只放行一次，超时后恢复', () => {
  const guard = createNavigationGuard(500);

  assert.equal(guard.shouldBlock('push', '/detail?id=1', 1000), false);
  assert.equal(guard.shouldBlock('push', '/detail?id=1', 1100), true);
  assert.equal(guard.shouldBlock('push', '/detail?id=1', 1499), true);
  assert.equal(guard.shouldBlock('push', '/detail?id=1', 1500), false);
});

test('不同目标、不同导航方法互不影响', () => {
  const guard = createNavigationGuard(500);

  assert.equal(guard.shouldBlock('push', '/detail?id=1', 1000), false);
  assert.equal(guard.shouldBlock('push', '/detail?id=2', 1010), false);
  assert.equal(guard.shouldBlock('replace', '/detail?id=2', 1020), false);
  assert.equal(guard.shouldBlock('back', undefined, 1030), false);
  assert.equal(guard.shouldBlock('back', undefined, 1040), true);
});

test('对象目标按序列化结果去重，reset 可清空状态', () => {
  const guard = createNavigationGuard(500);

  assert.equal(guard.shouldBlock('push', { pathname: '/order-confirm', params: { draftId: 'a' } }, 1000), false);
  assert.equal(guard.shouldBlock('push', { pathname: '/order-confirm', params: { draftId: 'a' } }, 1010), true);

  guard.reset();
  assert.equal(guard.shouldBlock('push', { pathname: '/order-confirm', params: { draftId: 'a' } }, 1020), false);
});

test('安装后拦截单例上的重复导航，重复安装不会叠加', () => {
  const { calls, expoRouter } = createMockExpoRouter();
  const module = load('./router-navigation-guard.ts', { 'expo-router': expoRouter });

  module.installRouterNavigationGuard(500);
  module.installRouterNavigationGuard(500);

  expoRouter.router.push('/home');
  expoRouter.router.push('/home');
  expoRouter.router.back();
  expoRouter.router.back();
  expoRouter.router.push('/mine');

  assert.deepEqual(
    calls.map((call) => [call.method, call.args[0]]),
    [
      ['push', '/home'],
      ['back', undefined],
      ['push', '/mine'],
    ]
  );
});
