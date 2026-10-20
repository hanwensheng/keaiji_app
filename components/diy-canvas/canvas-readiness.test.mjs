import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { hookHarness } from '../screens/craft/diy/workspace/test-utils/hook-harness.mjs';
const url = name => new URL(name, import.meta.url);
function pureModule() {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(url('./use-canvas-node-readiness.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, require: () => ({}) });
  return exports;
}
const { updateCanvasNodeState: update } = pureModule();

test('同一节点新实例重新登记后，晚到的旧成功/卸载回调不改变新状态', () => {
  const old = {}, next = {};
  let state = update({}, 'copy', old, false);
  state = update(state, 'copy', old, true);
  assert.equal(state.copy.ready, true);
  state = update(state, 'copy', next, false);
  assert.equal(update(state, 'copy', old, true), state);
  assert.equal(update(state, 'copy', old, null), state);
  assert.equal(state.copy.ready, false);
  state = update(state, 'copy', next, true);
  assert.equal(state.copy.ready, true);
  state = update(state, 'copy', next, null);
  assert.equal(state.copy, undefined);
  assert.equal(update(state, 'copy', next, true), state);
});

test('reporter 换源与卸载后拒绝旧回调，同键重新挂载使用新实例', () => {
  const events = [], report = (...args) => events.push(args);
  const make = () => hookHarness(url('./use-canvas-node-readiness.ts'), 'useCanvasNodeReporter', {});
  const h = make();
  const old = h.render('uri-a', report);
  assert.equal(events.at(-1)[2], false);
  const oldInstance = events.at(-1)[1];
  const next = h.render('uri-b', report);
  const count = events.length;
  old(); assert.equal(events.length, count);
  next(); assert.equal(events.at(-1)[2], true);
  h.unmount(); const afterUnmount = events.length;
  next(); assert.equal(events.length, afterUnmount);
  const remount = make(); remount.render('uri-a', report);
  assert.notEqual(events.at(-1)[1], oldInstance);
});

test('多个副本独立就绪；删除不阻塞，新副本重新等待', () => {
  const h = hookHarness(url('./use-canvas-node-readiness.ts'), 'useCanvasNodeReadiness', {});
  const a = {}, b = {};
  let result = h.render(['a', 'b']);
  result.onNodeState('a', a, false); result.onNodeState('a', a, true);
  assert.equal(h.render(['a', 'b']).ready, false);
  assert.equal(h.render(['a']).ready, true);
  result.onNodeState('b', b, false); result.onNodeState('b', b, true);
  assert.equal(h.render(['a', 'b']).ready, true);
  result.onNodeState('b', b, null);
  assert.equal(h.render(['a', 'b']).ready, false);
});

test('所有节点完成后跨两帧才允许截图；换版和卸载取消旧帧', () => {
  let id = 0;
  const frames = new Map();
  const h = hookHarness(url('./use-canvas-committed-ready.ts'), 'useCanvasCommittedReady', {}, {
    requestAnimationFrame: callback => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: key => frames.delete(key),
  });
  const step = () => { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback()); };
  assert.equal(h.render(true, 'v1'), false);
  step(); assert.equal(h.render(true, 'v1'), false);
  step(); assert.equal(h.render(true, 'v1'), true);
  assert.equal(h.render(true, 'v2'), false);
  step(); const late = [...frames.values()][0];
  assert.equal(h.render(false, 'v2'), false);
  late(); assert.equal(h.render(false, 'v2'), false);
  assert.equal(frames.size, 0);
  h.render(true, 'v3'); h.unmount(); assert.equal(frames.size, 0);
});
