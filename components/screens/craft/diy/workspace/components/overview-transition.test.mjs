import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hookHarness, settle } from '../test-utils/hook-harness.mjs';
function harness(reduced = false) {
  let id = 0, removed = false;
  const timers = new Map(), animations = [];
  let motionChanged;
  class Value { constructor(value) { this.value = value; } setValue(value) { this.value = value; } stopAnimation() {} }
  const h = hookHarness(new URL('./use-overview-transition.ts', import.meta.url), 'useOverviewTransition', {
    'react-native': { Animated: { Value, timing(value, config) { return { start(callback) { animations.push({ value, config, callback }); } }; } },
      AccessibilityInfo: { isReduceMotionEnabled: async () => reduced,
        addEventListener(_event, callback) { motionChanged = callback; return { remove() { removed = true; } }; } } },
  }, { setTimeout(callback, delay) { timers.set(++id, { callback, delay }); return id; }, clearTimeout(key) { timers.delete(key); } });
  return { ...h, timers, animations, motionChanged: value => motionChanged(value), get removed() { return removed; } };
}
test('快速恢复不闪 loading，画布完成后用原生 180ms 淡出', () => {
  const h = harness();
  assert.equal(h.render(false).showRecovery, false);
  assert.equal([...h.timers.values()][0].delay, 160);
  assert.equal(h.render(true).showRecovery, false);
  assert.equal(h.timers.size, 0);
  assert.equal(h.animations.at(-1).config.duration, 180);
  assert.equal(h.animations.at(-1).config.useNativeDriver, true);
  assert.equal(h.render(true).hidden, false);
  h.animations.at(-1).callback({ finished: true });
  assert.equal(h.render(true).hidden, true);
});
test('慢恢复延迟显示提示，场景变化/卸载后的旧完成不能隐藏新占位', () => {
  const h = harness();
  h.render(false); [...h.timers.values()][0].callback();
  assert.equal(h.render(false).showRecovery, true);
  h.render(true); const late = h.animations.at(-1).callback;
  h.render(false); late({ finished: true });
  assert.equal(h.render(false).hidden, false);
  h.render(true); const disposed = h.animations.at(-1).callback;
  h.unmount(); disposed({ finished: true });
  assert.equal(h.removed, true); assert.equal(h.timers.size, 0);
});
test('系统减少动态效果设置和后续变化生效', async () => {
  const h = harness(true);
  h.render(false); await settle(); h.render(true);
  assert.equal(h.animations.at(-1).config.duration, 0);
  h.motionChanged(false); h.render(true);
  assert.equal(h.animations.at(-1).config.duration, 180);
});
