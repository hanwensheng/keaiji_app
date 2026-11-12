/** 执行页面支付入口；订单/微信边界全部替换，不产生真实订单。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { deferred } from '../craft/diy/workspace/test-utils/hook-harness.mjs';
const source = ts.createSourceFile('screen.tsx', readFileSync(new URL('./order-confirm-screen.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'handlePayNow') callback = node.initializer.getText(source);
  ts.forEachChild(node, visit);
}
visit(source);

function setup(createOrder) {
  const busy = [], routes = [], toasts = [];
  const context = { Error, paySubmittingRef: { current: false }, product: { draftId: 'draft' }, draftId: 'draft',
    isSyncingLatestPrice: false,
    resolveLatestOrderProductPrices: async product => product, setProduct: () => {},
    needsPreviewRecovery: false, draftHydrated: true, activeAddress: {}, quantity: 1, createOrder, setPaySubmitting: value => busy.push(value),
    showToast: value => toasts.push(value), router: { replace: value => routes.push(value) },
    isPaymentConfirmedOrderStatus: status => status === 'pending-shipment',
    isPendingPaymentOrderError: error => error?.orderId, getPaymentConfirmedMessage: () => '已支付' };
  const run = vm.runInNewContext(ts.transpileModule('(' + callback + ')', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { run, context, busy, routes, toasts };
}

test('连续支付点击只创建一个操作；失败释放锁并允许重试', async () => {
  const gate = deferred(); let creates = 0;
  const h = setup(async () => { creates++; return gate.promise; });
  const first = h.run(); await Promise.resolve(); await h.run();
  assert.equal(creates, 1); assert.deepEqual(h.busy, [true]);
  gate.reject(new Error('上传失败')); await first;
  assert.equal(h.context.paySubmittingRef.current, false);
  assert.deepEqual(h.busy, [true, false]); assert.deepEqual(h.toasts, ['上传失败']);
  h.context.createOrder = async () => { creates++; return { orderId: 'existing-order', status: 'pending-shipment' }; };
  await h.run(); assert.equal(creates, 2); assert.equal(h.routes[0].pathname, '/order-success');
});

test('没有地址不上传，取消支付保留待支付订单入口', async () => {
  let creates = 0;
  const h = setup(async () => { creates++; throw { orderId: 'pending', message: '支付取消' }; });
  h.context.activeAddress = undefined; await h.run(); assert.equal(creates, 0);
  h.context.activeAddress = {}; await h.run();
  assert.equal(h.routes[0].pathname, '/order-detail'); assert.equal(h.routes[0].params.orderId, 'pending');
  assert.equal(h.context.paySubmittingRef.current, false);
});


test('设计预览缺失或加载失败时不上传不下单，提示先重新生成', async () => {
  let creates = 0;
  const h = setup(async () => { creates++; });
  h.context.needsPreviewRecovery = true;
  await h.run();
  assert.equal(creates, 0);
  assert.match(h.toasts[0], /重新生成/);
  assert.equal(h.context.paySubmittingRef.current, false);
});

test('草稿尚未读取完成时，旧页面商品也不能启动支付', async () => {
  let creates = 0;
  const h = setup(async () => { creates++; });
  h.context.draftHydrated = false;
  await h.run(); assert.equal(creates, 0);
  assert.match(h.toasts[0], /加载中/);
});

test('查价中连续点击不下单；价格涨跌均无需弹窗直接使用最新报价支付', async () => {
  for (const price of [120, 60]) {
    const gate = deferred(); const inputs = [], shown = [];
    const h = setup(async input => { inputs.push(input); return { orderId: 'new', status: 'pending-shipment' }; });
    h.context.product = { draftId: 'draft', unitSalePrice: 80 };
    const latest = { draftId: 'draft', unitSalePrice: price };
    h.context.resolveLatestOrderProductPrices = () => gate.promise;
    h.context.setProduct = product => shown.push(product);
    const first = h.run(); await h.run(); assert.equal(inputs.length, 0);
    gate.resolve(latest); await first;
    assert.equal(inputs.length, 1); assert.equal(inputs[0].product, latest);
    assert.deepEqual(shown, [latest]);
    assert.equal(h.context.paySubmittingRef.current, false);
    assert.equal(h.routes[0].pathname, '/order-success');
  }
});

test('查价失败不下单并释放锁；入页同步中也不能支付', async () => {
  let creates = 0;
  const h = setup(async () => { creates++; });
  h.context.resolveLatestOrderProductPrices = async () => { throw new Error('查价失败'); };
  await h.run(); assert.equal(creates, 0); assert.deepEqual(h.toasts, ['查价失败']);
  assert.equal(h.context.paySubmittingRef.current, false);
  h.context.isSyncingLatestPrice = true; await h.run(); assert.equal(h.toasts.length, 1);
});

test('重新聚焦静默更新价格并保持预览，支付中不读取或清空草稿', async () => {
  let focus;
  function find(node) {
    if (ts.isArrowFunction(node) && node.body.getText(source).includes('const sourceKey =') &&
      !node.body.getText(source).includes('export function')) focus = node.getText(source);
    ts.forEachChild(node, find);
  }
  find(source);
  const writes = []; let reads = 0;
  const product = { unitSalePrice: 80 };
  const latest = { ...product, unitSalePrice: 120 };
  const context = { getAccessToken: () => 'token', paySubmittingRef: { current: false },
    draftId: 'draft', orderId: undefined, orderProduct: undefined,
    loadedSourceRef: { current: 'draft:draft' },
    setProduct: value => writes.push(value), setDraftHydrated: () => {}, setFailedPreviewUri: () => {},
    setIsSyncingLatestPrice: () => {}, loadDiyDraft: async () => { reads++; return {}; },
    getProductSourceFromDraft: () => product, resolveLatestOrderProductPrices: async () => latest,
    showToast: () => {} };
  const run = vm.runInNewContext(ts.transpileModule('(' + focus + ')', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  run(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 1); assert.ok(writes.length > 0); assert.equal(writes.includes(null), false);
  assert.equal(writes.at(-1), latest);
  writes.length = 0; context.paySubmittingRef.current = true; run();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 1); assert.equal(writes.length, 0);
});
