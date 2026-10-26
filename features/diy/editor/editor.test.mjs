/** 执行完整生产 Hook；只替换 React 调度、文件/API、选图和计时器边界。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import babel from '@babel/core';

const settle = () => new Promise(resolve => setImmediate(resolve));
const clone = value => JSON.parse(JSON.stringify(value));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

test('文字描边经统一命令支持复制和自动保存', async () => {
  const h = harness();
  let editor = await h.ready();
  editor.addTextElement('描边文字');
  editor = h.render();
  const sourceId = editor.selectedElement.id;
  editor.updateSelectedImageOutline({ outlineWidth: 1.2, outlineColor: '#F14800', outlineColorSource: 'preset' });
  editor = h.render();
  assert.equal(editor.selectedElement.outlineWidth, 1.2);
  assert.equal(editor.selectedElement.outlineWidth, 1.2);
  editor.duplicateSelectedElement(); editor = h.render();
  assert.notEqual(editor.selectedElement.id, sourceId);
  assert.equal(editor.selectedElement.outlineWidth, 1.2);
  assert.equal(editor.selectedElement.outlineColor, '#F14800');
  editor.updateSelectedImageOutline({ outlineWidth: 0, outlineColor: '#F14800' });
  editor = h.render();
  assert.equal(editor.selectedElement.outlineWidth, undefined);
  assert.equal(editor.getCurrentDraft().scenes.background.elements.find(item => item.id === sourceId).outlineWidth, 1.2);
  const timer = [...h.timers.values()][0];
  await timer.callback();
  await settle();
  const saved = h.saved.at(-1);
  assert.equal(saved.scenes.background.elements.find(item => item.id === sourceId).outlineWidth, 1.2);
  assert.equal(saved.scenes.background.elements.find(item => item.id === editor.selectedElement.id).outlineWidth, undefined);
});

function harness() {
  function gesture(type) {
    const g = { type, events: {}, children: [] };
    for (const key of ['enabled', 'runOnJS', 'minPointers', 'maxPointers', 'minDistance', 'numberOfTaps', 'maxDistance']) g[key] = () => g;
    for (const key of ['onStart', 'onUpdate', 'onEnd', 'onFinalize']) g[key] = (callback) => { g.events[key] = callback; return g; };
    return g;
  }
  const Gesture = Object.fromEntries(['Pan', 'Pinch', 'Rotation', 'Tap'].map((type) => [type, () => gesture(type)]));
  for (const key of ['Simultaneous', 'Exclusive']) Gesture[key] = (...children) => ({ children });
  const slots = [];
  let cursor = 0;
  let effects = [];
  let timerId = 0;
  let disk;
  let sessionTask;
  let readTask;
  let saveTask;
  let failSave = false;
  let importTask;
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
    discardUnreferencedDraftAssets: async () => {},
    replaceImageWithCutoutResult: async params => {
      const snapshot = clone(disk);
      if (importTask) await importTask.promise;
      if (params.isCancelled?.()) return null;
      const element = snapshot.scenes.background.elements.find(item => item.id === params.preparedCutout.elementId);
      const asset = { id: 'cutout-asset', uri: 'file:///cutout.png', width: 100, height: 100, kind: 'cutout-result' };
      element.type = 'cutout'; element.assetId = asset.id;
      snapshot.assets.push(asset);
      return { draft: snapshot, asset, elementId: element.id };
    },
    addImageAssetToDraft: async params => {
      if (importTask) await importTask.promise;
      if (params.isCancelled?.()) return null;
      const asset = { id: 'imported-asset', uri: params.asset.uri, width: 100, height: 100, kind: 'editor-image' };
      const element = queries.createImageLikeElement({ type: 'image', scene: params.scene, name: '图片', assetId: asset.id, width: 100, height: 100 });
      disk.assets.push(asset);
      disk.scenes[params.scene].elements.push(element);
      return { draft: clone(disk), asset, elementId: element.id };
    },
    resolveDiyDraftSession: async () => sessionTask ? sessionTask.promise : clone(disk),
    loadDiyDraft: async () => readTask ? readTask.promise : clone(disk),
    saveDiyDraft: async draft => {
      saved.push(clone(draft));
      if (failSave) { failSave = false; throw new Error("save failed"); }
      if (saveTask) await saveTask.promise;
      disk = clone(draft);
      return clone(disk);
    },
  };
  const modules = new Map();
  const root = process.cwd();
  const mocks = {
    react,
    'react-native-gesture-handler': { Gesture, State: { ACTIVE: 4 } },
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
    const code = filename.endsWith('use-canvas-selection-gestures.ts') ? babel.transformFileSync(filename, {
      configFile: false, babelrc: false, presets: ['@babel/preset-typescript'],
      plugins: ['react-native-reanimated/plugin', '@babel/plugin-transform-modules-commonjs'],
    }).code : ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    vm.runInNewContext(code, {
      exports: module.exports, module, require: name => load(name, filename),
      Uint8Array, console, global: { Error },
      setTimeout: (callback, delay) => { const id = ++timerId; timers.set(id, { callback, delay }); return id; },
      clearTimeout: id => timers.delete(id),
    }, { filename });
    return module.exports;
  };
  const queries = load('@/features/diy/document/queries');
  disk = queries.createEmptyDraft({ modelName: 'test', craftMode: 'dual' });
  const { useDiyEditor } = load('@/features/diy/editor/use-diy-editor');
  const { useCanvasSelectionGestures } = load('@/components/diy-canvas/use-canvas-selection-gestures');
  return {
    queries, saved, timers, exportSignature: load('@/features/diy/export/snapshot').createExportSignature,
    render(params = { draftId: disk.draftId }) {
      cursor = 0;
      effects = [];
      const result = useDiyEditor(params);
      const canvasGestures = useCanvasSelectionGestures({
        element: result.selectedElement ?? { type: 'image', transform: { x: 0, y: 0, width: 100, height: 100, rotation: 0 } },
        renderScale: 1, gestureScale: 1,
        onBeginGesture: result.beginElementGesture, onUpdateTransform: result.updateSelectedTransform,
        onFinishGesture: result.finishElementGesture,
      });
      effects.forEach(run => run());
      return { ...result, canvasGestures };
    },
    async ready() { this.render(); await settle(); return this.render(); },
    unmount: () => slots.forEach(slot => slot.cleanup?.()),
    setDisk: value => { disk = clone(value); },
    getDisk: () => clone(disk),
    sessionTask: task => { sessionTask = task; },
    readTask: task => { readTask = task; },
    saveTask: task => { saveTask = task; },
    failNextSave: () => { failSave = true; },
    importTask: task => { importTask = task; },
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

test('文字手势放大后切换字体、字重和颜色，撤销重做、复制与保存均保留比例', async () => {
  const h = harness();
  let editor = await h.ready();
  editor.addTextElement('字体切换\nAb123');
  editor = h.render();
  const original = clone(editor.selectedElement);
  editor.beginElementGesture();
  editor.updateSelectedTransform({ width: original.transform.width * 2, height: original.transform.height * 2 });
  editor.finishElementGesture();
  editor = h.render();
  const scaled = clone(editor.selectedElement);
  assert.equal(scaled.textScale, 2);
  const assertGeometry = element => {
    for (const key of ['textScale', 'textBaseWidth', 'textBaseHeight', 'transform', 'layoutLines']) {
      assert.equal(JSON.stringify(element[key]), JSON.stringify(scaled[key]), key);
    }
  };
  for (const patch of [
    { fontPresetKey: 'remote-a', fontFamily: 'RemoteA', fontWeight: '400' },
    { fontFamily: 'RemoteA-Bold', fontWeight: '700' },
    { color: '#ff0000' },
  ]) {
    editor.updateSelectedTextStyle(patch); editor = h.render();
    assertGeometry(editor.selectedElement);
  }
  assert.equal(editor.selectedElement.color, '#ff0000');
  editor.duplicateSelectedElement(); editor = h.render();
  assert.equal(editor.selectedElement.textScale, 2);
  assert.equal(editor.selectedElement.fontFamily, 'RemoteA-Bold');
  const saved = await editor.saveNow();
  const restored = saved.scenes.background.elements.find(element => element.id === scaled.id);
  assertGeometry(restored);
  assert.equal(restored.fontWeight, '700');
});

test('文本框缩小时临时预览和最终草稿同步整体比例，基础字号不变', async () => {
  const h = harness();
  let editor = await h.ready();
  editor.addTextElement('hello');
  const originalFontSize = editor.getCurrentDraft().scenes.background.elements[0].fontSize;
  const originalWidth = editor.getCurrentDraft().scenes.background.elements[0].transform.width;
  const originalHeight = editor.getCurrentDraft().scenes.background.elements[0].transform.height;
  editor.beginElementGesture();
  editor.updateSelectedTransform({ width: originalWidth / 2, height: 30 });
  editor = h.render();
  assert.equal(editor.activeTransformOverride.textScale, 0.5);
  editor.finishElementGesture();
  editor = h.render();
  assert.equal(editor.getCurrentDraft().scenes.background.elements[0].fontSize, originalFontSize);
  assert.equal(editor.getCurrentDraft().scenes.background.elements[0].textScale, 0.5);

  editor.beginElementGesture();
  editor.updateSelectedTransform({ width: originalWidth, height: originalHeight * 2 });
  editor = h.render();
  assert.equal(editor.activeTransformOverride.textScale, 1);
  editor.finishElementGesture();
  editor = h.render();
  assert.equal(editor.getCurrentDraft().scenes.background.elements[0].fontSize, originalFontSize);
  assert.equal(editor.getCurrentDraft().scenes.background.elements[0].textScale, 1);
});

test('文本框触及最小尺寸后再放大，文字比例恢复到原始值', async () => {
  const h = harness();
  let editor = await h.ready();
  editor.addTextElement('hello');
  const element = editor.getCurrentDraft().scenes.background.elements[0];
  const baseWidth = element.transform.width;
  const baseHeight = element.transform.height;
  const baseFontSize = element.fontSize;

  editor.beginElementGesture();
  editor.updateSelectedTransform({ width: 1, height: 1 });
  editor = h.render();
  assert.equal(editor.activeTransformOverride.transform.width, 36);
  assert.equal(editor.activeTransformOverride.transform.height, 36);
  assert.equal(editor.activeTransformOverride.textScale, Math.min(36 / baseWidth, 36 / baseHeight));
  editor.finishElementGesture();

  editor = h.render();
  editor.beginElementGesture();
  editor.updateSelectedTransform({ width: baseWidth, height: baseHeight });
  editor = h.render();
  assert.equal(editor.activeTransformOverride.textScale, 1);
  editor.finishElementGesture();
  editor = h.render();
  const restored = editor.getCurrentDraft().scenes.background.elements[0];
  assert.equal(restored.fontSize, baseFontSize);
  assert.equal(restored.textScale, 1);
});

test('手势结束一次写回，废弃旧预览与工厂成图；无位移不写回或废弃成图', async () => {
  const h = harness();
  const draft = h.getDisk();
  draft.exports.renderedPreviewUri = 'old-preview';
  draft.exports.previewBackgroundTextureUri = 'old-preview-bg';
  draft.exports.previewForegroundTextureUri = 'old-preview-fg';
  draft.exports.printImg1Uri = 'old-print';
  draft.exports.factoryCompositeStatus = 'ready';
  h.setDisk(draft);
  let editor = await h.ready();
  editor.addTextElement('hello');
  editor.beginElementGesture();
  editor.updateSelectedTransform({ x: 110, width: 180 });
  editor.finishElementGesture();
  const next = editor.getCurrentDraft();
  assert.equal(next.scenes.background.elements[0].transform.x, 110);
  assert.equal(next.exports.printImg1Uri, undefined);
  assert.equal(next.exports.renderedPreviewUri, undefined);
  assert.equal(next.exports.previewBackgroundTextureUri, undefined);
  assert.equal(next.exports.previewForegroundTextureUri, undefined);
  assert.equal(next.exports.factoryCompositeStatus, 'idle');
  editor.beginElementGesture();
  editor.finishElementGesture();
  editor = h.render();
  assert.equal(editor.selectedElement.transform.x, 110);
  assert.equal(editor.getCurrentDraft(), next);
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
  await settle(); // 写盘与自动保存共用队列，任务到队首才开始。
  assert.equal(h.saved.length, 1);
  editor = h.render();
  assert.equal(editor.isSaving, true);
  task.resolve();
  const [a, b] = await Promise.all([first, repeated]);
  assert.equal(a.exports.printImg1Uri, 'new-print');
  assert.equal(b.exports.printImg1Uri, 'new-print');
  assert.equal(a.exports.printImg1RemoteUri, undefined);
  editor = h.render();
  assert.equal(editor.isSaving, false);
  assert.equal(editor.hasUnsavedChanges, false);
  const submitted = await editor.submitDraft({ printImg2Uri: 'foreground-print' });
  assert.equal(submitted.exports.printImg2Uri, 'foreground-print');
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

test('裁剪回填选中新图层，删除后保存重载不复活', async () => {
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
  assert.equal(editor.getCurrentDraft().scenes.background.elements.length, 0);
  await editor.saveNow();
  await editor.reloadDraft();
  editor = h.render();
  assert.equal(editor.selectedElement, undefined);
});


test('实际 worklet 手势提交双场景图片位置，切换 A→B→A、保存及重载均保留', async () => {
  const h = harness(), draft = h.getDisk();
  for (const scene of ['background', 'foreground']) {
    draft.scenes[scene].elements = ['a', 'b'].map((id) => ({
      id: scene + id, scene, type: 'image', assetId: scene + id, name: id, visible: true,
      contentMode: 'contain', opacity: 1, locked: false, zIndex: id === 'a' ? 0 : 1,
      createdAt: '2026-10-13T00:00:00.000Z', updatedAt: '2026-10-13T00:00:00.000Z',
      transform: { x: 20, y: 30, width: 100, height: 150, rotation: 0 },
    }));
  }
  h.setDisk(draft);
  let editor = await h.ready();
  for (const scene of ['background', 'foreground']) {
    editor.selectScene(scene); editor.selectElement(scene + 'a'); editor = h.render();
    const drag = editor.canvasGestures.rootGesture.children[0].children[2];
    drag.events.onStart(); drag.events.onUpdate({ translationX: 25, translationY: 35 });
    editor = h.render(); // 高频临时变换已经显示，结束时仍必须落入草稿。
    drag.events.onFinalize({ oldState: 4, state: 5 });
    assert.equal(editor.getCurrentDraft().scenes[scene].elements[0].transform.x, 45);
    editor.selectElement(scene + 'b'); editor = h.render();
    editor.selectElement(scene + 'a'); editor = h.render();
    assert.equal(editor.selectedElement.transform.x, 45);
    assert.equal(editor.selectedElement.transform.y, 65);
    assert.equal(editor.activeTransformOverride, undefined);
  }
  await editor.saveNow();
  const reloaded = harness(); reloaded.setDisk(h.getDisk());
  const restored = await reloaded.ready();
  for (const scene of ['background', 'foreground']) {
    assert.equal(restored.draft.scenes[scene].elements[0].transform.x, 45);
    assert.equal(restored.draft.scenes[scene].elements[0].transform.y, 65);
  }
});


test('导出后、开始保存前有新编辑：签名失效不写入旧成图', async () => {
  const h = harness();
  const editor = await h.ready();
  editor.addTextElement('before');
  const signature = h.exportSignature(editor.getCurrentDraft());
  editor.addTextElement('after');
  const saved = await editor.saveNow({ expectedExportSignature: signature, printImg1Uri: 'stale-print' });
  assert.equal(saved, null);
  assert.equal(h.saved.length, 0);
  assert.equal(editor.getCurrentDraft().scenes.background.elements.length, 2);
});

test('写盘中继续编辑：补写最新草稿，不回填旧成图也不重置未保存基线', async () => {
  const h = harness();
  const editor = await h.ready();
  editor.addTextElement('before');
  const signature = h.exportSignature(editor.getCurrentDraft());
  const task = deferred();
  h.saveTask(task);
  const saving = editor.saveNow({ expectedExportSignature: signature, printImg1Uri: 'stale-print', renderedPreviewUri: 'stale-preview' });
  await settle();
  editor.addTextElement('after');
  task.resolve();
  assert.equal(await saving, null);
  assert.equal(h.saved.length, 2, '原生写入不可撤销，随后补写最新会话');
  assert.equal(h.getDisk().scenes.background.elements.length, 2);
  assert.equal(h.getDisk().exports.printImg1Uri, undefined);
  assert.equal(h.render().getCurrentDraft().scenes.background.elements.length, 2);
  assert.equal(h.render().hasUnsavedChanges, true);
});

test('旧自动保存排在手动保存后：到队首读最新 ref，不覆盖新印刷图', async () => {
  const h = harness();
  let editor = await h.ready();
  editor.addTextElement('design');
  editor = h.render();
  const timer = [...h.timers.values()][0];
  const task = deferred();
  h.saveTask(task);
  const saving = editor.saveNow({ printImg1Uri: 'latest-print', renderedPreviewUri: 'latest-preview' });
  await settle();
  timer.callback();
  await settle();
  assert.equal(h.saved.length, 1, '自动保存等待当前手动写入');
  task.resolve();
  assert.ok(await saving);
  await settle();
  assert.equal(h.getDisk().exports.printImg1Uri, 'latest-print');
  assert.equal(h.getDisk().exports.renderedPreviewUri, 'latest-preview');
});

test('卸载及截图取消门禁阻止晚到保存回填；已开始写盘不伪称可取消', async () => {
  for (const reason of ['unmount', 'cancel']) {
    const h = harness();
    const editor = await h.ready();
    editor.addTextElement('draft');
    const task = deferred();
    h.saveTask(task);
    let cancelled = false;
    const saving = editor.submitDraft({ printImg1Uri: 'print', isExportCancelled: () => cancelled });
    await settle();
    if (reason === 'unmount') h.unmount();
    else cancelled = true;
    task.resolve();
    assert.equal(await saving, null);
    assert.equal(editor.getCurrentDraft().exports.printImg1Uri, undefined);
    assert.equal(h.getDisk().exports.printImg1Uri, 'print', '已经开始的原生写入仍可能完成');
  }
});


test('写盘中切场景不回填旧 activeScene，最新场景补写到磁盘', async () => {
  const h = harness();
  const editor = await h.ready();
  editor.addTextElement('design');
  const task = deferred();
  h.saveTask(task);
  const saving = editor.saveNow({ printImg1Uri: 'print' });
  await settle();
  editor.selectScene('foreground');
  task.resolve();
  assert.equal(await saving, null);
  assert.equal(editor.getCurrentDraft().activeScene, 'foreground');
  assert.equal(h.getDisk().activeScene, 'foreground');
});


test('共享手动保存的另一个调用取消后，不将首任务成功误报为该调用成功', async () => {
  const h = harness();
  const editor = await h.ready();
  const pending = deferred();
  h.saveTask(pending);
  let cancelled = false;
  const first = editor.saveNow({ printImg1Uri: 'print' });
  const repeated = editor.saveNow({ isExportCancelled: () => cancelled });
  await settle();
  cancelled = true;
  pending.resolve();
  assert.ok(await first);
  assert.equal(await repeated, null);
  assert.equal(h.saved.length, 1);
});

test('普通保存持久化展示纹理且不冒充印刷图；再次编辑同时清空展示和印刷输出', async () => {
  const h = harness();
  let editor = await h.ready();
  editor.addTextElement('快速保存');
  const saved = await editor.saveNow({ renderedPreviewUri: 'preview',
    previewBackgroundTextureUri: 'preview-bg', previewForegroundTextureUri: 'preview-fg' });
  assert.equal(saved.exports.previewBackgroundTextureUri, 'preview-bg');
  assert.equal(saved.exports.previewForegroundTextureUri, 'preview-fg');
  assert.equal(saved.exports.printImg1Uri, undefined);
  assert.equal(saved.exports.printImg2Uri, undefined);
  assert.equal(h.getDisk().exports.previewForegroundTextureUri, 'preview-fg');
  editor = h.render();
  assert.equal(editor.hasUnsavedChanges, false);
  editor.addTextElement('新设计');
  assert.equal(editor.getCurrentDraft().exports.previewBackgroundTextureUri, undefined);
  assert.equal(editor.getCurrentDraft().exports.previewForegroundTextureUri, undefined);
});

test('焦点刷新读取期间的新编辑不被旧磁盘快照覆盖', async () => {
  const h = harness();
  const editor = await h.ready();
  const task = deferred();
  h.readTask(task);
  const reloading = editor.reloadDraft();
  editor.addTextElement('读取期间的新文字');
  task.resolve(h.getDisk());
  assert.equal(await reloading, null);
  assert.equal(editor.getCurrentDraft().scenes.background.elements[0].text, '读取期间的新文字');
});

test('焦点刷新在卸载或换草稿后晚到，不再回填旧文档', async () => {
  for (const mode of ['unmount', 'switch']) {
    const h = harness();
    const editor = await h.ready();
    const old = h.getDisk();
    const task = deferred(); h.readTask(task);
    const reloading = editor.reloadDraft();
    if (mode === 'unmount') h.unmount();
    else {
      const next = h.queries.createEmptyDraft({ modelName: '另一个草稿' });
      h.setDisk(next); h.render({ draftId: next.draftId }); await settle();
    }
    task.resolve(old);
    assert.equal(await reloading, null);
    if (mode === 'switch') assert.equal(editor.getCurrentDraft().product.modelName, '另一个草稿');
  }
});


test('相册等待期间的文字编辑保留并保存最新内容', async () => {
  const h = harness();
  let editor = await h.ready();
  const picker = deferred();
  h.picker(picker.promise);
  const importing = editor.addImageFromPicker();
  editor.addTextElement('选图期间');
  picker.resolve({ canceled: false, assets: [{ uri: 'file:///picked.png', width: 100, height: 100 }] });
  assert.equal(await importing, true);
  editor = h.render();
  assert.equal(editor.draft.scenes.background.elements.length, 2);
  assert.equal(h.getDisk().scenes.background.elements.length, 2);

  assert.equal(editor.draft.scenes.background.elements[0].text, '选图期间');
});

test('素材准备期间的新文字不会被整份仓储结果覆盖', async () => {
  const h = harness();
  let editor = await h.ready();
  const task = deferred(); h.importTask(task);
  h.picker({ canceled: false, assets: [{ uri: 'file:///picked.png', width: 100, height: 100 }] });
  const importing = editor.addImageFromPicker();
  await settle();
  editor.addTextElement('复制期间');
  task.resolve();
  assert.equal(await importing, true);
  editor = h.render();
  assert.equal(editor.draft.scenes.background.elements.length, 2);
  assert.equal(h.getDisk().scenes.background.elements.length, 2);
});

test('选图后卸载拒绝晚到结果，重复点击只启动一次', async () => {
  const h = harness();
  const editor = await h.ready();
  const picker = deferred(); h.picker(picker.promise);
  const importing = editor.addImageFromPicker();
  assert.equal(await editor.addImageFromPicker(), false);
  h.unmount();
  picker.resolve({ canceled: false, assets: [{ uri: 'file:///picked.png', width: 100, height: 100 }] });
  assert.equal(await importing, false);
  assert.equal(h.saved.length, 0);
});


test('确认抠图等待期间的新位置和其他文字仅通过增量合并', async () => {
  const h = harness();
  let editor = await h.ready();
  h.picker({ canceled: false, assets: [{ uri: 'file:///picked.png', width: 100, height: 100 }] });
  await editor.addImageFromPicker(); editor = h.render();
  const imageId = editor.selectedElement.id;
  const task = deferred(); h.importTask(task);
  const confirming = editor.confirmSelectedImageCutout({ elementId: imageId, sourceAssetId: 'imported-asset', remoteUri: 'https://cutout.png' });
  await settle();
  editor.beginElementGesture(); editor.updateSelectedTransform({ x: 62 }); editor.finishElementGesture();
  editor.addTextElement('抠图等待期间');
  task.resolve();
  assert.equal((await confirming).status, 'success');
  editor = h.render();
  const image = editor.draft.scenes.background.elements.find(item => item.id === imageId);
  assert.equal(image.type, 'cutout');
  assert.equal(image.transform.x, 62);
  assert.equal(editor.draft.scenes.background.elements.length, 2);
  assert.equal(h.getDisk().scenes.background.elements.find(item => item.id === imageId).transform.x, 62);
});


test('新编辑器不暴露历史栈、独立图库与待确认图库入口', async () => {
  const h = harness();
  const editor = await h.ready();
  for (const key of ['undo', 'redo', 'canUndo', 'canRedo', 'cutoutLibraryAssets', 'pendingCutoutAsset', 'addCutoutToCanvas', 'dismissPendingCutout', 'removeCutoutAsset', 'addCutoutFromPicker']) {
    assert.equal(Object.hasOwn(editor, key), false, key);
  }
  assert.equal(typeof editor.cutoutSelectedImage, 'function');
  assert.equal(typeof editor.confirmSelectedImageCutout, 'function');
});

test('手势提交只更新开始时的目标，保留期间新建的其他图层', async () => {
  const h = harness(); let editor = await h.ready();
  editor.addTextElement('手势目标'); editor = h.render();
  const targetId = editor.selectedElement.id;
  editor.beginElementGesture(); editor.updateSelectedTransform({ x: 91 });
  editor.addTextElement('期间新增'); editor.finishElementGesture();
  const draft = editor.getCurrentDraft();
  assert.equal(draft.scenes.background.elements.find(item => item.id === targetId).transform.x, 91);
  assert.equal(draft.scenes.background.elements.length, 2);
  assert.equal(draft.scenes.background.elements[1].text, '期间新增');
});

for (const action of ['delete', 'lock', 'scene']) test('手势期间' + action + '后拒绝晚到变换', async () => {
  const h = harness(); let editor = await h.ready();
  editor.addTextElement('目标'); editor = h.render();
  const target = clone(editor.selectedElement);
  editor.beginElementGesture(); editor.updateSelectedTransform({ x: 123 });
  if (action === 'delete') editor.deleteElementById(target.id);
  if (action === 'lock') editor.toggleSelectedLocked();
  if (action === 'scene') editor.selectScene('foreground');
  editor.finishElementGesture();
  const element = editor.getCurrentDraft().scenes.background.elements.find(item => item.id === target.id);
  if (action === 'delete') assert.equal(element, undefined);
  else assert.equal(element.transform.x, target.transform.x);
  assert.equal(h.render().activeTransformOverride, undefined);
});


test('颜色写盘期间的新文字、位置与再次切色保留，补写最终意图', async () => {
  const h = harness();
  const disk = h.getDisk();
  disk.product.colorVariants = [{ id: 'red', baseImageUri: 'red.png' }, { id: 'blue', baseImageUri: 'blue.png' }];
  h.setDisk(disk);
  let editor = await h.ready();
  editor.addTextElement('原文字'); editor = h.render();
  const gate = deferred(); h.saveTask(gate);
  const first = editor.switchColorVariant('red');
  await settle();
  editor = h.render();
  assert.equal(editor.draft.product.activeColorVariantId, 'red');
  editor.updateSelectedTextContent('等待期间的新文字');
  editor.beginElementGesture();
  editor.updateSelectedTransform({ x: 42 });
  editor.finishElementGesture();
  const second = editor.switchColorVariant('blue');
  editor = h.render();
  gate.resolve();
  await Promise.all([first, second]);
  editor = h.render();
  assert.equal(editor.draft.product.activeColorVariantId, 'blue');
  assert.equal(editor.draft.scenes.background.elements[0].text, '等待期间的新文字');
  assert.equal(h.getDisk().product.caseBaseImageUri, 'blue.png');
  assert.equal(h.getDisk().scenes.background.elements[0].transform.x, 42);
  assert.equal(h.getDisk().scenes.background.elements[0].text, '等待期间的新文字');
  assert.equal(editor.hasUnsavedChanges, true);
});

test('清空同步移除旧内容，等待保存期间新建图层不被旧结果删除', async () => {
  const h = harness(); let editor = await h.ready();
  editor.addTextElement('旧文字'); editor = h.render();
  const gate = deferred(); h.saveTask(gate);
  const clearing = editor.resetEditorContent();
  assert.equal(editor.getCurrentDraft().scenes.background.elements.length, 0);
  await settle(); editor = h.render();
  editor.addTextElement('清空之后新建'); editor = h.render();
  gate.resolve(); await clearing; editor = h.render();
  assert.equal(editor.draft.scenes.background.elements[0].text, '清空之后新建');
  assert.equal(h.getDisk().scenes.background.elements[0].text, '清空之后新建');
  assert.equal(editor.selectedElement.text, '清空之后新建');
});

test('产品保存失败保留本地选择和编辑，可经手动保存重试', async () => {
  const h = harness(); let editor = await h.ready();
  editor.addTextElement('保留'); editor = h.render();
  h.failNextSave();
  assert.equal(await editor.syncProductSelection({ caseBaseImageUri: 'new.png' }), null);
  editor = h.render();
  assert.match(editor.errorMessage, /保存失败/);
  assert.equal(editor.draft.product.caseBaseImageUri, 'new.png');
  assert.equal(editor.draft.scenes.background.elements[0].text, '保留');
  assert.ok(await editor.saveNow());
  assert.equal(h.getDisk().product.caseBaseImageUri, 'new.png');
});

test('产品检查点排队后切草稿或卸载，不替新会话保存或回填', async () => {
  for (const leave of ['switch', 'unmount']) {
    const h = harness(); let editor = await h.ready();
    const gate = deferred(); h.saveTask(gate);
    const saving = editor.saveNow(); await settle();
    const product = editor.syncProductSelection({ caseBaseImageUri: 'old-session.png' });
    if (leave === 'unmount') h.unmount();
    else {
      const next = h.queries.createEmptyDraft({ modelName: 'another', craftMode: 'dual' });
      h.setDisk(next); h.render({ draftId: next.draftId }); await settle();
      editor = h.render({ draftId: next.draftId });
      assert.equal(editor.draft.draftId, next.draftId);
    }
    gate.resolve(); await saving;
    assert.equal(await product, null);
    assert.equal(h.saved.length, 1);
    if (leave === 'switch') assert.equal(editor.getCurrentDraft().product.caseBaseImageUri, undefined);
  }
});

test('产品补记快照固定颜色列表，不受调用方随后修改影响', async () => {
  const h = harness(); let editor = await h.ready();
  const variants = [{ id: 'a', baseImageUri: 'a.png' }];
  const task = editor.syncProductSelection({ colorVariants: variants });
  variants[0].baseImageUri = 'tampered.png';
  await task; editor = h.render();
  assert.equal(editor.draft.product.colorVariants[0].baseImageUri, 'a.png');
  assert.equal(h.getDisk().product.colorVariants[0].baseImageUri, 'a.png');
  assert.equal(editor.updateRenderedPreviewUri, undefined);
});

test('单/双层图片 0.1～10 倍预览、提交及重载一致，大图仍可左右移动', async () => {
  const h = harness();
  const draft = h.getDisk();
  for (const scene of ['background', 'foreground']) {
    draft.scenes[scene].elements = [{
      id: scene + '-image', type: 'image', scene, assetId: 'asset', name: '图片',
      contentMode: 'contain', opacity: 1, visible: true, locked: false,
      scaleBaseWidth: 100,
      transform: { x: 60, y: 155, width: 100, height: 150, rotation: 0 },
    }];
  }
  h.setDisk(draft);
  let editor = await h.ready();
  for (const scene of ['background', 'foreground']) {
    editor.selectScene(scene); editor.selectElement(scene + '-image'); editor = h.render();
    for (const width of [10, 1000, 2000, 1]) {
      editor.beginElementGesture();
      editor.updateSelectedTransform({ width, height: width * 1.5, x: 110 - width / 2, y: 230 - width * 0.75 });
      editor = h.render();
      const expected = Math.max(10, Math.min(1000, width));
      assert.equal(editor.activeTransformOverride.transform.width, expected);
      assert.equal(editor.activeTransformOverride.transform.height, expected * 1.5);
      assert.equal(editor.activeTransformOverride.transform.x + expected / 2, 110);
      editor.finishElementGesture(); editor = h.render();
      assert.equal(editor.selectedElement.transform.width, expected, '最终提交不能再把图片强制撑到 36');
    }
    editor.beginElementGesture();
    editor.updateSelectedTransform({ width: 1000, height: 1500, x: -390, y: -520 });
    editor.finishElementGesture(); editor = h.render();
    for (const x of [-700, -100]) {
      editor.beginElementGesture(); editor.updateSelectedTransform({ x });
      editor.finishElementGesture(); editor = h.render();
      assert.equal(editor.selectedElement.transform.x, x, '不再受固定 1.2 倍画布越界范围限制');
    }
  }
  await editor.saveNow(); await editor.reloadDraft(); editor = h.render();
  for (const scene of ['background', 'foreground']) {
    const image = editor.getCurrentDraft().scenes[scene].elements[0];
    assert.equal(image.transform.width, 1000);
    assert.equal(image.transform.x, -100);
    assert.equal(image.scaleBaseWidth, 100);
  }
});

test('右上角手柄横纵位移越过临界线时，图片预览和最终保存的倍数均不突跳', async () => {
  const h = harness(), draft = h.getDisk();
  const image = h.queries.createImageLikeElement({ type: 'image', scene: 'background', name: '图片', assetId: 'asset', width: 100, height: 233 });
  draft.scenes.background.elements = [image]; h.setDisk(draft);
  let editor = await h.ready(); editor.selectElement(image.id); editor = h.render();
  const gesture = editor.canvasGestures.resizeGesture;
  gesture.events.onStart();
  gesture.events.onUpdate({ translationX: 69.9, translationY: 70 });
  editor = h.render();
  const before = editor.activeTransformOverride.transform;
  gesture.events.onUpdate({ translationX: 70.1, translationY: 70 });
  // 结束时 flush 节流中的最后一帧，再统一提交草稿。
  gesture.events.onFinalize({ oldState: 4, state: 5 }); editor = h.render();
  assert.ok(Math.abs(editor.selectedElement.transform.width - before.width) < 0.2);
  const savedWidth = editor.selectedElement.transform.width;
  await editor.saveNow(); await editor.reloadDraft(); editor = h.render();
  assert.equal(editor.selectedElement.transform.width, savedWidth);
});
