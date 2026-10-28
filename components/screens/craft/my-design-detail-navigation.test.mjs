import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function parse(file) {
  return ts.createSourceFile(file, readFileSync(new URL(file, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function find(source, predicate) {
  let result;
  function visit(node) {
    if (predicate(node)) result = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(result, '未找到生产回调');
  return result;
}
function run(expression, context) {
  return vm.runInNewContext(ts.transpileModule('(' + expression + ')', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
}
const detail = parse('./my-design-detail-screen.tsx');
const back = find(detail, node => ts.isVariableDeclaration(node) &&
  node.name.getText(detail) === 'goBackToMyDesigns').initializer.getText(detail);
const home = parse('./select-craft-screen.tsx');
const open = find(home, node => ts.isJsxAttribute(node) &&
  node.name.getText(home) === 'onPressItem').initializer.expression.getText(home);

test('进入详情前先清除支付上下文并准备底下列表路由，不在原生返回期间重新导航', () => {
  const events = [];
  const params = { draftId: 'paid', preserveSubmittedDraft: '1', submitOnReady: '1' };
  const onOpen = run(open, { router: {
    setParams: patch => { Object.assign(params, patch); events.push('prepare'); },
    push: route => { events.push('push'); assert.equal(route.params.designId, 'remote-design'); },
  } });
  onOpen('remote-design');
  assert.deepEqual(events, ['prepare', 'push']);
  assert.equal(params.tab, 'my-designs');
  for (const key of ['draftId', 'model', 'brand', 'preserveSubmittedDraft', 'submitOnReady']) {
    assert.equal(params[key], undefined);
  }
  // 禁止重新引入取消原生 pop 再 replace 的返回方式。
  assert.doesNotMatch(detail.text, /usePreventRemove|beforeRemove/);
});

test('有上一页时页面按钮只执行一次 back，不替换首页或重新进入详情', () => {
  const events = [];
  const onBack = run(back, { useCallback: fn => fn, router: {
    canGoBack: () => true, back: () => events.push('back'), replace: () => events.push('replace'),
  } });
  onBack();
  assert.deepEqual(events, ['back']);
});

test('外部直接进入详情且无上一页时才替换为我的设计列表', () => {
  const routes = [];
  const onBack = run(back, { useCallback: fn => fn, router: {
    canGoBack: () => false, back: () => assert.fail('没有上一页'), replace: route => routes.push(route),
  } });
  onBack();
  assert.equal(routes.length, 1);
  assert.equal(routes[0].pathname, '/home');
  assert.equal(routes[0].params.tab, 'my-designs');
});
