import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const compile = text => ts.transpileModule(text, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const querySource = ts.createSourceFile('queries.ts', readFileSync(new URL('../document/queries.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
const cloneNode = querySource.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'cloneDraft');
const cloneExports = {};
vm.runInNewContext(compile(cloneNode.getText(querySource)), { exports: cloneExports });
const production = {};
const leaseExports = {
  acquireDiyExportAssetLease: () => () => {},
  waitForDiyExportAssetLeases: () => Promise.resolve(),
};
vm.runInNewContext(compile(readFileSync(new URL('./snapshot.ts', import.meta.url), 'utf8')), {
  exports: production,
  require: path => {
    if (path === '../document/queries') return cloneExports;
    if (path === './asset-lease') return leaseExports;
    throw new Error('Unexpected import: ' + path);
  },
});
const { buildExportSnapshot, buildPrintExportPlan, isExportSnapshotCurrent } = production;

function draft(mode = 'dual') {
  return {
    draftId: 'draft-1', updatedAt: 'before', product: { craftMode: mode, caseLineImageUri: 'line-v1' },
    scenes: {
      background: { key: 'background', backgroundOpacity: 1, elements: [{ id: 'image', type: 'image', assetId: 'asset', transform: { x: 10, flipX: true } }] },
      foreground: { key: 'foreground', backgroundOpacity: 1, elements: [{ id: 'text', type: 'text', text: '初始文字', transform: { x: 20 } }] },
    },
    assets: [{ id: 'asset', uri: 'file:///original-v1.png' }],
    exports: {},
  };
}

function setup(capture, mode = 'dual') {
  let current = draft(mode);
  const source = ts.createSourceFile('export.ts', readFileSync(new URL('../../../components/screens/craft/diy/workspace/export/use-diy-export.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  let callback;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'performCaptureOrderPrintImages') callback = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(source);
  const resets = [];
  const run = vm.runInNewContext(compile('(' + callback.getText(source) + ')'), {
    mountedRef: { current: true }, releaseCapture: () => {},
    useCallback: fn => fn, getCurrentDraft: () => current, isDualMode: mode === 'dual',
    ...production, waitForNextFrame: async () => {},
    captureCanvasForExport: (snapshot, layer, result) => capture(snapshot, layer, result, current),
    setExportLayerMode: mode => resets.push(mode),
  });
  return { run, resets, current, replace: value => { current = value; } };
}

test('快照深拷贝双场景、商品与原图 URI，不跟随后续原位修改', () => {
  const original = draft();
  const snapshot = buildExportSnapshot(original, 'dual');
  original.scenes.background.elements[0].transform.x = 100;
  original.scenes.foreground.elements[0].text = '已修改';
  original.assets[0].uri = 'file:///original-v2.png';
  original.product.caseLineImageUri = 'line-v2';
  assert.equal(snapshot.draft.scenes.background.elements[0].transform.x, 10);
  assert.equal(snapshot.draft.scenes.foreground.elements[0].text, '初始文字');
  assert.equal(snapshot.assetUris.asset, 'file:///original-v1.png');
  assert.equal(snapshot.draft.product.caseLineImageUri, 'line-v1');
  assert.equal(isExportSnapshotCurrent(snapshot, original), false);
});

test('保存时间/派生成图/活动场景变化不废弃截图，图层/商品/素材变化会废弃', () => {
  const current = draft();
  const snapshot = buildExportSnapshot(current, 'dual');
  Object.assign(current, { updatedAt: 'after', exports: { renderedPreviewUri: 'new-preview', printImg1Uri: 'new-print' }, activeScene: 'foreground' });
  assert.equal(isExportSnapshotCurrent(snapshot, current), true);
  for (const change of [
    value => { value.draftId = 'draft-2'; },
    value => { value.product.caseLineImageUri = 'line-v2'; },
    value => { value.scenes.foreground.elements[0].text = '新文字'; },
    value => { value.scenes.background.backgroundOpacity = 0.5; },
    value => { value.assets[0].uri = 'original-v2'; },
  ]) {
    const edited = structuredClone(current);
    change(edited);
    assert.equal(isExportSnapshotCurrent(snapshot, edited), false);
  }
  assert.equal(isExportSnapshotCurrent(snapshot, null), false);
});

for (const mode of ['single', 'dual']) {
  test(mode + ' 输出顺序、映射和格式保持原契约，所有截图共享一个快照', async () => {
    const calls = [];
    const h = setup(async (snapshot, layer, result) => {
      calls.push({ snapshot, layer, result });
      return layer + '-uri';
    }, mode);
    const images = await h.run({ textureResult: 'data-uri' });
    const layers = mode === 'dual' ? ['composite', 'background', 'foreground'] : ['composite', 'foreground'];
    assert.deepEqual(Array.from(buildPrintExportPlan(mode)), layers);
    assert.deepEqual(calls.map(call => call.layer), layers);
    assert.ok(calls.every(call => call.snapshot === calls[0].snapshot));
    assert.deepEqual(calls.map(call => call.result), layers.map(layer => layer === 'composite' ? 'tmpfile' : 'data-uri'));
    assert.equal(images.renderedPreviewUri, 'composite-uri');
    assert.equal(images.printImg1Uri, mode === 'dual' ? 'background-uri' : 'foreground-uri');
    assert.equal(images.printImg2Uri, mode === 'dual' ? 'foreground-uri' : undefined);
    assert.deepEqual(h.resets, ['composite']);
  });
}

test('截图中编辑只影响下一次任务；旧整组报错，新任务读取最新位置和 URI', async () => {
  let edit = true;
  const calls = [];
  const h = setup(async (snapshot, layer, result, current) => {
    calls.push({ snapshot, layer });
    if (edit && layer === 'composite') {
      current.scenes.background.elements[0].transform.x = 90;
      current.assets[0].uri = 'file:///original-v2.png';
    }
    return layer + '-uri';
  });
  await assert.rejects(h.run(), /DIY export snapshot is outdated/);
  assert.ok(calls.every(call => call.snapshot.assetUris.asset === 'file:///original-v1.png'));
  assert.ok(calls.every(call => call.snapshot.draft.scenes.background.elements[0].transform.x === 10));
  edit = false;
  await h.run();
  assert.equal(calls[3].snapshot.assetUris.asset, 'file:///original-v2.png');
  assert.equal(calls[3].snapshot.draft.scenes.background.elements[0].transform.x, 90);
  assert.deepEqual(h.resets, ['composite', 'composite']);
});

test('截图中草稿被清空或切换时拒绝成图', async () => {
  for (const replacement of [null, { ...draft(), draftId: 'draft-2' }]) {
    const h = setup(async () => { h.replace(replacement); return 'uri'; });
    await assert.rejects(h.run(), /DIY export snapshot is outdated/);
    assert.deepEqual(h.resets, ['composite']);
  }
});

test('截图失败或空输出停止后续层，finally 恢复模式', async () => {
  for (const fail of [async () => { throw new Error('native failure'); }, async () => '']) {
    const calls = [];
    const h = setup(async (_, layer) => { calls.push(layer); return fail(); });
    await assert.rejects(h.run(), /native failure|dual-layer export is incomplete/);
    assert.deepEqual(calls, ['composite']);
    assert.deepEqual(h.resets, ['composite']);
  }
});

test('两处正式隐藏画布接收快照素材与模式，生产画布绘制固定输入', () => {
  const page = ts.createSourceFile('index.tsx', readFileSync(new URL('../../../components/screens/craft/diy/workspace/index.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const uses = [];
  function visit(node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(page) === 'WorkspaceExportCanvas') uses.push(node);
    ts.forEachChild(node, visit);
  }
  visit(page);
  assert.equal(uses.length, 2);
  for (const use of uses) {
    for (const name of ['exportAssetUriMap', 'exportCraftMode']) {
      const attr = use.attributes.properties.find(attr => attr.name?.getText(page) === name);
      assert.equal(attr?.initializer.expression.getText(page), name);
    }
    assert.equal(use.attributes.properties.some(attr => attr.name?.getText(page) === 'assetUriMap'), false);
  }
  const component = {};
  const canvas = () => {};
  const componentSource = readFileSync(new URL('../../../components/screens/craft/diy/workspace/components/workspace-export-canvas.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(componentSource, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  vm.runInNewContext(code, { exports: component, require: path => {
    if (path === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (path === 'react-native') return { View: 'View' };
    if (path === '@/components/diy-canvas/canvas') return { DiyEditorCanvas: canvas };
    if (path === '@/features/diy/document/constants') return { DIY_CANVAS_WIDTH: 300, DIY_CANVAS_HEIGHT: 600 };
    if (path === '@/features/factory-composite/constants') return { FACTORY_BLEED_EXPORT_PX: 0 };
    if (path === '../export/use-diy-export') return { FACTORY_EXPORT_BLEED_ENABLED: false };
    if (path === '../index.logic') return { DIY_CANVAS_FRAME_TOP: 0 };
    throw new Error('Unexpected import: ' + path);
  } });
  for (const mode of ['single', 'dual']) {
    const snapshot = buildExportSnapshot(draft(mode), mode);
    const props = {
      exportCanvasMounted: true, exportDraftSnapshot: snapshot.draft, exportAssetUriMap: snapshot.assetUris,
      exportCraftMode: snapshot.craftMode, exportCanvasSize: null, scaleSize: x => x,
      canvasDisplayScale: 1, canvasRenderHeight: 600, insets: { top: 0 }, scaleEditorSize: x => x,
      exportLayerMode: 'composite', exportCanvasReadyRef: { current: false },
    };
    const tree = component.WorkspaceExportCanvas(props);
    const drawing = tree.props.children.props.children;
    assert.equal(drawing.type, canvas);
    assert.equal(drawing.props.assetUriMap, snapshot.assetUris);
    assert.equal(drawing.props.backgroundScene, snapshot.draft.scenes.background);
    assert.equal(drawing.props.foregroundScene, snapshot.draft.scenes.foreground);
    assert.equal(drawing.props.showBackgroundLayer, mode === 'dual');
    assert.equal(drawing.props.showForegroundLayer, true);
    assert.equal(component.WorkspaceExportCanvas({ ...props, exportCanvasMounted: false }), null);
  }
});
