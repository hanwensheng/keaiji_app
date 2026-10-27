import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

function runtime() {
  let token = 'A';
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const values = new Map();
  const mocks = {
    '@react-native-async-storage/async-storage': { default: {
      getItem: async key => values.get(key) ?? null,
      setItem: async (key, val) => values.set(key, val),
    } },
    react: {},
    '@/features/catalog': {},
    'react-native': { Platform: { OS: 'ios' } },
    '@/api': { getAccessToken: () => token, apiEnv: {}, debugLog: () => {}, unwrapApiResult: r => r.data },
    '@/api/modules': { orderApi: { findPageBySearch: async () => {
      const id = token;
      if (id === 'A') { entered(); await new Promise(resolve => { release = resolve; }); }
      return { data: [{ pkId: id + '1', orderNo: id + '1', orderStatus: 0, modelName: id }] };
    } } },
    '@/features/account/repository': { getCurrentAccountStorageScope: async () => 'user-' + token, normalizePhoneNumber: p => p },
    '@/features/diy/draft/catalog-identity': {},
    '@/features/diy/draft': {},
    '@/features/app-cache/upload-repository': {},
    '@/features/general-setting/repository': {},
    '@/features/wechat': {},
    './print-image-upload': {},
  };
  const modules = new Map();
  const load = (name, parent = path.join(process.cwd(), 'entry.ts')) => {
    if (mocks[name]) return mocks[name];
    const filename = (name.startsWith('@/') ? path.join(process.cwd(), name.slice(2)) : path.resolve(path.dirname(parent), name)) + '.ts';
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} }; modules.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, { module, exports: module.exports, require: n => load(n, filename), console, setTimeout }, { filename });
    return module.exports;
  };
  return { repository: load('@/features/order/repository'), values, started,
    release: () => release(), switch: () => { token = 'B'; } };
}

for (const paged of [false, true]) {
  test((paged ? '订单分页' : '订单单飞请求') + '：换账号不复用旧请求，晚到结果不写新账号缓存', async () => {
    const r = runtime();
    const load = () => paged ? r.repository.loadRemoteOrderPage({ pageNum: 1, pageSize: 100 }) : r.repository.loadOrderRecords();
    const old = load();
    await r.started;
    r.switch();
    const current = await load();
    assert.equal(current.length, 1);
    r.release();
    assert.equal((await old).length, 0);
    const cached = JSON.parse(r.values.get('order.records.v1:user-B'));
    assert.equal(cached.length, 1);
    assert.equal(cached[0].orderNo, 'B1');
  });
}
