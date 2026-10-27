import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function setup(effect = { price: 30 }, material = { casePrice: 50, ringPrice: 10 }) {
  const module = { exports: {} };
  const source = readFileSync(new URL('./pricing.ts', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    { exports: module.exports, require: () => ({ getCatalogEffectById: async () => effect, getCatalogMaterialById: async () => material }) });
  return module.exports;
}
const base = { effectId: 'effect', materialId: 'material', isRing: 0, effectPrice: 20, materialPrice: 50, unitSalePrice: 70, previewUri: 'preview' };
test('单层/带磁环按实际规格计算；保持设计和图片不变，检测涨跌及分项变动', async () => {
  const pricing = setup();
  const plain = await pricing.resolveLatestOrderProductPrices(base);
  assert.equal(plain.unitSalePrice, 80); assert.equal(plain.previewUri, 'preview');
  assert.equal((await pricing.resolveLatestOrderProductPrices({ ...base, isRing: 1 })).unitSalePrice, 90);
  assert.equal(pricing.hasOrderPriceChanged(base, plain), true);
  assert.equal(pricing.hasOrderPriceChanged(plain, base), true);
  assert.equal(pricing.hasOrderPriceChanged(base, { ...base }), false);
  assert.equal(pricing.hasOrderPriceChanged(base, { ...base, effectPrice: 10, materialPrice: 60 }), true);
});
test('任何接口失败、缺价、负价、缺少规格均不能用旧价下单；零元价格有效', async () => {
  for (const [effect, material] of [[null, { casePrice: 50 }], [{ price: 30 }, null], [{}, { casePrice: 50 }], [{ price: -1 }, { casePrice: 50 }]]) {
    await assert.rejects(setup(effect, material).resolveLatestOrderProductPrices(base));
  }
  await assert.rejects(setup().resolveLatestOrderProductPrices({ ...base, effectId: undefined }));
  await assert.rejects(setup().resolveLatestOrderProductPrices({ ...base, isRing: undefined }));
  await assert.rejects(setup({ price: 30 }, { casePrice: 50 }).resolveLatestOrderProductPrices({ ...base, isRing: 1 }));
  assert.equal((await setup({ price: 0 }, { casePrice: 0 }).resolveLatestOrderProductPrices(base)).unitSalePrice, 0);
});

test('每次核价重新调用两个接口，附带不同请求标识并禁止缓存', async () => {
  const calls = []; let price = 30;
  const exports = {};
  const catalog = {
    getCatalogEffectById: async (...args) => { calls.push(args); return { price }; },
    getCatalogMaterialById: async (...args) => { calls.push(args); return { casePrice: price }; },
  };
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('./pricing.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, require: () => catalog });
  assert.equal((await exports.resolveLatestOrderProductPrices(base)).unitSalePrice, 60);
  price = 50;
  assert.equal((await exports.resolveLatestOrderProductPrices(base)).unitSalePrice, 100);
  assert.equal(calls.length, 4);
  assert.notEqual(calls[0][2].params._quote, calls[2][2].params._quote);
  for (const call of calls) assert.equal(call[2].headers['Cache-Control'], 'no-cache, no-store');
});
