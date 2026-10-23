import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hookHarness } from '../test-utils/hook-harness.mjs';
function harness() {
  let id = 0, now = 0;
  const timers = new Map();
  const h = hookHarness(new URL('./use-overview-transition.ts', import.meta.url), 'useOverviewTransition', {}, {
    Date: { now: () => now },
    setTimeout(callback, delay) { timers.set(++id, { callback, delay }); return id; },
    clearTimeout(key) { timers.delete(key); },
  });
  return { ...h, timers, time: value => { now = value; }, next: () => [...timers.values()].at(-1) };
}
test('快速恢复也保持占位至少 480ms，直接交接且没有动画依赖', () => {
  const h = harness();
  assert.equal(h.render(false).showRecovery, false);
  assert.equal(h.next().delay, 160);
  h.time(100);
  assert.equal(h.render(true).hidden, false);
  assert.equal(h.next().delay, 380);
  h.next().callback();
  assert.equal(h.render(true).hidden, true);
});
test('慢恢复显示提示后保持提示，连续就绪 120ms 才移除', () => {
  const h = harness();
  h.render(false); h.next().callback();
  assert.equal(h.render(false).showRecovery, true);
  h.time(1000); h.render(true);
  assert.equal(h.next().delay, 120);
  assert.equal(h.render(true).showRecovery, true);
  h.next().callback();
  assert.equal(h.render(true).hidden, true);
});
test('就绪反复与卸载使旧回调失效，不提前揭开尚未准备好的画布', () => {
  const h = harness();
  h.render(false); h.render(true);
  const late = h.next().callback;
  h.render(false); late();
  assert.equal(h.render(false).hidden, false);
  h.render(true); const disposed = h.next().callback;
  h.unmount(); disposed();
  assert.equal(h.timers.size, 0);
});
test('首次已经就绪仍先保留占位，隐藏后失去就绪立即恢复遮挡', () => {
  const h = harness();
  assert.equal(h.render(true).hidden, false);
  assert.equal(h.next().delay, 480);
  h.next().callback();
  assert.equal(h.render(true).hidden, true);
  assert.equal(h.render(false).hidden, false);
});

test('恢复提示保持到真实画布稳定交接，卸载后迟到回调不能复活提示', () => {
  const h = harness();
  h.render(false);
  h.next().callback();
  assert.equal(h.render(false).showRecovery, true);
  h.time(1000); h.render(true);
  assert.equal(h.render(true).showRecovery, true);
  h.next().callback();
  assert.equal(h.render(true).hidden, true);
  assert.equal(h.render(true).showRecovery, false);
  const cancelled = harness();
  cancelled.render(false);
  const late = cancelled.next().callback;
  cancelled.unmount(); late();
  assert.equal(cancelled.timers.size, 0);
});
