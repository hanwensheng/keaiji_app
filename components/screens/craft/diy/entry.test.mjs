import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

// 从真实 app 路由及两级导出加载入口，防止只验证未被路由使用的旧页面。
function runtime() {
  let token = 'token-A';
  let ready = true;
  let version = 1;
  const root = process.cwd();
  const actualFiles = new Map([
    ['app/diy-editor', 'app/diy-editor.tsx'],
    ['components/screens', 'components/screens/index.ts'],
    ['components/screens/craft', 'components/screens/craft/index.ts'],
    ['components/screens/craft/diy', 'components/screens/craft/diy/index.tsx'],
  ].map(([name, file]) => [path.join(root, name), path.join(root, file)]));
  const workspace = { DiyEditorWorkspace: 'CurrentDiyWorkspace' };
  const mocks = {
    react: { useSyncExternalStore: (_subscribe, snapshot) => snapshot() },
    'react/jsx-runtime': { jsx: (type, props, key) => ({ type, props, key }) },
    '@/api': { getAccessToken: () => token },
    '@/features/diy/draft': {
      subscribeToDiyDraftSession: () => () => {},
      getDiyDraftSessionVersion: () => version,
      isDiyDraftSessionReady: () => ready,
    },
    '@/components/diy-editor/material-copyright-gate': { MaterialCopyrightGate: 'CopyrightGate' },
  };
  const cache = new Map();
  const load = (name, parent = path.join(root, 'entry.ts')) => {
    if (mocks[name]) return mocks[name];
    const resolved = name.startsWith('@/')
      ? path.join(root, name.slice(2))
      : path.resolve(path.dirname(parent), name);
    if (resolved === path.join(root, 'components/screens/craft/diy/workspace')) return workspace;
    const filename = actualFiles.get(resolved);
    // 其他页面不参与当前路由验证，原样执行真实导出文件以决定实际入口。
    if (!filename) return {};
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, { module, exports: module.exports, require: n => load(n, filename) });
    return module.exports;
  };
  const route = load('@/app/diy-editor').default;
  return {
    render: () => {
      const screen = route();
      assert.equal(typeof screen.type, 'function', '真实路由应解析到当前页面入口');
      return screen.type(screen.props);
    },
    guest: () => { token = null; },
    switchAccount: () => { token = 'token-B'; version++; },
    suspend: () => { ready = false; version++; },
  };
}

test('真实 DIY 路由必须先挂载版权确认门禁，再挂载当前工作区；切换账号重建门禁', () => {
  const r = runtime();
  const first = r.render();
  assert.equal(first.type, 'CopyrightGate');
  assert.equal(first.props.children.type, 'CurrentDiyWorkspace');
  r.switchAccount();
  const next = r.render();
  assert.equal(next.type, 'CopyrightGate');
  assert.notEqual(next.key, first.key);
  r.suspend();
  assert.equal(r.render(), null);
});

test('真实 DIY 路由保留游客总览和既有登录门禁', () => {
  const r = runtime();
  r.guest();
  assert.equal(r.render().type, 'CurrentDiyWorkspace');
});
