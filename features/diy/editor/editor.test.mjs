/** 执行完整生产 Hook；只替换 React 调度、文件/API、选图和计时器边界。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const settle = () => new Promise(resolve => setImmediate(resolve));
const clone = value => JSON.parse(JSON.stringify(value));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

function harness() {
  const slots = [];
  let cursor = 0;
  let effects = [];
  let timerId = 0;
  let disk;
  let sessionTask;
  let saveTask;
  let pickerResult = { canceled: true };
  let header = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const timers = new Map();
  const saved = [];
  const changed = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) {
        const slot = { value: initial };
        slot.setter = value => { slot.value = typeof value === 'function' ? value(slot.value) : value; };
        slots[index] = slot;
      }
      return [slots[index].value, slots[index].setter];
    },
    useRef(initial) {
      const index = cursor++;
      return slots[index] ?? (slots[index] = { current: initial });
    },
    useMemo(callback, deps) {
      const index = cursor++;
      if (!slots[index] || changed(slots[index].deps, deps)) slots[index] = { value: callback(), deps };
      return slots[index].value;
    },
    useCallback(callback, deps) { return react.useMemo(() => callback, deps); },
    useEffect(callback, deps) {
      const index = cursor++;
      const previous = slots[index];
      if (previous && !changed(previous.deps, deps)) return;
      effects.push(() => {
        previous?.cleanup?.();
        slots[index] = { deps, cleanup: callback() };
      });
    },
  };
  const api = {
    resolveDiyDraftSession: async () => sessionTask ? sessionTask.promise : clone(disk),
    syncRemoteCutoutLibrary: async () => null,
    loadDiyDraft: async () => clone(disk),
    saveDiyDraft: async draft => {
      saved.push(clone(draft));
      if (saveTask) await saveTask.promise;
      disk = clone(draft);
      return clone(disk);
    },
  };
  const modules = new Map();
  const root = process.cwd();
  const mocks = {
    react,
    'expo-router': { useRouter: () => ({ push() {} }) },
    'expo-image-picker': {
      launchImageLibraryAsync: async () => pickerResult,
      launchCameraAsync: async () => pickerResult,
      requestCameraPermissionsAsync: async () => ({ granted: false, canAskAgain: false }),
    },
    '@/utils/file-system': { readFileHeaderBytes: async () => header },
  };
  const load = (specifier, parent = path.join(root, 'entry.ts')) => {
    if (mocks[specifier]) return mocks[specifier];
    let filename = specifier.startsWith('@/') ? path.join(root, specifier.slice(2)) : path.resolve(path.dirname(parent), specifier);
    if (filename === path.join(root, 'features/diy/draft')) return api;
    if (!path.extname(filename)) filename += '.ts';
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    vm.runInNewContext(code, {
      exports: module.exports, module, require: name => load(name, filename),
      Uint8Array, console,
      setTimeout: (callback, delay) => { const id = ++timerId; timers.set(id, { callback, delay }); return id; },
      clearTimeout: id => timers.delete(id),
    }, { filename });
    return module.exports;
  };
  const queries = load('@/features/diy/document/queries');
  disk = queries.createEmptyDraft({ modelName: 'test', craftMode: 'dual' });
  const { useDiyEditor } = load('@/features/diy/editor/use-diy-editor');
  return {
    queries, saved, timers,
    render(params = { draftId: disk.draftId }) {
      cursor = 0;
      effects = [];
      const result = useDiyEditor(params);
      effects.forEach(run => run());
      return result;
    },
    async ready() { this.render(); await settle(); return this.render(); },
    unmount: () => slots.forEach(slot => slot.cleanup?.()),
    setDisk: value => { disk = clone(value); },
    getDisk: () => clone(disk),
    sessionTask: task => { sessionTask = task; },
    saveTask: task => { saveTask = task; },
    picker: result => { pickerResult = result; },
    header: value => { header = value; },
  };
}

test('加载任务 cleanup 后不写回旧草稿，新任务可正常恢复', async () => {
  const h = harness();
  const task = deferred();
  const old = h.getDisk();
  h.sessionTask(task);
  h.render({ draftId: 'old' });
  h.sessionTask(null);
  const next = h.queries.createEmptyDraft({ modelName: 'new' });
  h.setDisk(next);
  h.render({ draftId: next.draftId });
  await settle();
  task.resolve(old);
  await settle();
  const editor = h.render({ draftId: next.draftId });
  assert.equal(editor.draftId, next.draftId);
  assert.equal(editor.isLoading, false);
});

test('同帧添加/选中/手势读取同步 ref，翻转原子合并临时变换', async () => {
  const h = harness();
  let editor = await h.ready();
  editor.addTextElement('hello');
  editor.beginElementGesture();
  editor.updateSelectedTransform({ x: 80, rotation: 90 });
  const before = editor.getCurrentDraft().scenes.background.elements[0];
  assert.notEqual(before.transform.x, 80);
  editor.flipSelectedElement('horizontal');
  const flipped = editor.getCurrentDraft().scenes.background.elements[0];
  assert.equal(flipped.transform.x, 80);
  assert.equal(flipped.transform.rotation, 90);
  assert.equal(flipped.transform.flipX, true);
  editor.finishElementGesture();
  editor = h.render();
  assert.equal(editor.activeTransformOverride, undefined);
  assert.equal(editor.selectedElement.id, flipped.id);
  assert.equal(editor.hasUnsavedChanges, true);
});

test('手势结束一次写回，废弃旧预览与工厂成图；无位移不新增历史', async () => {
  const h = harness();
  const draft = h.getDisk();
  draft.renderedPreviewUri = 'old-preview';
  draft.printImg1Uri = 'old-print';
  draft.factoryCompositeStatus = 'ready';
  h.setDisk(draft);
  let editor = await h.ready();
  editor.addTextElement('hello');
  editor.beginElementGesture();
  editor.updateSelectedTransform({ x: 110, width: 180 });
  editor.finishElementGesture();
  const next = editor.getCurrentDraft();
  assert.equal(next.scenes.background.elements[0].transform.x, 110);
  assert.equal(next.printImg1Uri, undefined);
  assert.equal(next.renderedPreviewUri, undefined);
  assert.equal(next.factoryCompositeStatus, 'idle');
  editor.beginElementGesture();
  editor.finishElementGesture();
  editor.undo();
  editor = h.render();
  assert.notEqual(editor.selectedElement.transform.x, 110);
});

test('20 层新增/复制共用预算；到顶排序为空操作；删除不影响另一场景', async () => {
  const h = harness();
  let editor = await h.ready();
  for (let i = 0; i < 20; i++) editor.addTextElement('text-' + i);
  editor = h.render();
  const id = editor.selectedElement.id;
  editor.addTextElement('21');
  editor.duplicateSelectedElement();
  assert.equal(editor.getCurrentDraft().scenes.background.elements.length, 20);
  const before = editor.getCurrentDraft();
  editor.moveSelectedLayerToEdge('front');
  assert.equal(editor.getCurrentDraft(), before);
  editor.selectScene('foreground');
  editor.deleteElementById(id);
  assert.equal(editor.getCurrentDraft().scenes.background.elements.length, 20);
  editor.selectScene('background');
  editor.selectElement(id);
  editor.deleteElementById(id);
  assert.equal(editor.getCurrentDraft().scenes.background.elements.length, 19);
  assert.equal(editor.getCurrentDraft().scenes.foreground.elements.length, 0);
});

test('手动保存单飞，更新导出图清远端旧图；提交只保存并返回草稿', async () => {
  const h = harness();
  const task = deferred();
  let editor = await h.ready();
  editor.addTextElement('hello');
  h.saveTask(task);
  const first = editor.saveNow({ printImg1Uri: 'new-print', renderedPreviewUri: 'new-preview' });
  const repeated = editor.saveNow({ printImg1Uri: 'ignored-repeat' });
  assert.equal(h.saved.length, 1);
  editor = h.render();
  assert.equal(editor.isSaving, true);
  task.resolve();
  const [a, b] = await Promise.all([first, repeated]);
  assert.equal(a.printImg1Uri, 'new-print');
  assert.equal(b.printImg1Uri, 'new-print');
  assert.equal(a.printImg1RemoteUri, undefined);
  editor = h.render();
  assert.equal(editor.isSaving, false);
  assert.equal(editor.hasUnsavedChanges, false);
  const submitted = await editor.submitDraft({ printImg2Uri: 'foreground-print' });
  assert.equal(submitted.printImg2Uri, 'foreground-print');
  assert.equal(h.saved.length, 2);
});

test('静默自动保存防抖，保持手动 loading 与编辑基线，卸载清未开始的计时器', async () => {
  const h = harness();
  let editor = await h.ready();
  editor.addTextElement('one');
  editor = h.render();
  assert.equal(h.timers.size, 1);
  editor.addTextElement('two');
  editor = h.render();
  assert.equal(h.timers.size, 1);
  const timer = [...h.timers.values()][0];
  assert.equal(timer.delay, 450);
  timer.callback();
  await settle();
  editor = h.render();
  assert.equal(editor.isSaving, false);
  assert.equal(editor.hasUnsavedChanges, true);
  assert.equal(h.saved[0].scenes.background.elements.length, 2);
  h.unmount();
  assert.equal(h.timers.size, 0);
});

test('相册取消、相机拒绝和动图拦截都不新增图层或保存', async () => {
  const h = harness();
  let editor = await h.ready();
  assert.equal(await editor.addImageFromPicker(), false);
  assert.equal(await editor.addImageFromPicker('camera'), false);
  h.picker({ canceled: false, assets: [{ uri: 'file:///test.gif', width: 100, height: 100, mimeType: 'image/gif' }] });
  h.header(new Uint8Array([71, 73, 70, 56, 57, 97]));
  assert.equal(await editor.addImageFromPicker(), false);
  editor = h.render();
  assert.equal(editor.elementCount, 0);
  assert.equal(h.saved.length, 0);
  assert.match(editor.errorMessage, /动图|GIF|静态/);
});

test('裁剪回填选中新图层，丢失选中目标时清理；兼容撤销/重做不丢层', async () => {
  const h = harness();
  let editor = await h.ready();
  const next = h.getDisk();
  const text = h.queries.createTextElement('background', 'crop-return');
  next.scenes.background.elements.push(text);
  h.setDisk(next);
  await editor.reloadDraft();
  editor = h.render();
  assert.equal(editor.selectedElement.id, text.id);
  editor.deleteSelectedElement();
  editor.undo();
  assert.equal(editor.getCurrentDraft().scenes.background.elements.length, 1);
  editor.redo();
  assert.equal(editor.getCurrentDraft().scenes.background.elements.length, 0);
  await editor.saveNow();
  await editor.reloadDraft();
  editor = h.render();
  assert.equal(editor.selectedElement, undefined);
});
