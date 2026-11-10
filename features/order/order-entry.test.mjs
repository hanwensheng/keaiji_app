import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.createSourceFile('repository.ts', readFileSync(new URL('./repository.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
function loadFunction(name, context) {
  const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  const code = ts.transpileModule(declaration.getText(source).replace('export ', ''), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code + '\n' + name, context);
}

test('同一草稿重复发起购买时每次创建订单，继续支付使用指定订单', async () => {
  const saves = [], payments = [], cached = [{ orderId: 'old', status: 'pending-payment', product: { draftId: 'draft' } }];
  let sequence = 0;
  const context = {
    getAccessToken: () => 'token', getCurrentAccountStorageScope: async () => 'account',
    createOrderNo: () => 'new-' + ++sequence,
    buildRemoteCreatePayload: async (_, orderNo) => ({ payload: { orderNo } }),
    orderApi: { save: async payload => { saves.push(payload.orderNo); return { orderId: payload.orderNo }; },
      pay: async id => { payments.push(id); return {}; } },
    unwrapApiResult: value => value, mapRemoteOrder: raw => ({ orderId: raw.orderId, product: {} }),
    attachDraftIdToOrder: order => order, mergeOrderProductSnapshot: (remote, saved) => ({ ...remote, ...saved }),
    mergeOrdersIntoCache: async () => {}, notifyOrderRecordUpdated: () => {}, debugOrder: () => {},
    toApiId: value => value, resolveRemoteOrderIdentifier: order => order.orderId,
    handleWechatPay: async () => ({}), getWechatPayResultExtraInfo: () => '',
    readStoredOrderRecords: async () => cached,
  };
  const create = loadFunction('createPaidOrder', context);
  const pay = loadFunction('payOrder', context);
  const input = { sourceDraftId: 'draft', product: {}, address: {}, quantity: 1 };
  await create(input); await create(input); await pay('old');
  assert.deepEqual(saves, ['new-1', 'new-2']);
  assert.deepEqual(payments, ['new-1', 'new-2', 'old']);
});
