import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(file, dependencies) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, { exports, require: name => {
    assert.ok(name in dependencies, name);
    return dependencies[name];
  } });
  return exports;
}

// 执行真实预览组件与逐节点就绪 Hook；可控回调不替代原生视觉验收。
function harness() {
  const slots = [];
  let cursor, effects, retained = 0, released = 0;
  const changed = (before, next) => !before || before.some((value, i) => value !== next[i]);
  const react = {
    memo: fn => fn,
    useRef(initial) {
      const i = cursor++;
      return slots[i] ?? (slots[i] = { current: initial });
    },
    useState(initial) {
      const i = cursor++;
      slots[i] ??= { value: initial };
      return [slots[i].value, update => { slots[i].value = typeof update === 'function' ? update(slots[i].value) : update; }];
    },
    useCallback(callback, deps) {
      const i = cursor++;
      if (changed(slots[i]?.deps, deps)) slots[i] = { callback, deps };
      return slots[i].callback;
    },
    useEffect(callback, deps) {
      const i = cursor++;
      if (!changed(slots[i]?.deps, deps)) return;
      slots[i]?.cleanup?.();
      slots[i] = { deps };
      effects.push(() => { slots[i].cleanup = callback(); });
    },
  };
  const readiness = load('./use-canvas-node-readiness.ts', { react });
  const jsx = (type, props, key) => ({ type, props, key });
  const { DiyCanvasPreviewElement } = load('./canvas-preview-element.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native-svg': { G: 'G' },
    './canvas-svg-element': { DiyCanvasSvgElement: 'Element' },
    './use-canvas-node-readiness': readiness,
    '@/features/diy/image/canvas-variant-cache': { retainDiyCanvasVariants() {
      retained++; return () => { released++; };
    } },
  });
  const keys = node => {
    const { element, uri, keyPrefix } = node.props;
    return [readiness.getCanvasImageNodeKey(element, uri, readiness.getSvgImageRevision(element, keyPrefix)),
      ...(element.outlineWidth ? [readiness.getCanvasOutlineNodeKey(element, uri, keyPrefix)] : [])];
  };
  return {
    draw(props) {
      cursor = 0; effects = [];
      const tree = DiyCanvasPreviewElement(props);
      effects.forEach(run => run());
      return tree.props.children.filter(Boolean);
    },
    register(node) {
      const instance = {};
      keys(node).forEach(key => node.props.onNodeState(key, instance, false));
      return { image: () => node.props.onNodeState(keys(node)[0], instance, true),
        outline: () => node.props.onNodeState(keys(node)[1], instance, true) };
    },
    leases: () => [retained, released],
    unmount: () => slots.forEach(slot => slot.cleanup?.()),
  };
}
const element = { id: 'original', type: 'cutout', scene: 'foreground', contentMode: 'contain',
  outlineWidth: 4, outlineColor: '#fff', transform: { x: 0, y: 0, width: 100, height: 100 } };
const props = { element, uri: 'original.png', keyPrefix: 'main', layerOpacity: 0.3 };

test('复制首帧等待图片和描边一起显示，不能先露出一帧空心描边', () => {
  const h = harness();
  const copy = { ...props, element: { ...element, id: 'copy' } };
  const [first] = h.draw(copy);
  assert.equal(first.props.layerOpacity, 0);
  const load = h.register(first);
  load.outline();
  assert.equal(h.draw(copy)[0].props.layerOpacity, 0);
  load.image();
  assert.equal(h.draw(copy)[0].props.layerOpacity, 0.3);
  assert.deepEqual(h.leases(), [0, 0]);
});

test('翻转等待变体、原生图片和新轮廓期间保留旧节点，准备完成后原子接管', () => {
  const h = harness();
  const [first] = h.draw(props);
  const originalLoad = h.register(first);
  originalLoad.image(); originalLoad.outline(); h.draw(props);
  const flipped = { ...props, uri: undefined, element: { ...element, transform: { ...element.transform, flipX: true } } };
  let [previous, pending] = h.draw(flipped);
  assert.equal(previous.key, first.key, '旧图片继续使用同一个原生节点');
  assert.equal(previous.props.uri, props.uri);
  assert.equal(previous.props.layerOpacity, 0.3);
  assert.equal(pending.props.layerOpacity, 0);
  assert.deepEqual(h.leases(), [1, 0], '旧变体仍在显示时不可回收');
  const prepared = { ...flipped, uri: 'flipped.png' };
  [previous, pending] = h.draw(prepared);
  const newLoad = h.register(pending);
  newLoad.image();
  originalLoad.outline();
  const waitingForOutline = h.draw(prepared);
  assert.equal(waitingForOutline.length, 2, '旧回调和新图 onLoad 不能代替新轮廓');
  assert.equal(waitingForOutline[0].props.layerOpacity, 0.3, '描边未完成时继续显示旧图');
  assert.equal(waitingForOutline[1].props.layerOpacity, 0, '新图 onLoad 后仍保持隐藏，直到新描边就绪');
  newLoad.outline();
  const [completed] = h.draw(prepared);
  assert.equal(completed.key, pending.key, '接管不再次重挂新图');
  assert.equal(completed.props.layerOpacity, 0.3);
  h.draw(prepared);
  assert.deepEqual(h.leases(), [1, 1]);
  h.unmount();
});

test('连续水平/垂直切换不展示未完成版本，卸载释放过渡租约', () => {
  const h = harness();
  const initial = h.register(h.draw(props)[0]);
  initial.image(); initial.outline(); h.draw(props);
  const x = { ...props, uri: 'x.png', element: { ...element, transform: { ...element.transform, flipX: true } } };
  const xLoad = h.register(h.draw(x)[1]);
  const xy = { ...x, uri: 'xy.png', element: { ...x.element, transform: { ...x.element.transform, flipY: true } } };
  xLoad.image(); xLoad.outline();
  const [fallback, candidate] = h.draw(xy);
  assert.equal(fallback.props.uri, 'original.png');
  assert.equal(candidate.props.uri, 'xy.png');
  assert.equal(candidate.props.layerOpacity, 0);
  h.unmount();
  assert.deepEqual(h.leases(), [1, 1]);
});

test('连续缩放和松手提交始终保留已显示图片，不进入换图或隐藏状态', () => {
  for (const keyPrefix of ['main', 'overflow']) {
    for (const type of ['image', 'cutout']) {
      const h = harness();
      const original = { ...props, keyPrefix, useStableImageViewport: true,
        element: { ...element, type, outlineWidth: type === 'cutout' ? 4 : 0 } };
      const [initial] = h.draw(original);
      const load = h.register(initial);
      load.image();
      if (type === 'cutout') load.outline();
      h.draw(original);
      for (const width of [200, 300, 20, 100, 400]) {
        const resized = { ...original, element: { ...original.element,
          transform: { ...element.transform, width, height: width, x: -width / 2 } } };
        // 同一份最终几何既用于最后一帧临时变换，也用于松手后已提交的草稿。
        for (const frame of [resized, { ...resized, element: { ...resized.element } }]) {
          const children = h.draw(frame);
          assert.equal(children.length, 1, '不创建等待接管的新图片及旧图备份');
          assert.equal(children[0].key, initial.key, '松手也不改变图片 React key');
          assert.equal(children[0].props.layerOpacity, 0.3, '无需新的 onLoad 就继续显示');
          assert.equal(children[0].props.element.transform.width, width);
        }
      }
      assert.deepEqual(h.leases(), [0, 0], '未进入异步换图事务');
      h.unmount();
    }
  }
});
