import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function parse(path) {
  return ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function find(source, predicate) {
  let found;
  function visit(node) {
    if (predicate(node)) found = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(found);
  return found;
}
function evaluate(code, context) {
  return vm.runInNewContext(ts.transpileModule(code, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  } }).outputText, context);
}

test('订单列表和详情使用同一支付截止时间，过期均归零，不额外延长', () => {
  const ui = parse('../../order/order-ui.tsx');
  const hook = find(ui, n => ts.isFunctionDeclaration(n) && n.name?.text === 'useCountdownLabel');
  const now = Date.parse('2026-10-28T10:00:00Z');
  const context = { exports: {}, Date: { now: () => now },
    useState: () => [now], useEffect: () => {}, useMemo: fn => fn() };
  // 保留 Date 构造器，固定 hook 的当前时间。
  context.Date = class extends Date { static now() { return now; } };
  evaluate(hook.getText(ui), context);
  for (const file of ['./my-orders-screen.tsx', './order-detail-screen.tsx']) {
    const source = parse(file);
    const initializer = find(source, n => ts.isVariableDeclaration(n) &&
      n.name.getText(source) === 'paymentCountdown').initializer.getText(source);
    for (const [offset, expected] of [[60000, '00:01:00'], [-1, '00:00:00']]) {
      context.order = { paymentDeadlineAt: new Date(now + offset).toISOString() };
      assert.equal(evaluate(initializer, context), expected, file);
    }
  }
});
