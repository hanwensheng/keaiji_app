import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function loadRechargeRecordsApi(options = {}) {
  let findPageImpl =
    options.findPageImpl ?? (async () => ({ code: '10000', data: [] }));

  const mocks = {
    '@/api': {
      unwrapApiResult: (result, opts) => {
        if (String(result?.code) !== '10000') {
          throw new Error(result?.msg || opts?.fallbackMessage || 'Request failed');
        }
        if (result.data === undefined && !opts?.allowEmpty) {
          throw new Error(result?.msg || opts?.fallbackMessage || 'Missing response data');
        }
        return result.data;
      },
    },
    '@/api/modules': {
      bizCutoutOrderApi: {
        findPageBySearch: (payload, config) => findPageImpl(payload, config),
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

  return {
    api: load('@/components/screens/craft/cutout-recharge-records/index.api'),
    setFindPageImpl: (fn) => {
      findPageImpl = fn;
    },
  };
}

const plain = (value) => JSON.parse(JSON.stringify(value));

test('normalizeCutoutRechargeRecords 支持数组与 records 包装、金额回退、时间优先级及逻辑删除过滤', () => {
  const { api } = loadRechargeRecordsApi();

  const records = plain(
    api.normalizeCutoutRechargeRecords({
      records: [
        {
          pkId: '1001',
          orderNo: 'CO20261115001',
          setmenuCount: 12,
          setmenuName: '新手首选',
          payPrice: 5,
          orderPrice: 6,
          setmenuPrice: 8,
          payTime: '2026-11-15 10:00:00',
          gmtCreate: '2026-11-15 09:59:00',
          isDelete: 0,
        },
        {
          pkId: 1002,
          setmenuName: '自定义权益包',
          orderPrice: 9.9,
          setmenuPrice: 12,
          finishTime: '2026-11-16T08:30:45.123Z',
        },
        {
          pkId: '1003',
          setmenuCount: 60,
          setmenuPrice: 20,
          gmtCreate: '2026-11-17T12:00:00+08:00',
        },
        {
          pkId: '1004',
          setmenuCount: 12,
          payPrice: 5,
          isDelete: 1,
        },
      ],
    })
  );

  assert.deepEqual(records, [
    {
      id: '1001',
      orderNo: 'CO20261115001',
      title: '抠图权益包（12次）',
      timeText: '2026-11-15 10:00:00',
      amount: 5,
      amountLabel: '¥5.00',
      count: 12,
    },
    {
      id: '1002',
      title: '自定义权益包',
      timeText: '2026-11-16 08:30:45',
      amount: 9.9,
      amountLabel: '¥9.90',
    },
    {
      id: '1003',
      title: '抠图权益包（60次）',
      timeText: '2026-11-17 12:00:00',
      amount: 20,
      amountLabel: '¥20.00',
      count: 60,
    },
  ]);

  const directArray = plain(
    api.normalizeCutoutRechargeRecords([
      {
        orderNo: 'NO_PK_ID',
        setmenuPrice: 10,
      },
    ])
  );
  assert.deepEqual(directArray, [
    {
      id: 'NO_PK_ID',
      orderNo: 'NO_PK_ID',
      title: '抠图权益包',
      timeText: '',
      amount: 10,
      amountLabel: '¥10.00',
    },
  ]);
});

test('fetchCutoutRechargeRecordsPage 正确传参分页请求并在业务异常时抛出清晰错误', async () => {
  const calls = [];
  const { api, setFindPageImpl } = loadRechargeRecordsApi({
    findPageImpl: async (payload, config) => {
      calls.push({ payload, config });
      return {
        code: '10000',
        data: [
          {
            pkId: '2001',
            setmenuCount: 28,
            payPrice: 10,
            payTime: '2026-12-01 15:00:00',
          },
        ],
      };
    },
  });

  const list = plain(await api.fetchCutoutRechargeRecordsPage(2, 10));
  assert.deepEqual(plain(calls), [
    {
      payload: { pageNum: 2, pageSize: 10 },
      config: { allowBusinessError: true },
    },
  ]);
  assert.deepEqual(list, [
    {
      id: '2001',
      title: '抠图权益包（28次）',
      timeText: '2026-12-01 15:00:00',
      amount: 10,
      amountLabel: '¥10.00',
      count: 28,
    },
  ]);

  setFindPageImpl(async () => ({
    code: '50000',
    msg: '查询充值记录超时',
    data: null,
  }));

  await assert.rejects(
    () => api.fetchCutoutRechargeRecordsPage(1, 10),
    /查询充值记录超时/
  );
});
