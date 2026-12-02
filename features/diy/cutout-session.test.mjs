import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function createCutoutSessionRuntime() {
  let token = null;
  let findImpl = async () => ({ code: '10000', data: { remainingCount: 0 } });
  let findCalls = 0;

  const mocks = {
    '@/api': {
      getAccessToken: () => token,
      unwrapApiResult: (result) => {
        if (String(result?.code) !== '10000') {
          throw new Error(result?.msg || 'Request failed');
        }
        return result.data;
      },
    },
    '@/api/modules': {
      userApi: {
        find: (config) => {
          findCalls += 1;
          return findImpl(config);
        },
      },
    },
  };

  const modules = new Map();
  const load = (name, parent = path.join(process.cwd(), 'entry.ts')) => {
    if (mocks[name]) return mocks[name];
    const filename =
      (name.startsWith('@/')
        ? path.join(process.cwd(), name.slice(2))
        : path.resolve(path.dirname(parent), name)) + '.ts';
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(
      code,
      { module, exports: module.exports, require: (n) => load(n, filename), console },
      { filename }
    );
    return module.exports;
  };

  const session = load('@/features/diy/cutout-session');
  return {
    session,
    setToken: (next) => {
      token = next;
    },
    setFindImpl: (fn) => {
      findImpl = fn;
    },
    getFindCalls: () => findCalls,
  };
}

test('未登录时 syncCutoutCount 清零且不发起请求', async () => {
  const r = createCutoutSessionRuntime();
  r.session.simulateCutoutPurchase(3);
  assert.equal(r.session.getCutoutCount(), 3);

  const count = await r.session.syncCutoutCount();
  assert.equal(count, 0);
  assert.equal(r.session.getCutoutCount(), 0);
  assert.equal(r.getFindCalls(), 0);
});

test('已登录时 syncCutoutCount 解析 remainingCount 并通知订阅者', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');
  r.setFindImpl(async () => ({
    code: '10000',
    data: { remainingCount: 5, consumeCount: 1, rechargeCount: 6 },
    status: true,
  }));

  const observed = [];
  const unsubscribe = r.session.subscribeCutoutCount(() => {
    observed.push(r.session.getCutoutCount());
  });

  const count = await r.session.syncCutoutCount();
  unsubscribe();

  assert.equal(count, 5);
  assert.equal(r.session.getCutoutCount(), 5);
  assert.deepEqual(observed, [5]);
  assert.equal(r.getFindCalls(), 1);
});

test('并发调用 syncCutoutCount 单飞合并为一次请求', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');

  let release;
  r.setFindImpl(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );

  const p1 = r.session.syncCutoutCount();
  const p2 = r.session.syncCutoutCount();
  assert.equal(r.getFindCalls(), 1);

  release({ code: '10000', data: { remainingCount: 4 } });
  const [c1, c2] = await Promise.all([p1, p2]);
  assert.equal(c1, 4);
  assert.equal(c2, 4);
});

test('在途请求期间 resetCutoutSession 后晚到响应不覆盖新会话', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-A');

  let release;
  r.setFindImpl(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );

  const staleRequest = r.session.syncCutoutCount();
  r.session.resetCutoutSession();
  r.setToken('token-B');

  release({ code: '10000', data: { remainingCount: 9 } });
  const result = await staleRequest;

  assert.equal(result, 0);
  assert.equal(r.session.getCutoutCount(), 0);
});

test('同一 token 命中缓存时不再重复请求，传 force 才重新拉取', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');
  let remoteCount = 3;
  r.setFindImpl(async () => ({
    code: '10000',
    data: { remainingCount: remoteCount },
  }));

  assert.equal(await r.session.syncCutoutCount(), 3);
  assert.equal(r.getFindCalls(), 1);

  remoteCount = 7;
  assert.equal(await r.session.syncCutoutCount(), 3);
  assert.equal(r.getFindCalls(), 1);

  assert.equal(await r.session.syncCutoutCount({ force: true }), 7);
  assert.equal(r.getFindCalls(), 2);
});

