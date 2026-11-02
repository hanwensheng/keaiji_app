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

test('缩放标尺每格固定为 0.1×，范围为 0.1～10；每次拖动只提交一次', () => {
  const h = harness(); h.render();
  h.handlers.onPanResponderGrant();
  h.move(-5); assert.equal(h.values.at(-1), 1.1);
  h.move(5); assert.equal(h.values.at(-1), 0.9);
  h.handlers.onPanResponderRelease();
  assert.equal(h.begins, 1); assert.equal(h.ends, 1);

  const upperBound = harness();
  upperBound.render(); upperBound.handlers.onPanResponderGrant();
  upperBound.move(-1200); assert.equal(upperBound.values.at(-1), 10);
  upperBound.move(-1199); assert.ok(upperBound.values.at(-1) < 10, '到顶回拖后立即缩小');

  const lowerBound = harness();
  lowerBound.render(); lowerBound.handlers.onPanResponderGrant();
  lowerBound.move(1000); assert.equal(lowerBound.values.at(-1), 0.1);
  lowerBound.move(999); assert.ok(lowerBound.values.at(-1) > 0.1, '到底回拖后立即放大');
});

test('旋转每 5px 为 3 度并跨零点连续拖动，数值带单位；无选中时不接管触摸', () => {
  const h = harness();
  let tree = h.render({ mode: 'rotate', value: 350 });
  assert.equal(tree.props.accessibilityValue.text, '350.0°');
  h.handlers.onPanResponderGrant(); h.move(-100 / 3); assert.equal(h.values.at(-1), 10);
  h.move(600); assert.equal(h.values.at(-1), 350);
  h.handlers.onPanResponderTerminate(); assert.equal(h.ends, 1);
  tree = h.render({ disabled: true, value: 0.1 });
  assert.equal(tree.props.accessibilityValue.text, '0.1×');
  assert.equal(h.handlers.onStartShouldSetPanResponder(), false);
  assert.equal(h.handlers.onMoveShouldSetPanResponderCapture(), false);
});

test('旋转接近零点时吸附为 0°，缩放保持连续跟手', () => {
  const rotation = harness();
  rotation.render({ mode: 'rotate', value: 0 });
  rotation.handlers.onPanResponderGrant(); rotation.move(0.5);
  assert.equal(rotation.values.at(-1), 0);

  const scale = harness();
  scale.render({ mode: 'scale', value: 1 });
  scale.handlers.onPanResponderGrant(); scale.move(-2.5);
  assert.equal(scale.values.at(-1), 1.05);
});

test('缩放标尺每个小刻度间距固定，当前倍率刻度随手势滚动到中线', () => {
  for (const [value, tick] of [[0.1, -9], [1, 0], [10, 90]]) {
    const h = harness();
    const tree = h.render({ value });
    const ruler = tree.props.children[0];
    const strip = ruler.props.children[0];
    const marks = strip.props.children.flat().filter((child) => child?.props?.style?.top === 0);
    const first = marks[200];
    const second = marks[201];
    const current = marks[tick + 200];
    const firstCenter = first.props.style.left + first.props.style.width / 2;
    const secondCenter = second.props.style.left + second.props.style.width / 2;
    const currentCenter = strip.props.style.left + current.props.style.left + current.props.style.width / 2;
    const centerLine = ruler.props.children[2];
    const centerLineCenter = centerLine.props.style.left + centerLine.props.style.width / 2;
    const initialDot = strip.props.children.find((child) => child?.props?.style?.top === 20);
    assert.equal(secondCenter - firstCenter, 5);
    assert.ok(Math.abs(currentCenter - centerLineCenter) < 1e-9, value + '× 刻度应滚动到中线');
    assert.equal(initialDot.props.style.top, 20, '初始 1.0×基准点应位于 1.0×刻度下方');
    const dotCenter = strip.props.style.left + initialDot.props.style.left + initialDot.props.style.width / 2;
    assert.ok(Math.abs(dotCenter - centerLineCenter - (1 - value) * 50) < 0.3, '基准点应随标尺移动');
    if (value >= 1) assert.equal(current.props.style.height, 18, '整倍数刻度必须落在长刻线上');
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
      const marks = strip.props.children.flat().filter((child) => child?.props?.style?.top === 0);
      const mark = marks[200];
      const markCenter = strip.props.style.left + mark.props.style.left + mark.props.style.width / 2;
      const indicatorCenter = indicator.props.style.left + indicator.props.style.width / 2;
      assert.ok(Math.abs(markCenter - indicatorCenter) < 1e-9, value + '° 应对齐长刻线');
      assert.equal(mark.props.style.height, 18);
    }
  }
});

test('旋转零点标记始终位于 0° 刻度并跨 360° 连续移动', () => {
  for (const [value, displacement] of [[0, 0], [15, -25], [90, -150], [350, 50 / 3], [360, 0]]) {
    const h = harness();
    const tree = h.render({ mode: 'rotate', value });
    const ruler = tree.props.children[0];
    const dot = ruler.props.children[1];
    const indicator = ruler.props.children[2];
    const dotCenter = dot.props.style.left + dot.props.style.width / 2;
    const indicatorCenter = indicator.props.style.left + indicator.props.style.width / 2;
    assert.ok(Math.abs(dotCenter - indicatorCenter - displacement) < 1e-9);
    assert.equal(dot.props.style.top, 20);
  }
});

test('旋转与缩放的相邻刻度间距一致', () => {
  const gaps = ['scale', 'rotate'].map((mode) => {
    const tree = harness().render({ mode });
    const strip = tree.props.children[0].props.children[0];
    const marks = strip.props.children.flat().filter((child) => child?.props?.style?.top === 0);
    const center = (mark) => mark.props.style.left + mark.props.style.width / 2;
    return center(marks[201]) - center(marks[200]);
  });
  assert.deepEqual(gaps, [5, 5]);
});
