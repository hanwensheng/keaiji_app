import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import axios, { AxiosHeaders } from 'axios';
import ts from 'typescript';

function runtime(adapter, refresh) {
  let token = 'A';
  let expired = 0;
  const mocks = {
    axios: { AxiosHeaders },
    '@/components/ui/toast-service': { showGlobalToast: () => {} },
    './auth-storage': {
      getAccessToken: () => token, getRefreshToken: () => 'refresh',
      clearAuthTokens: async () => { token = null; },
      setAuthTokens: async next => { token = next.accessToken; },
      getAuthInterceptorHandlers: () => ({ refreshAccessToken: refresh, onAuthExpired: () => { expired++; } }),
    },
    './debug-log': { isDebugLogEnabled: () => false },
    './env': { apiEnv: { appEnv: 'test' } },
    './errors': { ApiError: class extends Error {}, normalizeApiError: error => error },
  };
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL('./interceptors.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (!mocks[name]) throw new Error('unexpected import ' + name);
    return mocks[name];
  }, console });
  const client = axios.create({ adapter });
  module.exports.applyHttpInterceptors(client);
  return { client, token: () => token, switch: value => { token = value; }, expired: () => expired };
}
const response = (config, code = 3003) => ({ status: 200, statusText: 'OK', headers: {}, config, data: { code } });
function unauthorized(config) {
  return Promise.reject(Object.assign(new Error('401'), { config, response: { status: 401 } }));
}

test('当前账号并发登录失效只退出一次；游客请求不强制跳登录', async () => {
  const r = runtime(async config => response(config));
  await Promise.allSettled([r.client.get('/one'), r.client.get('/two')]);
  assert.equal(r.expired(), 1);
  assert.equal(r.token(), null);
  await assert.rejects(r.client.get('/public'));
  assert.equal(r.expired(), 1);
});

test('旧账号请求晚到的登录失效不清除新账号', async () => {
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const r = runtime(config => { entered(); return new Promise(resolve => { release = () => resolve(response(config)); }); });
  const pending = r.client.get('/old');
  await started;
  r.switch('B');
  release();
  await assert.rejects(pending);
  assert.equal(r.token(), 'B');
  assert.equal(r.expired(), 0);
});

test('刷新失败仍触发本地退出与草稿会话清理回调', async () => {
  const r = runtime(unauthorized, async () => { throw new Error('refresh failed'); });
  await assert.rejects(r.client.get('/private'));
  assert.equal(r.token(), null);
  assert.equal(r.expired(), 1);
});

test('退出或换账号后旧刷新成功也不能恢复旧 token', async () => {
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const r = runtime(unauthorized, () => { entered(); return new Promise(resolve => { release = resolve; }); });
  const pending = r.client.get('/private');
  await started;
  r.switch('B');
  release({ accessToken: 'refreshed-A' });
  await assert.rejects(pending);
  assert.equal(r.token(), 'B');
  assert.equal(r.expired(), 0);
});

test('游客阶段发出的请求晚到时，不退出随后登录的账号', async () => {
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const r = runtime(config => { entered(); return new Promise(resolve => { release = () => resolve(response(config)); }); });
  r.switch(null);
  const pending = r.client.get('/public');
  await started;
  r.switch('B');
  release();
  await assert.rejects(pending);
  assert.equal(r.token(), 'B');
  assert.equal(r.expired(), 0);
});
