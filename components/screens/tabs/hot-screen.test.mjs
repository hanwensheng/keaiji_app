import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const settle = () => new Promise(resolve => setImmediate(resolve));

function setup(loadItems = async () => []) {
  const slots = [];
  let cursor = 0, focusCallback, cleanup, tabPress, focused = true;
  let categoriesCalls = 0, itemsCalls = 0;
  let categories = ['first', 'second', 'third'].map(id => ({ id, label: id }));
  const requestedTags = [];
  const requests = [];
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
    'react-native': { FlatList: 'FlatList', Pressable: 'Pressable', useWindowDimensions: () => ({ width: 390 }) },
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
      listHotWorkCategories: async () => { categoriesCalls++; return categories; },
      listHotWorkItems: async (tagId, pageNum, pageSize) => {
        itemsCalls++; requestedTags.push(tagId); requests.push({ tagId, pageNum, pageSize });
        return loadItems(tagId, pageNum, pageSize);
      },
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
    requestedTags,
    requests,
    setCategories(next) { categories = next; },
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

function categoryButtons(tree) {
  if (Array.isArray(tree)) return tree.flatMap(categoryButtons);
  if (!tree?.props) return [];
  return [
    ...(tree.type === 'Pressable' ? [tree] : []),
    ...categoryButtons(tree.props.children),
  ];
}

test('第三个分类进入详情再返回及重复点击底部热门作品，仍请求并选中第三个分类', async () => {
  const h = setup();
  h.render(); await settle();
  await categoryButtons(h.render())[2].props.onPress();
  await settle();
  h.render();
  h.blur(); h.focus(); await settle();
  assert.equal(h.requestedTags.at(-1), 'third');
  let buttons = categoryButtons(h.render());
  assert.equal(buttons[2].props.children[0].props.style.fontWeight, '600');
  h.press(); h.render(); await settle();
  assert.equal(h.requestedTags.at(-1), 'third');
  buttons = categoryButtons(h.render());
  assert.equal(buttons[2].props.children[0].props.style.fontWeight, '600');
});

test('刷新时原分类已删除，才回退到第一个可用分类', async () => {
  const h = setup();
  h.render(); await settle();
  await categoryButtons(h.render())[2].props.onPress();
  await settle();
  h.setCategories([{ id: 'first', label: 'first' }]);
  h.blur(); h.focus(); await settle();
  assert.equal(h.requestedTags.at(-1), 'first');
  assert.equal(categoryButtons(h.render())[0].props.children[0].props.style.fontWeight, '600');
});

function workList(tree) {
  if (Array.isArray(tree)) return tree.map(workList).find(Boolean);
  if (!tree?.props) return undefined;
  if (tree.type === 'FlatList') return tree.props;
  return workList(tree.props.children);
}
const pageItems = (tag, page, size = 20) => Array.from({ length: size }, (_, index) => ({ id: tag + '-' + page + '-' + index }));

test('FlatList 每页 20 条，触底追加且同一页不并发请求，末页后停止', async () => {
  const h = setup(async (tag, page) => pageItems(tag, page, page === 1 ? 20 : 3));
  h.render(); await settle();
  let list = workList(h.render());
  assert.equal(list.numColumns, 2);
  assert.equal(list.data.length, 20);
  list.onEndReached(); list.onEndReached(); await settle();
  list = workList(h.render());
  assert.equal(list.data.length, 23);
  assert.deepEqual(h.requests, [
    { tagId: 'first', pageNum: 1, pageSize: 20 },
    { tagId: 'first', pageNum: 2, pageSize: 20 },
  ]);
  list.onEndReached(); await settle();
  assert.equal(h.requests.length, 2);
});

test('旧分类分页晚到不混入新分类，分类切换从第一页开始', async () => {
  let resolveOldPage;
  const h = setup(async (tag, page) => tag === 'first' && page === 2
    ? new Promise(resolve => { resolveOldPage = resolve; }) : pageItems(tag, page));
  h.render(); await settle();
  workList(h.render()).onEndReached();
  await categoryButtons(h.render())[2].props.onPress(); await settle();
  resolveOldPage(pageItems('first', 2)); await settle();
  let list = workList(h.render());
  assert.equal(list.data.length, 20);
  assert.ok(list.data.every(item => item.id.startsWith('third-1-')));
  list.onEndReached(); await settle();
  assert.deepEqual(h.requests.at(-1), { tagId: 'third', pageNum: 2, pageSize: 20 });
  h.press(); h.render(); await settle();
  list = workList(h.render());
  assert.equal(list.data.length, 20);
  assert.deepEqual(h.requests.at(-1), { tagId: 'third', pageNum: 1, pageSize: 20 });
});

test('分页失败保留已有列表，点击重试同一页成功追加', async () => {
  let failed = false;
  const h = setup(async (tag, page) => {
    if (page === 2 && !failed) { failed = true; throw new Error('network'); }
    return pageItems(tag, page, page === 1 ? 20 : 2);
  });
  h.render(); await settle();
  workList(h.render()).onEndReached(); await settle();
  let list = workList(h.render());
  assert.equal(list.data.length, 20);
  assert.equal(list.ListFooterComponent.type, 'Pressable');
  list.onEndReached(); await settle();
  assert.equal(h.requests.length, 2);
  list.ListFooterComponent.props.onPress(); await settle();
  list = workList(h.render());
  assert.equal(list.data.length, 22);
  assert.deepEqual(h.requests.map(item => item.pageNum), [1, 2, 2]);
});
