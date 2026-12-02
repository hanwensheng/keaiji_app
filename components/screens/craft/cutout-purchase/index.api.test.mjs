import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function loadCutoutPurchaseApi(options = {}) {
  const apiBaseUrl = options.apiBaseUrl ?? 'https://example.com/api';
  let token = options.token ?? 'token-1';
  let platform = options.platform ?? 'android';
  let saveImpl = options.saveImpl ?? (async () => ({ code: '10000', data: { pkId: '9001' } }));
  let payImpl = options.payImpl ?? (async () => ({
    code: '10000',
    data: {
      partnerId: 'mch-1',
      prepayId: 'prepay-1',
      nonceStr: 'nonce-1',
      timeStamp: 1700000000,
      sign: 'sign-1',
      package: 'Sign=WXPay',
    },
  }));
  const wechatPayCalls = [];

  const mocks = {
    'react-native': {
      Platform: {
        get OS() {
          return platform;
        },
      },
    },
    '@/api': {
      getAccessToken: () => token,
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
    '@/api/env': {
      apiEnv: { apiBaseUrl },
    },
    '@/api/modules': {
      bizCutoutApi: {
        find: async () => ({ code: '10000', data: null }),
      },
      bizCutoutOrderApi: {
        save: (payload, config) => saveImpl(payload, config),
        pay: (id, config) => payImpl(id, config),
      },
    },
    '@/features/wechat/client': {
      parseWechatPayOptions: (payload) => {
        if (!payload || typeof payload !== 'object' || !payload.prepayId) return null;
        return payload;
      },
      requestWechatPay: async (payOptions, config) => {
        wechatPayCalls.push({ payOptions, config });
        return { errorCode: 0 };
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
    api: load('@/components/screens/craft/cutout-purchase/index.api'),
    setToken: (next) => {
      token = next;
    },
    setPlatform: (next) => {
      platform = next;
    },
    setSaveImpl: (fn) => {
      saveImpl = fn;
    },
    setPayImpl: (fn) => {
      payImpl = fn;
    },
    wechatPayCalls,
  };
}

const plain = (value) => JSON.parse(JSON.stringify(value));

test('normalizeCutoutPurchaseContent 正确解析标准数组套餐、相对/绝对资源路径与多行须知', () => {
  const { api } = loadCutoutPurchaseApi({ apiBaseUrl: 'https://example.com/api' });
  const content = plain(api.normalizeCutoutPurchaseContent({
    banner: '/app/cutout/banner.png',
    rules: '1. 购买后立即生效\n2. 仅限本账号使用',
    setmenuList: [
      {
        pkId: 101,
        setmenuPrice: 5,
        setmenuCount: 12,
        setmenuName: '新手首选，轻松体验',
        setmenuTag: '95%用户选择',
        setmenuIcon: '//cdn.example.com/crown.png',
      },
      {
        pkId: '102',
        setmenuPrice: 9.9,
        setmenuCount: 28,
        setmenuName: '高频使用，更加实惠',
        setmenuIcon: 'https://cdn.example.com/diamond.png',
      },
    ],
  }));

  assert.equal(content.bannerUri, 'https://example.com/app/cutout/banner.png');
  assert.deepEqual(content.notices, ['1. 购买后立即生效', '2. 仅限本账号使用']);
  assert.deepEqual(content.noticeItems, [
    { kind: 'ordered-item', index: 1, body: '购买后立即生效' },
    { kind: 'ordered-item', index: 2, body: '仅限本账号使用' },
  ]);
  assert.deepEqual(content.packages, [
    {
      id: '101',
      price: 5,
      priceLabel: '5',
      count: 12,
      description: '新手首选，轻松体验',
      badge: '95%用户选择',
      iconUri: 'https://cdn.example.com/crown.png',
    },
    {
      id: '102',
      price: 9.9,
      priceLabel: '9.9',
      count: 28,
      description: '高频使用，更加实惠',
      iconUri: 'https://cdn.example.com/diamond.png',
    },
  ]);
});

test('normalizeCutoutPurchaseContent 解析后台 <p>+<ol><li> 富文本与内联 style 标签为结构化条目', () => {
  const { api } = loadCutoutPurchaseApi();
  const realHtml =
    '<p>套餐说明：抠图次数支持购买不同档位套餐，具体价格及次数以页面展示为准。</p>' +
    '<ol>' +
    '<li>次数到账：购买成功后，抠图次数将自动充值至当前账号，请注意核对账户余额。</li>' +
    '<li>使用规则：每成功完成一次抠图，将扣除 1 次抠图次数。</li>' +
    '<li>次数累计：多次购买的抠图次数可累计使用，未使用次数保留在当前账号内。</li>' +
    '<li>账号使用：抠图次数仅限当前购买账号使用，不支持转赠、转让或兑换现金。</li>' +
    '<li>退款说明：虚拟权益一经购买并到账，原则上不支持退款，请确认购买套餐后再支付。</li>' +
    '<li>其他说明：如遇到账异常或扣次问题，请联系在线客服处理。</li>' +
    '<li>有效期限：剩余抠图次数永久有效。</li>' +
    '</ol>';

  const content = plain(api.normalizeCutoutPurchaseContent({ rules: realHtml }));
  assert.equal(content.noticeItems.length, 8);
  assert.deepEqual(content.noticeItems[0], {
    kind: 'paragraph',
    text: '套餐说明：抠图次数支持购买不同档位套餐，具体价格及次数以页面展示为准。',
  });
  assert.deepEqual(content.noticeItems[1], {
    kind: 'ordered-item',
    index: 1,
    lead: '次数到账：',
    body: '购买成功后，抠图次数将自动充值至当前账号，请注意核对账户余额。',
  });
  assert.deepEqual(content.noticeItems[7], {
    kind: 'ordered-item',
    index: 7,
    lead: '有效期限：',
    body: '剩余抠图次数永久有效。',
  });

  const styledHtml =
    '<p style="color:#000">套餐说明：内容</p>' +
    '<p>\u200B</p>' +
    '<ol start="2"><li>使用规则：<span style="color:rgba(0,0,0,0.5)">说明正文</span></li></ol>';
  assert.deepEqual(plain(api.normalizeNoticeItems(styledHtml)), [
    { kind: 'paragraph', text: '套餐说明：内容' },
    { kind: 'ordered-item', index: 2, lead: '使用规则：', body: '说明正文' },
  ]);
});

test('normalizeCutoutPurchaseContent 兼容 JSON 字符串化的 setmenuList 与 HTML 规则', () => {
  const { api } = loadCutoutPurchaseApi();
  const content = plain(api.normalizeCutoutPurchaseContent({
    banner: 'https://cdn.example.com/banner.jpg',
    rules: '<p>第一条规则</p><p>第二条规则<br/>第三行</p>',
    setmenuList: JSON.stringify([
      { pkId: 1, setmenuPrice: 20, setmenuCount: 60, setmenuName: '畅享创作' },
    ]),
  }));

  assert.equal(content.bannerUri, 'https://cdn.example.com/banner.jpg');
  assert.deepEqual(content.notices, ['第一条规则', '第二条规则', '第三行']);
  assert.deepEqual(content.noticeItems, [
    { kind: 'paragraph', text: '第一条规则' },
    { kind: 'paragraph', text: '第二条规则' },
    { kind: 'paragraph', text: '第三行' },
  ]);
  assert.equal(content.packages.length, 1);
  assert.equal(content.packages[0].priceLabel, '20');
  assert.equal(content.packages[0].count, 60);
});

test('normalizeCutoutPurchaseContent 在空数据或 JSON 数组规则下提供安全兜底', () => {
  const { api } = loadCutoutPurchaseApi();
  assert.deepEqual(plain(api.normalizeCutoutPurchaseContent(null)), {
    packages: [],
    notices: ['暂无购买须知'],
    noticeItems: [{ kind: 'paragraph', text: '暂无购买须知' }],
  });

  const jsonRulesContent = plain(api.normalizeCutoutPurchaseContent({
    rules: JSON.stringify(['规则 A', '规则 B']),
    setmenuList: 'invalid-json',
  }));
  assert.deepEqual(jsonRulesContent.notices, ['规则 A', '规则 B']);
  assert.deepEqual(jsonRulesContent.packages, []);
});

test('extractCutoutOrderId 兼容字符串、数字、对象与嵌套订单 ID', () => {
  const { api } = loadCutoutPurchaseApi();
  assert.equal(api.extractCutoutOrderId('372906277090131969'), '372906277090131969');
  assert.equal(api.extractCutoutOrderId(9527), '9527');
  assert.equal(api.extractCutoutOrderId({ pkId: '10086' }), '10086');
  assert.equal(api.extractCutoutOrderId({ order: { orderId: '20001' } }), '20001');
  assert.equal(api.extractCutoutOrderId({}), undefined);
});

test('purchaseCutoutPackage 先保存订单再调用支付接口并拉起微信支付', async () => {
  const runtime = loadCutoutPurchaseApi();
  const events = [];

  runtime.setSaveImpl(async (payload) => {
    events.push(['save', payload.setmenuId, payload.orderSource]);
    return { code: '10000', data: '372999999999999999' };
  });
  runtime.setPayImpl(async (id) => {
    events.push(['pay', id]);
    return {
      code: '10000',
      data: {
        partnerId: 'mch-1',
        prepayId: 'prepay-1',
        nonceStr: 'nonce-1',
        timeStamp: 1700000000,
        sign: 'sign-1',
        package: 'Sign=WXPay',
      },
    };
  });

  const res = await runtime.api.purchaseCutoutPackage('101');
  assert.equal(res.orderId, '372999999999999999');
  assert.deepEqual(events, [
    ['save', '101', 1],
    ['pay', '372999999999999999'],
  ]);
  assert.equal(runtime.wechatPayCalls.length, 1);
  assert.deepEqual(plain(runtime.wechatPayCalls[0].config), {
    waitForResult: true,
    resolveOnAppActive: true,
  });
});

test('purchaseCutoutPackage 缺少订单 ID、缺少支付参数或 Web 端时抛出清晰错误', async () => {
  const runtime = loadCutoutPurchaseApi();
  runtime.setSaveImpl(async () => ({ code: '10000', data: {} }));
  await assert.rejects(runtime.api.purchaseCutoutPackage('101'), /缺少订单主键/);

  runtime.setSaveImpl(async () => ({ code: '10000', data: { pkId: '88' } }));
  runtime.setPayImpl(async () => ({ code: '10000', data: {} }));
  await assert.rejects(runtime.api.purchaseCutoutPackage('101'), /未返回微信支付参数/);

  runtime.setPlatform('web');
  await assert.rejects(runtime.api.purchaseCutoutPackage('101'), /Web 端不支持微信支付/);
});
