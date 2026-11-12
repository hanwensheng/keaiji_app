import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import babel from '@babel/core';

function harness() {
  const slots = [], effects = [];
  let cursor = 0, now = 100;
  const equal = (a, b) => a?.length === b?.length && a.every((value, i) => Object.is(value, b[i]));
  function memo(callback, deps) {
    const index = cursor++;
    if (!slots[index] || !equal(slots[index].deps, deps)) slots[index] = { value: callback(), deps };
    return slots[index].value;
  }
  function gesture(type) {
    const result = { type, events: {}, config: {} };
    for (const name of ['enabled', 'runOnJS', 'minPointers', 'maxPointers', 'minDistance', 'numberOfTaps', 'maxDistance']) {
      result[name] = (value) => { result.config[name] = value; return result; };
    }
    for (const name of ['onStart', 'onUpdate', 'onFinalize', 'onEnd']) {
      result[name] = (callback) => { result.events[name] = name === 'onFinalize' ? (event = { oldState: 4, state: 5 }) => callback(event) : callback; return result; };
    }
    return result;
  }
  const Gesture = Object.fromEntries(['Pan', 'Pinch', 'Rotation', 'Tap'].map((name) => [name, () => gesture(name)]));
  for (const name of ['Simultaneous', 'Exclusive']) Gesture[name] = (...children) => ({ type: name, children });
  const module = { exports: {} };
  // 与生产一致执行 worklet Babel 转换；纯 TypeScript 转译会遗漏闭包捕获快照的回归。
  const code = babel.transformSync(readFileSync(new URL('./use-canvas-selection-gestures.ts', import.meta.url), 'utf8'), {
    filename: new URL('./use-canvas-selection-gestures.ts', import.meta.url).pathname, configFile: false, babelrc: false,
    presets: ['@babel/preset-typescript'],
    plugins: ['react-native-reanimated/plugin', '@babel/plugin-transform-modules-commonjs'],
  }).code;
  const dependencies = {
    react: { useMemo: memo, useCallback: (callback, deps) => memo(() => callback, deps),
      useRef(value) { const i = cursor++; if (!slots[i]) slots[i] = { current: value }; return slots[i]; },
      useEffect(callback, deps) {
        const i = cursor++;
        if (!slots[i] || !equal(slots[i].deps, deps)) { effects.push(callback); slots[i] = { deps }; }
      } },
    'react-native-gesture-handler': { Gesture, State: { ACTIVE: 4 } },
  };
  runInNewContext(code, { module, exports: module.exports, Date: { now: () => now }, global: { Error }, require: (name) => {
    if (!(name in dependencies)) throw new Error('未提供依赖：' + name);
    return dependencies[name];
  } });
  return { render(props) { cursor = 0; const value = module.exports.useCanvasSelectionGestures(props);
    effects.splice(0).forEach((effect) => effect()); return value; }, time(value) { now = value; } };
}
const a = { id: 'a', type: 'image', transform: { x: 10, y: 20, width: 100, height: 200, rotation: 30 } };
function options(log) { return { element: a, renderScale: 2, gestureScale: 2,
  onBeginGesture: () => log.push(['begin']), onUpdateTransform: (patch) => log.push(['update', { ...patch }]),
  onFinishGesture: () => log.push(['finish']) }; }
const drag = (value) => value.rootGesture.children[0].children[0];
const taps = (value) => value.rootGesture.children[0].children.slice(1);
const multi = (value) => value.rootGesture.children[1].children;

test('拖动按手势比例映射，节流后末次 patch 先于 finish 提交', () => {
  const h = harness(), log = [];
  const g = drag(h.render(options(log)));
  assert.equal(g.config.minDistance, 2);
  g.events.onStart(); g.events.onUpdate({ translationX: 20, translationY: 40 });
  h.time(105); g.events.onUpdate({ translationX: 40, translationY: 60 });
  assert.equal(log.length, 2);
  g.events.onFinalize();
  assert.deepEqual(log, [['begin'], ['update', { x: 20, y: 40 }], ['update', { x: 30, y: 50 }], ['finish']]);
});

test('多指平移缩放旋转共用一次快照，最后一个子手势结束才提交', () => {
  const h = harness(), log = [];
  const [pan, pinch, rotate] = multi(h.render(options(log)));
  for (const g of [pan, pinch, rotate]) g.events.onStart();
  pan.events.onUpdate({ translationX: 20, translationY: 40 });
  h.time(120); pinch.events.onUpdate({ scale: 2 });
  h.time(140); rotate.events.onUpdate({ rotation: Math.PI / 2 });
  pan.events.onFinalize(); pinch.events.onFinalize();
  assert.equal(log.filter(([name]) => name === 'begin').length, 1);
  assert.equal(log.filter(([name]) => name === 'finish').length, 0);
  assert.deepEqual(log.at(-1), ['update', { width: 200, height: 400, x: -30, y: -60, rotation: 120 }]);
  rotate.events.onFinalize(); assert.deepEqual(log.at(-1), ['finish']);
});

test('同类型元素更新和新回调不重建 handler；读取最新元素快照与回调', () => {
  const h = harness(), firstLog = [], nextLog = [];
  const first = h.render({ ...options(firstLog), onDoubleTap() {}, onPressSelectedText() {} });
  const next = h.render({ ...options(nextLog), element: { ...a, id: 'b', transform: { ...a.transform, x: 80 } },
    onDoubleTap: () => nextLog.push(['double']), onPressSelectedText: () => nextLog.push(['text']) });
  assert.equal(first.resizeGesture, next.resizeGesture);
  assert.equal(first.rootGesture, next.rootGesture);
  drag(next).events.onStart(); drag(next).events.onUpdate({ translationX: 20, translationY: 0 });
  drag(next).events.onFinalize();
  taps(next)[0].events.onEnd({}, true); taps(next)[1].events.onEnd({}, true);
  assert.deepEqual(firstLog, []);
  assert.deepEqual(nextLog, [['begin'], ['update', { x: 90, y: 20 }], ['finish'], ['double'], ['text']]);
});