test('syncCutoutCount 请求失败时保留当前值且不抛错', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');
  r.setFindImpl(async () => ({
    code: '10000',
    data: { remainingCount: 2 },
  }));
  await r.session.syncCutoutCount();
  assert.equal(r.session.getCutoutCount(), 2);

  r.setFindImpl(async () => {
    throw new Error('network error');
  });
  const afterError = await r.session.syncCutoutCount({ force: true });
  assert.equal(afterError, 2);
  assert.equal(r.session.getCutoutCount(), 2);
});

test('remainingCount 为 null 时严格归零并支持 markCutoutPurchaseReturned', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');
  r.session.simulateCutoutPurchase(4);
  assert.equal(r.session.consumeCutoutPurchaseReturn(), true);
  assert.equal(r.session.consumeCutoutPurchaseReturn(), false);

  r.setFindImpl(async () => ({
    code: '10000',
    data: { remainingCount: null },
  }));
  const count = await r.session.syncCutoutCount({ force: true });
  assert.equal(count, 0);
  assert.equal(r.session.getCutoutCount(), 0);

  r.session.markCutoutPurchaseReturned();
  assert.equal(r.session.consumeCutoutPurchaseReturn(), true);
  assert.equal(r.session.consumeCutoutPurchaseReturn(), false);
});

test('首次未充值用户同步后 getHasCutoutRecharged 为 false 且 isCutoutSessionSynced 为 true', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');
  r.setFindImpl(async () => ({
    code: '10000',
    data: { remainingCount: '0', rechargeCount: '0', rechargeTime: null, consumeCount: '0' },
  }));

  await r.session.syncCutoutCount();
  assert.equal(r.session.getCutoutCount(), 0);
  assert.equal(r.session.getHasCutoutRecharged(), false);
  assert.equal(r.session.isCutoutSessionSynced(), true);
});

test('历史充值过但剩余次数为 0 时 getHasCutoutRecharged 为 true 并通知订阅者', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');
  r.setFindImpl(async () => ({
    code: '10000',
    data: {
      remainingCount: '0',
      rechargeCount: '10',
      rechargeTime: '2026-12-01 12:00:00',
      consumeCount: '10',
    },
  }));

  let notifications = 0;
  const unsubscribe = r.session.subscribeCutoutCount(() => {
    notifications += 1;
  });

  await r.session.syncCutoutCount();
  unsubscribe();

  assert.equal(r.session.getCutoutCount(), 0);
  assert.equal(r.session.getHasCutoutRecharged(), true);
  assert.equal(r.session.isCutoutSessionSynced(), true);
  assert.equal(notifications, 1);
});

test('rechargeCount 为空或 0 但存在 rechargeTime 时也识别为历史已充值', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');
  r.setFindImpl(async () => ({
    code: '10000',
    data: { remainingCount: 0, rechargeCount: null, rechargeTime: '2026-12-01 12:00:00' },
  }));

  await r.session.syncCutoutCount();
  assert.equal(r.session.getHasCutoutRecharged(), true);
});

test('resetCutoutSession 重置历史充值标记与同步态，simulateCutoutPurchase 标记为已充值', async () => {
  const r = createCutoutSessionRuntime();
  r.setToken('token-1');
  r.setFindImpl(async () => ({
    code: '10000',
    data: { remainingCount: '2', rechargeCount: '5', rechargeTime: '2026-12-01 12:00:00' },
  }));

  await r.session.syncCutoutCount();
  assert.equal(r.session.getHasCutoutRecharged(), true);
  assert.equal(r.session.isCutoutSessionSynced(), true);

  r.session.resetCutoutSession();
  assert.equal(r.session.getCutoutCount(), 0);
  assert.equal(r.session.getHasCutoutRecharged(), false);
  assert.equal(r.session.isCutoutSessionSynced(), false);

  r.session.simulateCutoutPurchase(3);
  assert.equal(r.session.getCutoutCount(), 3);
  assert.equal(r.session.getHasCutoutRecharged(), true);
});
