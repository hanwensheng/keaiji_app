import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.createSourceFile('success.tsx',
  readFileSync(new URL('./order-success-screen.tsx', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'goBackToMyDesigns') {
    callback = node.initializer.getText(source);
  }
  ts.forEachChild(node, visit);
}
visit(source);

test('支付成功返回首页选择我的设计，清除草稿上下文且连续点击只跳转一次', () => {
  const frames = [], routes = [];
  const params = { draftId: 'paid', preserveSubmittedDraft: '1', submitOnReady: '1' };
  let allowed = false;
  const run = vm.runInNewContext(ts.transpileModule('(' + callback + ')', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    returningRef: { current: false }, setAllowRemove: value => { allowed = value; },
    requestAnimationFrame: fn => frames.push(fn),
    router: { replace: route => { assert.equal(allowed, true); routes.push(route); Object.assign(params, route.params); } },
  });
  run(); run();
  assert.equal(frames.length, 1);
  frames.shift()();
  assert.equal(routes.length, 1);
  assert.equal(routes[0].pathname, '/home');
  assert.equal(params.tab, 'my-designs');
  for (const key of ['draftId', 'model', 'brand', 'preserveSubmittedDraft', 'submitOnReady']) {
    assert.equal(params[key], undefined);
  }
});
