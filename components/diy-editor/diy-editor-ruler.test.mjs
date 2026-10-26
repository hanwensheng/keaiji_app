import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';

function harness() {
  const slots = [], effects = [], values = [];
  let cursor = 0, handlers, begins = 0, ends = 0;
  const equal = (a, b) => a?.length === b?.length && a.every((value, i) => Object.is(value, b[i]));
  const react = {
    memo: component => component,
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useState(value) { const i = cursor++; slots[i] ??= { value: typeof value === 'function' ? value() : value };
      return [slots[i].value, v => { slots[i].value = v; }]; },
    useMemo(callback, deps) { const i = cursor++; if (!slots[i] || !equal(slots[i].deps, deps)) slots[i] = { value: callback(), deps }; return slots[i].value; },
    useEffect(callback, deps) { const i = cursor++; if (!slots[i] || !equal(slots[i].deps, deps)) { effects.push(callback); slots[i] = { deps }; } },
  };
  const jsx = (type, props) => ({ type, props });
  const constants = { exports: {} };
  const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(compile('../../features/diy/document/constants.ts'), { exports: constants.exports });
  const deps = { react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { View: 'View', Text: 'Text', PanResponder: { create(events) { handlers = events; return { panHandlers: {} }; } } },
    '@/features/diy/document/constants': constants.exports,
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: v => v }) } };
  const module = { exports: {} };
  runInNewContext(compile('./diy-editor-ruler.tsx'), { module, exports: module.exports, require: name => deps[name] });
  return { values, get handlers() { return handlers; }, get begins() { return begins; }, get ends() { return ends; },
    render(props = {}) { cursor = 0; const tree = module.exports.DiyEditorRuler({ mode: 'scale', value: 1,
      onChange: value => values.push(value), onBegin: () => begins++, onEnd: () => ends++, ...props });
      effects.splice(0).forEach(fn => fn()); return tree; },
    move(dx) { handlers.onPanResponderMove({}, { dx }); } };
}

test('刻度尺按小程序对数换算，100px 翻倍，范围为 0.1～10；每次拖动只提交一次', () => {
  const h = harness(); h.render();
  h.handlers.onPanResponderGrant();
  h.move(-100); assert.equal(h.values.at(-1), 2);
  h.move(100); assert.equal(h.values.at(-1), 0.5);
  h.move(-1000); assert.equal(h.values.at(-1), 10);
  h.move(-999); assert.ok(h.values.at(-1) < 10, '到顶回拖 1px 立即缩小');
  h.move(1000); assert.equal(h.values.at(-1), 0.1);
  h.move(999); assert.ok(h.values.at(-1) > 0.1, '到底回拖 1px 立即放大');
  h.handlers.onPanResponderRelease();
  assert.equal(h.begins, 1); assert.equal(h.ends, 1);
});

test('旋转按 1.25px/度跨零点连续拖动，数值带单位；无选中时不接管触摸', () => {
  const h = harness();
  let tree = h.render({ mode: 'rotate', value: 350 });
  assert.equal(tree.props.accessibilityValue.text, '350.0°');
  h.handlers.onPanResponderGrant(); h.move(-25); assert.equal(h.values.at(-1), 10);
  h.move(450); assert.equal(h.values.at(-1), 350);
  h.handlers.onPanResponderTerminate(); assert.equal(h.ends, 1);
  tree = h.render({ disabled: true, value: 0.1 });
  assert.equal(tree.props.accessibilityValue.text, '0.1×');
  assert.equal(h.handlers.onStartShouldSetPanResponder(), false);
  assert.equal(h.handlers.onMoveShouldSetPanResponderCapture(), false);
});

test('0.1×、1×、10× 的长刻线与中央指示线精确对齐，布局改变后仍对齐', () => {
  for (const [value, tick] of [[0.1, -80], [1, 0], [10, 80]]) {
    const h = harness();
    let tree = h.render({ value });
    for (const width of [299, 360]) {
      tree.props.onLayout({ nativeEvent: { layout: { width } } });
      tree = h.render({ value });
      const ruler = tree.props.children[0];
      const strip = ruler.props.children[0];
      const indicator = ruler.props.children[2];
      const mark = strip.props.children[tick + 200];
      const markCenter = strip.props.style.left + mark.props.style.left + mark.props.style.width / 2;
      const indicatorCenter = indicator.props.style.left + indicator.props.style.width / 2;
      assert.ok(Math.abs(markCenter - indicatorCenter) < 1e-9, value + '× 刻线应对齐中央标线');
      assert.equal(mark.props.style.height, 18, '端点必须落在长刻线上');
    }
  }
});

test('旋转 0/90/180/270 度与长刻线对齐，跨 360 度和布局变化后仍对齐', () => {
  for (const value of [0, 15, 90, 180, 270, 360, -90, 450]) {
    const h = harness();
    let tree = h.render({ mode: 'rotate', value });
    for (const width of [299, 360]) {
      tree.props.onLayout({ nativeEvent: { layout: { width } } });
      tree = h.render({ mode: 'rotate', value });
      const ruler = tree.props.children[0];
      const strip = ruler.props.children[0];
      const indicator = ruler.props.children[2];
      const mark = strip.props.children[200];
      const markCenter = strip.props.style.left + mark.props.style.left + mark.props.style.width / 2;
      const indicatorCenter = indicator.props.style.left + indicator.props.style.width / 2;
      assert.ok(Math.abs(markCenter - indicatorCenter) < 1e-9, value + '° 应对齐长刻线');
      assert.equal(mark.props.style.height, 18);
    }
  }
});
