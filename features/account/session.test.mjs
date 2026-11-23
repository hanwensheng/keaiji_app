/** 执行真实账号仓储；仅替换网络、持久化和原生边界。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

function runtime() {
  const values = new Map();
  const events = [];
  let token = null;
  let userId = 'A';
  let infoImpl;
  let smsImpl;
  let switchFailure = false;
  class ApiError extends Error {}
  const api = {
    ApiError,
    getAccessToken: () => token,
    setAuthTokens: async t => { token = t.accessToken; },
    clearAuthTokens: async () => { token = null; },
    debugLog: () => {},
    assertApiResult: result => result,
    unwrapApiResult: result => result.data,
  };
  const authApi = {
    loginBySms: async () => smsImpl ? smsImpl() : ({ data: { token: 'token-' + userId, pkId: userId } }),
    getUserInfo: async () => infoImpl ? infoImpl() : ({ data: { pkId: userId, nickName: userId } }),
    logout: async config => { events.push(['remote-logout', config.headers.Authorization]); throw new Error('offline'); },
    userOff: async () => ({ data: null }),
  };
  const mocks = {
    '@react-native-async-storage/async-storage': { default: {
      getItem: async key => values.get(key) ?? null,
      setItem: async (key, val) => values.set(key, val),
    } },
    '@/api': api,
    '@/api/modules': { authApi },
    '@/features/diy/draft': {
      isDiyDraftSessionReady: () => true,
      suspendDiyDraftSession: () => events.push(['suspend']),
      switchDiyDraftAccount: async (id, options) => {
        events.push(['scope', id ?? 'guest', Boolean(options?.adoptGuest)]);
        if (switchFailure) { switchFailure = false; throw new Error('scope failed'); }
      },
      cancelGuestDiyLogin: () => events.push(['cancel-intent']),
    },
    '@/features/diy/preview/session': { clearPreviewSessions: () => events.push(['clear-preview']) },
    '@/features/app-cache/repository': { clearAccountLocalData: async () => events.push(['delete-local', token]) },
    '@/features/account/one-tap-client': {},
  };
  const modules = new Map();
  const load = (name, parent = path.join(process.cwd(), 'entry.ts')) => {
    if (mocks[name]) return mocks[name];
    const filename = (name.startsWith('@/') ? path.join(process.cwd(), name.slice(2)) : path.resolve(path.dirname(parent), name)) + '.ts';
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, { module, exports: module.exports, require: n => load(n, filename), console }, { filename });
    return module.exports;
  };
  const repository = load('@/features/account/repository');
  return { repository, copyrightConsent: load('@/features/account/material-copyright-consent'), values, events, token: () => token,
    sms: fn => { smsImpl = fn; },
    user: id => { userId = id; }, info: fn => { infoImpl = fn; }, failScope: () => { switchFailure = true; } };
}

test('短信登录在账号归属完成后发布资料；退出远端失败仍清空本地会话', async () => {
  const r = runtime();
  const profiles = [];
  r.repository.subscribeToAccountProfileUpdates(p => profiles.push(p));
  await r.repository.loginWithSmsCode('13100000001', '111111');
  assert.equal(r.token(), 'token-A');
  assert.equal(profiles.at(-1).userId, 'A');
  assert.ok(r.events.some(e => e[0] === 'scope' && e[1] === 'A' && e[2]));
  const signedOut = await r.repository.logoutAccount();
  assert.equal(r.token(), null);
  assert.equal(signedOut.isLoggedIn, false);
  assert.equal(signedOut.userId, '');
  assert.equal(signedOut.addresses.length, 0);
  assert.ok(r.events.some(e => e[0] === 'scope' && e[1] === 'guest'));
  assert.ok(r.events.some(e => e[0] === 'remote-logout' && e[1] === 'token-A'));
});

test('素材版权承诺只在主动确认后保存，同一登录恢复保留，新登录及切换账号重新确认', async () => {
  const r = runtime();
  const consent = r.copyrightConsent;
  await r.repository.loginWithSmsCode('13100000001', '111111');
  assert.equal(await consent.hasMaterialCopyrightConsent('user-A'), false);
  assert.equal(await consent.hasMaterialCopyrightConsent('guest'), false);
  await assert.rejects(consent.acceptMaterialCopyrightConsent('guest'), /请先登录/);
  await consent.acceptMaterialCopyrightConsent('user-A');
  assert.equal(await consent.hasMaterialCopyrightConsent('user-A'), true);
  assert.equal(await consent.hasMaterialCopyrightConsent('user-B'), false);
  await r.repository.initializeAccountDraftSession();
  await r.repository.loadAccountProfile({ force: true });
  assert.equal(await consent.hasMaterialCopyrightConsent('user-A'), true);
  const restored = runtime();
  for (const [key, value] of r.values) restored.values.set(key, value);
  assert.equal(await restored.copyrightConsent.hasMaterialCopyrightConsent('user-A'), true);
  await r.repository.logoutAccount();
  r.user('B');
  await r.repository.loginWithSmsCode('13100000001', '111111');
  assert.equal(await consent.hasMaterialCopyrightConsent('user-B'), false);
  // B 未同意就切回 A，也不能沿用 A 上一次登录的确认。
  r.user('A');
  await r.repository.loginWithSmsCode('13100000001', '111111');
  assert.equal(await consent.hasMaterialCopyrightConsent('user-A'), false);
});

test('账号归属失败清除半完成登录，保留游客意图供重试', async () => {
  const r = runtime();
  r.failScope();
  await assert.rejects(r.repository.loginWithSmsCode('13100000001', '111111'), /scope failed/);
  assert.equal(r.token(), null);
  assert.equal(JSON.parse(r.values.get('account.profile.v1')).isLoggedIn, false);
  assert.equal(r.events.some(e => e[0] === 'cancel-intent'), false);
  assert.ok(r.events.some(e => e[0] === 'scope' && e[1] === 'guest' && e[2]));
  await r.repository.loginWithSmsCode('13100000001', '111111');
  assert.equal(r.token(), 'token-A');
});

test('退出前的用户资料请求晚到，不能覆盖新账号资料或清除新 token', async () => {
  const r = runtime();
  await r.repository.loginWithSmsCode('13100000001', '111111');
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  r.info(() => { entered(); return new Promise(resolve => { release = resolve; }); });
  const stale = r.repository.loadAccountProfile({ force: true });
  await started;
  await r.repository.logoutAccount();
  r.user('B');
  r.info(undefined);
  await r.repository.loginWithSmsCode('13100000001', '111111');
  release({ data: { pkId: 'A', nickName: 'stale-A' } });
  await stale;
  assert.equal(r.token(), 'token-B');
  assert.equal(JSON.parse(r.values.get('account.profile.v1')).userId, 'B');
  assert.equal((await r.repository.loadAccountProfile()).userId, 'B');
});

test('注销在 token 清除前清理当前账号数据，再切回游客', async () => {
  const r = runtime();
  await r.repository.loginWithSmsCode('13100000001', '111111');
  await r.repository.deleteAccount();
  assert.ok(r.events.some(e => e[0] === 'delete-local' && e[1] === 'token-A'));
  assert.equal(r.token(), null);
  assert.equal((await r.repository.loadAccountProfile()).isLoggedIn, false);
});

test('取消登录后晚到的短信成功响应不恢复 token 或迁移草稿', async () => {
  const r = runtime();
  let release;
  r.sms(() => new Promise(resolve => { release = resolve; }));
  const login = r.repository.loginWithSmsCode('13100000001', '111111');
  await r.repository.cancelAccountLogin();
  release({ data: { token: 'token-A', pkId: 'A' } });
  await assert.rejects(login, /登录已取消/);
  assert.equal(r.token(), null);
  assert.equal(r.events.some(e => e[0] === 'scope'), false);
});

test('后端缺少稳定用户身份时不认领草稿，并清理半完成登录', async () => {
  const r = runtime();
  r.sms(async () => ({ data: { token: 'token-A' } }));
  r.info(async () => ({ data: {} }));
  await assert.rejects(r.repository.loginWithSmsCode('13100000001', '111111'), /无法确认账号身份/);
  assert.equal(r.token(), null);
  assert.equal(r.events.some(e => e[0] === 'scope' && e[1] !== 'guest'), false);
});