test('图片保持比例缩放，文字独立缩放；禁用/点击能力变化重建识别器配置', () => {
  const h = harness(), log = [], opts = options(log);
  const image = h.render({ ...opts, element: { ...a, transform: { ...a.transform, rotation: 0 } } });
  image.resizeGesture.events.onStart(); image.resizeGesture.events.onUpdate({ translationX: 20, translationY: 0 });
  image.resizeGesture.events.onFinalize();
  assert.equal(log[1][0], 'update');
  assert.ok(Math.abs(log[1][1].width - 102) < 1e-9);
  assert.ok(Math.abs(log[1][1].height - 204) < 1e-9);
  assert.ok(Math.abs(log[1][1].y - 16) < 1e-9);
  const text = h.render({ ...opts, element: { ...a, type: 'text' } });
  assert.notEqual(image.resizeGesture, text.resizeGesture);
  h.time(140); text.resizeGesture.events.onStart(); text.resizeGesture.events.onUpdate({ translationX: 20, translationY: 0 });
  text.resizeGesture.events.onFinalize();
  assert.deepEqual(log.at(-2), ['update', { width: 110, height: 200, y: 20 }]);
  const disabled = h.render({ ...opts, disabled: true, onDoubleTap() {} });
  assert.equal(drag(disabled).config.enabled, false);
  assert.equal(disabled.resizeGesture.config.enabled, false);
  assert.equal(disabled.rotateHandleGesture.config.enabled, false);
  assert.equal(taps(disabled)[0].config.enabled, false);
  const enabled = h.render({ ...opts, onDoubleTap() {} });
  assert.equal(taps(enabled)[0].config.enabled, true);
  assert.equal(taps(enabled)[1].config.enabled, false);
});


test('未启动/已结束识别器的 finalize 不结束其他手势事务，多指失败不减少活动计数', () => {
  const h = harness(), log = [];
  const value = h.render(options(log));
  const [pan, pinch, rotation] = multi(value);
  drag(value).events.onStart();
  drag(value).events.onUpdate({ translationX: 20, translationY: 0 });
  for (const g of [pan, pinch, rotation, value.resizeGesture, value.rotateHandleGesture]) g.events.onFinalize({ oldState: 2, state: 1 });
  assert.equal(log.filter(([name]) => name === 'finish').length, 0);
  drag(value).events.onFinalize(); drag(value).events.onFinalize({ oldState: 5, state: 5 });
  assert.equal(log.filter(([name]) => name === 'finish').length, 1);
  pinch.events.onStart(); rotation.events.onStart(); pan.events.onFinalize({ oldState: 2, state: 1 });
  pinch.events.onFinalize({ oldState: 4, state: 5 });
  assert.equal(log.filter(([name]) => name === 'finish').length, 1);
  rotation.events.onFinalize({ oldState: 4, state: 5 });
  assert.equal(log.filter(([name]) => name === 'finish').length, 2);
  for (let i = 0; i < 4; i++) {
    drag(value).events.onStart(); h.time(200 + i * 20);
    drag(value).events.onUpdate({ translationX: i * 10, translationY: i * 10 });
    drag(value).events.onFinalize();
  }
  assert.equal(log.filter(([name]) => name === 'finish').length, 6);
});

test('右上角手柄跨过横纵位移临界线时缩放连续，不从约 0.7 倍跳到 1.7 倍', () => {
  const h = harness(), log = [];
  const element = { ...a, transform: { x: 60, y: 100, width: 100, height: 700 / 3, rotation: 0 } };
  const gesture = h.render({ ...options(log), element, gestureScale: 1 }).resizeGesture;
  gesture.events.onStart();
  gesture.events.onUpdate({ translationX: 69.9, translationY: 70 });
  const before = log.at(-1)[1];
  h.time(120); gesture.events.onUpdate({ translationX: 70.1, translationY: 70 });
  const after = log.at(-1)[1];
  assert.ok(Math.abs(after.width - before.width) < 0.2, '手指只移动 0.2，宽度不能突然变化约 100');
  assert.ok(Math.abs(after.height / after.width - element.transform.height / element.transform.width) < 1e-9);
});

test('旋转后的右上角手柄沿自身对角线连续缩放，并固定对侧左下角', () => {
  for (const rotation of [0, 45, 90, 180, 270]) {
    const h = harness(), log = [];
    const element = { ...a, transform: { ...a.transform, rotation } };
    const cos = Math.cos(rotation * Math.PI / 180), sin = Math.sin(rotation * Math.PI / 180);
    const gesture = h.render({ ...options(log), element }).resizeGesture;
    gesture.events.onStart();
    gesture.events.onUpdate({ translationX: 2 * (10 * cos + 20 * sin), translationY: 2 * (10 * sin - 20 * cos) });
    gesture.events.onFinalize();
    const next = log.at(-2)[1], before = element.transform;
    assert.ok(Math.abs(next.width - 110) < 1e-9);
    assert.ok(Math.abs(next.height - 220) < 1e-9);
    const anchor = t => ({ x: t.x + t.width / 2 - t.width / 2 * cos - t.height / 2 * sin,
      y: t.y + t.height / 2 - t.width / 2 * sin + t.height / 2 * cos });
    assert.ok(Math.abs(anchor(before).x - anchor(next).x) < 1e-9);
    assert.ok(Math.abs(anchor(before).y - anchor(next).y) < 1e-9);
  }
});
