import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const settle = () => new Promise(resolve => setImmediate(resolve));

function setup() {
  const slots = [];
  let cursor = 0, focusCallback, cleanup, tabPress, focused = true;
  let categoriesCalls = 0, itemsCalls = 0;
  const react = {
    useState(initial) {
      const index = cursor++;
      slots[index] ??= { value: initial };
      return [slots[index].value, value => { slots[index].value = typeof value === 'function' ? value(slots[index].value) : value; }];
    },
    useRef(initial) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useMemo(factory) { return factory(); },
    useCallback(callback, deps) {
      const index = cursor++;
      if (!slots[index] || deps.some((value, i) => value !== slots[index].deps[i])) slots[index] = { callback, deps };
      return slots[index].callback;
    },
    useEffect(callback) { const index = cursor++; if (!slots[index]) { slots[index] = {}; callback(); } },
  };
  const dependencies = {
    react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { useWindowDimensions: () => ({ width: 390 }) },
    'expo-router': {
      useRouter: () => ({}),
      useNavigation: () => ({ addListener: (_, callback) => { tabPress = callback; return () => {}; }, isFocused: () => focused }),
      useFocusEffect: callback => { if (callback !== focusCallback) { cleanup?.(); focusCallback = callback; cleanup = callback(); } },
    },
    'expo-status-bar': {},
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/components/ui/empty-data': {},
    '@/components/phone-case': {},
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: value => value }) },
    '@/features/hot-works/data': {
      listHotWorkCategories: async () => { categoriesCalls++; return [{ id: 'tag', label: '标签' }]; },
      listHotWorkItems: async () => { itemsCalls++; return []; },
    },
  };
  const code = ts.transpileModule(readFileSync(new URL('./hot-screen.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => {
    if (!(name in dependencies)) throw new Error('Unexpected import: ' + name);
    return dependencies[name];
  } });
  return {
    render() { cursor = 0; return exports.HotWorksScreen(); },
    press() { tabPress(); },
    blur() { focused = false; cleanup?.(); },
    focus() { focused = true; cleanup = focusCallback(); },
    calls: () => [categoriesCalls, itemsCalls],
  };
}

test('热门作品首次进入、切回和已选中 Tab 再次点击均重新请求标签及作品', async () => {
  const h = setup();
  h.render(); await settle();
  assert.deepEqual(h.calls(), [1, 1]);
  h.press(); h.render(); await settle();
  assert.deepEqual(h.calls(), [2, 2]);
  h.blur(); h.press(); h.render();
  assert.deepEqual(h.calls(), [2, 2]);
  h.focus(); await settle();
  assert.deepEqual(h.calls(), [3, 3]);
  h.press(); h.render(); await settle();
  assert.deepEqual(h.calls(), [4, 4]);
});
