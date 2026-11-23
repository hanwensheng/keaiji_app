import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

// 执行真实入口组件和事件处理，仅替换 React 调度、原生 UI 与存储边界。
function runtime({ accepted = false, failSave = false } = {}) {
  const slots = [];
  const effects = [];
  let cursor = 0;
  let backs = 0;
  let saves = 0;
  let failures = failSave ? 1 : 0;
  const child = { type: 'EditorWorkspace', props: {} };
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial) {
      const index = cursor++;
      return slots[index] ??= { current: initial };
    },
    useEffect(effect) {
      const index = cursor++;
      if (!(index in slots)) { slots[index] = true; effects.push(effect); }
    },
  };
  const mocks = {
    react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View', useWindowDimensions: () => ({ height: 800 }) },
    '@/components/ui/bottom-sheet-modal': { BottomSheetModal: 'BottomSheetModal' },
    '@/components/mine': { MineCheckbox: 'MineCheckbox' },
    '@/features/account/repository': { getCurrentAccountStorageScope: async () => 'user-A' },
    '@/features/account/material-copyright-consent': {
      hasMaterialCopyrightConsent: async () => accepted,
      acceptMaterialCopyrightConsent: async () => {
        saves++;
        if (failures-- > 0) throw new Error('disk full');
        accepted = true;
      },
    },
    '@/features/diy/draft': { getDiyDraftSessionVersion: () => 1, isDiyDraftSessionReady: () => true },
    '@/hooks/use-bottom-safe-spacing': { useBottomSafeSpacing: () => 20 },
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: n => n }) },
    '@/hooks/use-safe-router-back': { useSafeRouterBack: () => () => { backs++; } },
    '@/hooks/use-transient-toast': { useTransientToast: () => ({ showToast: () => {} }) },
  };
  const module = { exports: {} };
  const filename = new URL('./material-copyright-gate.tsx', import.meta.url);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    assert.ok(mocks[name], name);
    return mocks[name];
  } });
  const render = () => {
    cursor = 0;
    const tree = module.exports.MaterialCopyrightGate({ children: child });
    effects.splice(0).forEach(effect => effect());
    return tree;
  };
  const find = (type, label, node = render()) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === type && (!label || node.props.children?.props?.children === label)) return node;
    for (const childNode of [node.props?.children].flat(Infinity)) {
      const found = find(type, label, childNode ?? null);
      if (found) return found;
    }
  };
  const ready = async () => { render(); await new Promise(resolve => setImmediate(resolve)); };
  return { render, find, ready, child, saves: () => saves, backs: () => backs };
}

test('默认不勾选；未勾选无法保存或加载编辑器，主动勾选并关闭弹窗后才进入', async () => {
  const r = runtime();
  await r.ready();
  assert.equal(r.find('MineCheckbox').props.checked, false);
  assert.equal(r.find('Pressable', '同意').props.disabled, true);
  r.find('Pressable', '同意').props.onPress();
  await r.ready();
  assert.equal(r.saves(), 0);
  r.find('MineCheckbox').props.onPress();
  assert.equal(r.find('Pressable', '同意').props.disabled, false);
  r.find('Pressable', '同意').props.onPress();
  r.find('Pressable', '同意').props.onPress();
  await r.ready();
  assert.equal(r.saves(), 1);
  assert.equal(r.find('BottomSheetModal').props.visible, false);
  assert.notEqual(r.render(), r.child);
  r.find('BottomSheetModal').props.onAfterClose();
  assert.equal(r.render(), r.child);
});

test('不同意或系统关闭均在弹窗关闭后返回，不保存确认记录', async () => {
  for (const systemClose of [false, true]) {
    const r = runtime();
    await r.ready();
    if (systemClose) r.find('BottomSheetModal').props.onClose();
    else r.find('Pressable', '不同意').props.onPress();
    assert.equal(r.backs(), 0);
    assert.equal(r.find('BottomSheetModal').props.visible, false);
    r.find('BottomSheetModal').props.onAfterClose();
    assert.equal(r.backs(), 1);
    assert.equal(r.saves(), 0);
  }
});

test('已有确认记录直接进入；保存失败保留弹窗且可以重试', async () => {
  const accepted = runtime({ accepted: true });
  await accepted.ready();
  assert.equal(accepted.render(), accepted.child);
  const retry = runtime({ failSave: true });
  await retry.ready();
  retry.find('MineCheckbox').props.onPress();
  retry.find('Pressable', '同意').props.onPress();
  await retry.ready();
  assert.equal(retry.find('BottomSheetModal').props.visible, true);
  assert.equal(retry.find('Pressable', '同意').props.disabled, false);
  retry.find('Pressable', '同意').props.onPress();
  await retry.ready();
  retry.find('BottomSheetModal').props.onAfterClose();
  assert.equal(retry.render(), retry.child);
});
