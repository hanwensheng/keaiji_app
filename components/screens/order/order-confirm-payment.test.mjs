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

test('支付锁保持期间调价弹窗可确认或取消，结束报价等待', async () => {
  const nodes = {};
  let dialog;
  function find(node) {
    if (ts.isVariableDeclaration(node)) nodes[node.name.getText(source)] = node.initializer?.getText(source);
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'DiyMissingForegroundDialog') dialog = node.getText(source);
    ts.forEachChild(node, find);
  }
  find(source);
  for (const accepted of [true, false]) {
    const context = { useCallback: fn => fn, priceChangeResolverRef: { current: null },
      priceChangeProduct: null, paySubmitting: true,
      setPriceChangeProduct: value => { context.priceChangeProduct = value; },
      router: { back: () => {} },
      DiyMissingForegroundDialog: 'Dialog',
      __jsx: (type, props) => ({ type, props }) };
    const evaluate = expression => vm.runInNewContext(ts.transpileModule('(' + expression + ')', {
      compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: '__jsx' },
      fileName: 'dialog.tsx',
    }).outputText, context);
    const pending = evaluate(nodes.confirmPriceChange)(undefined, { unitSalePrice: 80 });
    context.handlePriceChangeConfirm = evaluate(nodes.handlePriceChangeConfirm);
    context.handlePriceChangeCancel = evaluate(nodes.handlePriceChangeCancel);
    const { props } = evaluate(dialog);
    assert.equal(props.visible, true);
    assert.equal(props.submitting, false, '等待用户选择时不能让支付锁禁用弹窗');
    (accepted ? props.onConfirm : props.onCancel)();
    assert.equal(await pending, accepted);
    assert.equal(context.priceChangeProduct, null);
  }
});
function setup(createOrder) {
  const busy = [], routes = [], toasts = [];
  const context = { Error, paySubmittingRef: { current: false }, product: { draftId: 'draft' }, draftId: 'draft',
    isSyncingLatestPrice: false, acceptedProductRef: { current: null },
    resolveLatestOrderProductPrices: async product => product, setProduct: () => {},
    hasOrderPriceChanged: () => false, confirmPriceChange: async () => true,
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

test('查价中连续点击不下单；调价取消不上传，重试确认使用新价', async () => {
  const gate = deferred(); const inputs = [];
  const h = setup(async input => { inputs.push(input); return { orderId: 'new', status: 'pending-shipment' }; });
  const latest = { draftId: 'draft', unitSalePrice: 120 };
  h.context.resolveLatestOrderProductPrices = () => gate.promise;
  h.context.hasOrderPriceChanged = (a, b) => a.unitSalePrice !== b.unitSalePrice;
  h.context.confirmPriceChange = async () => false;
  const first = h.run(); await h.run(); assert.equal(inputs.length, 0);
  gate.resolve(latest); await first;
  assert.equal(inputs.length, 0); assert.equal(h.context.paySubmittingRef.current, false);
  h.context.confirmPriceChange = async () => true;
  await h.run(); assert.equal(inputs.length, 1); assert.equal(inputs[0].product, latest);
});

test('查价失败不下单并释放锁；入页同步中也不能支付', async () => {
  let creates = 0;
  const h = setup(async () => { creates++; });
  h.context.resolveLatestOrderProductPrices = async () => { throw new Error('查价失败'); };
  await h.run(); assert.equal(creates, 0); assert.deepEqual(h.toasts, ['查价失败']);
  assert.equal(h.context.paySubmittingRef.current, false);
  h.context.isSyncingLatestPrice = true; await h.run(); assert.equal(h.toasts.length, 1);
});

test('同一草稿重新聚焦保持预览，支付中聚焦不读取或清空草稿', async () => {
  let focus;
  function find(node) {
    if (ts.isArrowFunction(node) && node.body.getText(source).includes('const sourceKey =') &&
      !node.body.getText(source).includes('export function')) focus = node.getText(source);
    ts.forEachChild(node, find);
  }
  find(source);
  const writes = []; let reads = 0;
  const product = { unitSalePrice: 80 };
  const context = { getAccessToken: () => 'token', paySubmittingRef: { current: false },
    draftId: 'draft', orderId: undefined, orderProduct: undefined,
    loadedSourceRef: { current: 'draft:draft' }, acceptedProductRef: { current: product },
    setProduct: value => writes.push(value), setDraftHydrated: () => {}, setFailedPreviewUri: () => {},
    setIsSyncingLatestPrice: () => {}, loadDiyDraft: async () => { reads++; return {}; },
    getProductSourceFromDraft: () => product, resolveLatestOrderProductPrices: async () => product,
    hasOrderPriceChanged: () => false, showToast: () => {} };
  const run = vm.runInNewContext(ts.transpileModule('(' + focus + ')', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  run(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 1); assert.ok(writes.length > 0); assert.equal(writes.includes(null), false);
  writes.length = 0; context.paySubmittingRef.current = true; run();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 1); assert.equal(writes.length, 0);
});

test('待支付订单只有设计、价格、数量、收货信息一致才复用', () => {
  const repository = ts.createSourceFile('repository.ts', readFileSync(new URL('../../../features/order/repository.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  let predicate;
  function find(node) {
    if (ts.isArrowFunction(node) && node.body.getText(repository).startsWith('order.product.designSignature ===')) predicate = node.getText(repository);
    ts.forEachChild(node, find);
  }
  find(repository);
  const product = { unitSalePrice: 80 };
  const address = { recipientName: '测试', phone: '123', region: '地区', addressLine: '街道' };
  const context = { currentDesignSignature: 'design', phaseOneInput: { product, quantity: 1, address },
    hasOrderPriceChanged: (a, b) => a.unitSalePrice !== b.unitSalePrice, normalizePhoneNumber: p => p };
  const matches = vm.runInNewContext('(' + predicate + ')', context);
  const order = { product: { ...product, designSignature: 'design' }, quantity: 1, address };
  assert.equal(matches(order), true);
  assert.equal(matches({ ...order, address: { ...address, region: '', addressLine: address.region + address.addressLine } }), true);
  for (const changed of [{ product: { ...order.product, unitSalePrice: 70 } }, { quantity: 2 },
    { product: { ...order.product, designSignature: 'old' } }, { address: { ...address, addressLine: '新街道' } }]) {
    assert.equal(matches({ ...order, ...changed }), false);
  }
});


test('弹窗确认期间再次调价，下一弹窗与下单使用新报价', async () => {
  const inputs = [], dialogs = [], shown = [];
  const h = setup(async input => { inputs.push(input); return { orderId: 'new', status: 'pending-shipment' }; });
  const quotes = [80, 90, 110, 110];
  h.context.product = { draftId: 'draft', unitSalePrice: 70 };
  h.context.resolveLatestOrderProductPrices = async product => ({ ...product, unitSalePrice: quotes.shift() });
  h.context.hasOrderPriceChanged = (a, b) => a.unitSalePrice !== b.unitSalePrice;
  h.context.setProduct = product => shown.push(product.unitSalePrice);
  h.context.confirmPriceChange = async (a, b) => { dialogs.push([a.unitSalePrice, b.unitSalePrice]); return true; };
  await h.run();
  assert.deepEqual(dialogs, [[70, 80], [80, 90], [90, 110]]);
  assert.deepEqual(shown, [80, 90, 110, 110]);
  assert.equal(inputs.length, 1); assert.equal(inputs[0].product.unitSalePrice, 110);
});
