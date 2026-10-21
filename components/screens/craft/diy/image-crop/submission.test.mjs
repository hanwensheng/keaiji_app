/** 运行生产裁剪 Hook，仅替换 React 调度、原生图片处理与草稿/文件边界。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
const settle = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

function harness({ web = false, failImport = false, full = false } = {}) {
  const slots = [], modules = new Map(), deleted = [], alerts = [], imports = [];
  let cursor = 0, effects = [], nativeTask, importTask, nativeCalls = 0, backs = 0;
  let params = { draftId: 'draft', scene: 'background', imageUri: 'file:///original.png', imageWidth: '1000', imageHeight: '1000' };
  const changed = (a, b) => !a || a.some((v, i) => !Object.is(v, b[i]));
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) {
        const slot = { value: initial };
        slot.set = value => { slot.value = typeof value === 'function' ? value(slot.value) : value; };
        slots[index] = slot;
      }
      return [slots[index].value, slots[index].set];
    },
    useRef(initial) { const index = cursor++; return slots[index] ?? (slots[index] = { current: initial }); },
    useMemo(fn, deps) { const index = cursor++; if (!slots[index] || changed(slots[index].deps, deps)) slots[index] = { value: fn(), deps }; return slots[index].value; },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
    useEffect(fn, deps) {
      const index = cursor++, previous = slots[index];
      if (previous && !changed(previous.deps, deps)) return;
      effects.push(() => { previous?.cleanup?.(); slots[index] = { deps, cleanup: fn() }; });
    },
  };
  const chain = new Proxy({}, { get: () => () => chain });
  const api = {
    IS_WEB: web,
    SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
    deleteFileIfExists: uri => deleted.push(uri),
    manipulateAsync: async () => {
      nativeCalls++;
      if (nativeTask) await nativeTask.promise;
      return { uri: 'file:///temporary-crop.png', width: 1000, height: 1000 };
    },
    loadDiyDraft: async () => ({ scenes: { background: { elements: full ? Array(20).fill({}) : [] }, foreground: { elements: [] } } }),
    addImageAssetToDraft: async input => {
      if (importTask) await importTask.promise;
      if (input.isCancelled()) return null;
      if (failImport) throw new Error('copy failed');
      imports.push(input);
      return { elementId: 'new-image' };
    },
  };
  const router = { back: () => backs++ };
  const mocks = {
    react,
    'react-native': { Alert: { alert: (...args) => alerts.push(args) }, Image: {} },
    'expo-router': { useRouter: () => router, useLocalSearchParams: () => params },
    'react-native-gesture-handler': { Gesture: { Pan: () => chain } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0 }) },
    '@/hooks/use-bottom-safe-spacing': { useBottomSafeSpacing: () => 0 },
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: value => value, height: 800 }) },
    './index.api': api,
  };
  const load = (specifier, parent = path.join(process.cwd(), 'entry.ts')) => {
    if (mocks[specifier]) return mocks[specifier];
    let filename = specifier.startsWith('@/') ? path.join(process.cwd(), specifier.slice(2)) : path.resolve(path.dirname(parent), specifier);
    if (!filename.endsWith('.ts')) filename += '.ts';
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} }; modules.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInNewContext(code, { module, exports: module.exports, require: name => load(name, filename), console, setTimeout: fn => { fn(); return 1; } }, { filename });
    return module.exports;
  };
  const { useDiyImageCropLogic: renderCropLogic } = load('./components/screens/craft/diy/image-crop/index.logic');
  const h = {
    deleted, alerts, imports,
    get nativeCalls() { return nativeCalls; }, get backs() { return backs; },
    render() { cursor = 0; effects = []; const result = renderCropLogic(); effects.forEach(run => run()); return result; },
    ready() { h.render().handleStageLayout({ nativeEvent: { layout: { width: 300, height: 500 } } }); h.render(); return h.render(); },
    unmount: () => slots.forEach(slot => slot.cleanup?.()),
    nativeTask: task => { nativeTask = task; }, importTask: task => { importTask = task; },
    changeSource: () => { params = { ...params, imageUri: 'file:///another.png' }; return h.render(); },
  };
  return h;
}

test('裁剪确认同帧单飞，成功只清理临时图并返回一次', async () => {
  const h = harness(); const editor = h.ready();
  const native = deferred(); h.nativeTask(native);
  const submitting = editor.handleConfirm();
  await editor.handleConfirm();
  assert.equal(h.nativeCalls, 1);
  native.resolve(); await submitting;
  assert.equal(h.imports.length, 1);
  assert.equal(h.backs, 1);
  assert.deepEqual(h.deleted, ['file:///temporary-crop.png']);
});

for (const mode of ['unmount', 'source']) test('原生裁剪晚到：' + mode + ' 后清理临时图，不导入/弹窗/导航', async () => {
  const h = harness(); const editor = h.ready();
  const native = deferred(); h.nativeTask(native);
  const submitting = editor.handleConfirm();
  if (mode === 'unmount') h.unmount(); else h.changeSource();
  native.resolve(); await submitting;
  assert.equal(h.imports.length, 0); assert.equal(h.alerts.length, 0); assert.equal(h.backs, 0);
  assert.deepEqual(h.deleted, ['file:///temporary-crop.png']);
});

for (const options of [{ failImport: true }, { full: true }]) test('裁剪写入失败或达到上限时清理临时图，释放提交锁', async () => {
  const h = harness(options); const editor = h.ready();
  await editor.handleConfirm(); await editor.handleConfirm();
  assert.equal(h.nativeCalls, 2); assert.equal(h.alerts.length, 2); assert.equal(h.backs, 0);
  assert.deepEqual(h.deleted, ['file:///temporary-crop.png', 'file:///temporary-crop.png']);
});

test('仓储复制期间离开，取消回调阻止晚到提交', async () => {
  const h = harness(); const editor = h.ready();
  const task = deferred(); h.importTask(task);
  const submitting = editor.handleConfirm(); await settle();
  h.unmount(); task.resolve(); await submitting;
  assert.equal(h.imports.length, 0); assert.equal(h.backs, 0); assert.equal(h.alerts.length, 0);
  assert.deepEqual(h.deleted, ['file:///temporary-crop.png']);
});

test('Web 不删除仍作为素材来源的 URI', async () => {
  const h = harness({ web: true }); await h.ready().handleConfirm();
  assert.equal(h.imports.length, 1); assert.deepEqual(h.deleted, []);
});
