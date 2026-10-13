import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function harness() {
  const slots = [], effects = [], frames = new Map();
  let cursor = 0, sequence = 0;
  const equal = (a, b) => a?.length === b?.length && a.every((value, i) => Object.is(value, b[i]));
  const react = {
    memo: (component) => component,
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useState(value) { const i = cursor++; slots[i] ??= { value }; return [slots[i].value, (v) => { slots[i].value = v; }]; },
    useMemo(callback, deps) { const i = cursor++; if (!slots[i] || !equal(slots[i].deps, deps)) slots[i] = { value: callback(), deps }; return slots[i].value; },
    useEffect(callback, deps) { const i = cursor++; if (!slots[i] || !equal(slots[i].deps, deps)) { effects.push(callback); slots[i] = { deps }; } },
  };
  react.useCallback = (callback, deps) => react.useMemo(() => callback, deps);
  function Pan() { const g = { events: {} }; for (const name of ['minDistance','runOnJS']) g[name] = () => g;
    for (const name of ['onBegin','onUpdate','onFinalize']) g[name] = (callback) => { g.events[name] = callback; return g; }; return g; }
  const jsx = (type, props) => ({ type, props });
  const deps = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { Text: 'Text', View: 'View' },
    'react-native-gesture-handler': { Gesture: { Pan }, GestureDetector: 'Detector' },
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: (v) => v }) } };
  const module = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL('../diy-editor/diy-editor-opacity-slider.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, require: (name) => deps[name],
    requestAnimationFrame(callback) { const id = ++sequence; frames.set(id, callback); return id; },
    cancelAnimationFrame(id) { frames.delete(id); } });
  function find(node) { if (Array.isArray(node)) return node.map(find).find(Boolean);
    if (!node || typeof node !== 'object') return;
    return node.type === 'Detector' ? node : find(node.props?.children); }
  return { render(props) { cursor = 0; const tree = module.exports.DiyEditorOpacitySlider(props); effects.splice(0).forEach((fn) => fn()); return find(tree); },
    frame() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach((fn) => fn()); }, count: () => frames.size };
}
test('透明度滑块使用局部 y，每帧合并最新值，结束补交且父级回调变化不重建手势', () => {
  const h = harness(), values = [], later = [];
  const props = { value: 0.5, label: '背景图透明度', onChange: (v) => values.push(v) };
  const first = h.render(props).props.gesture;
  first.events.onBegin({ y: 0 }); first.events.onUpdate({ y: 86 });
  assert.equal(h.count(), 1); h.frame(); assert.deepEqual(values, [0.5]);
  const next = h.render({ ...props, onChange: (v) => later.push(v) }).props.gesture;
  assert.equal(next, first);
  next.events.onUpdate({ y: 172 }); next.events.onFinalize();
  assert.deepEqual(later, [0.1]); assert.equal(h.count(), 0);
  next.events.onBegin({ y: -20 }); h.frame(); next.events.onFinalize();
  assert.deepEqual(later, [0.1, 1]);
});
