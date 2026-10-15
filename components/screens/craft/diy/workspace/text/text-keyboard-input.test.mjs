import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// 执行真实组件的 effect：覆盖输入更新、失焦、再次显式打开的顺序。
function harness(platform) {
  const slots = [], effects = [], frames = new Map(), listeners = new Map();
  let cursor = 0, serial = 0, focusCount = 0;
  const react = {
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useState(initial) { const i = cursor++; slots[i] ??= { value: initial }; return [slots[i].value, value => { slots[i].value = value; }]; },
    useEffect(callback, deps) {
      const i = cursor++, previous = slots[i];
      if (previous && deps.every((value, index) => Object.is(previous.deps[index], value))) return;
      previous?.cleanup?.();
      const slot = slots[i] = { deps };
      effects.push(() => { slot.cleanup = callback(); });
    },
  };
  const jsx = (type, props) => ({ type, props });
  const dependencies = { react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Platform: { OS: platform }, TextInput: 'Input', Text: 'Text',
      Keyboard: { addListener(name, callback) { listeners.set(name, callback); return { remove: () => listeners.delete(name) }; } } },
    'react-native-keyboard-controller': { KeyboardStickyView: 'Sticky' },
    '@/features/diy/document/constants': { DIY_DEFAULT_TEXT: '点击编辑文字', DIY_MAX_TEXT_LENGTH: 100 },
  };
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL('./text-keyboard-input.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, { exports, require: name => {
    assert.ok(name in dependencies, name); return dependencies[name];
  }, requestAnimationFrame(callback) { const id = ++serial; frames.set(id, callback); return id; },
  cancelAnimationFrame: id => frames.delete(id) });
  return {
    render(props) {
      cursor = 0;
      const tree = exports.TextKeyboardInput(props);
      const input = tree.props.children.find(child => child.type === 'Input');
      input.props.ref.current = { focus: () => { focusCount++; } };
      effects.splice(0).forEach(run => run());
      return { tree, input };
    },
    frame() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(run => run()); },
    show() { listeners.get(platform === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow')({ endCoordinates: { height: 300 } }); },
    focusCount: () => focusCount,
  };
}

for (const platform of ['ios', 'android']) test(platform + ' 输入不重复聚焦，失焦隐藏输入条，显式请求可重开', () => {
  const h = harness(platform), visibility = [];
  const props = { element: { id: 'text-1', text: '测试' }, requestVersion: 1, disabled: false,
    onChangeText() {}, onKeyboardVisibilityChange: value => visibility.push(value) };
  h.render(props); h.frame(); h.show();
  assert.equal(h.focusCount(), 1);
  const edited = { ...props, element: { ...props.element, text: '测试123abc'.repeat(10) } };
  const { input } = h.render(edited); h.frame();
  assert.equal(h.focusCount(), 1, '输入元素对象更新不能重新请求焦点');
  input.props.onBlur();
  assert.equal(visibility.at(-1), false);
  assert.equal(h.render(edited).tree.props.pointerEvents, 'none');
  h.frame(); assert.equal(h.focusCount(), 1);
  h.render({ ...edited, requestVersion: 2 }); h.frame();
  assert.equal(h.focusCount(), 2);
});
