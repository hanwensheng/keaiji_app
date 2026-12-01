import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** 用轻量 Hook 驱动器执行真实操作闭包；不模拟原生绘制或 React 生命周期验收。 */
function loadHook(path, dependencies = {}) {
  const states = [];
  let cursor = 0;
  const effects = [];
  const react = {
    useCallback: (callback) => callback,
    useMemo: (callback) => callback(),
    useRef: (value) => {
      const index = cursor++;
      if (!(index in states)) states[index] = { current: value };
      return states[index];
    },
    useEffect: (callback) => effects.push(callback),
    useState: (initial) => {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
  };
  const module = { exports: {} };
  const frames = [];
  const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, {
    module, exports: module.exports,
    requestAnimationFrame: (callback) => frames.push(callback),
    require: (name) => {
      if (name === 'react') return react;
      if (name in dependencies) return dependencies[name];
      if (name.endsWith('diy-editor-ruler')) return { DIY_EDITOR_MIN_SCALE: 0.1, DIY_EDITOR_MAX_SCALE: 10 };
      if (name.endsWith('toast-service')) return { showGlobalToast: () => {} };
      throw new Error('未提供测试依赖：' + name);
    },
  });
  return {
    render: (name, options) => { cursor = 0; effects.length = 0; return module.exports[name](options); },
    runEffects: () => effects.splice(0).forEach((effect) => effect()),
    frames,
  };
}

test('S4 刻度尺保持中心比例、旋转只改角度、无选中不写回', () => {
  const runner = loadHook('./transform/use-transform-editor.ts');
  const patches = [];
  const events = [];
  const options = {
    selectedElement: { id: 'image', transform: { x: 10, y: 20, width: 100, height: 50, rotation: 30 } },
    workspaceMode: 'fine-editor', rulerMode: 'scale',
    updateSelectedTransform: (patch) => patches.push(JSON.parse(JSON.stringify(patch))),
    beginElementGesture: () => {}, finishElementGesture: () => {}, flipSelectedElement: () => {},
    toggleFillImage: () => 'cover',
    setEditingTextElementId: (value) => events.push(['text', value]),
    setRulerMode: (value) => events.push(['ruler', value]),
    setActiveFineEditorTool: (value) => events.push(['tool', value]),
  };
  runner.render('useTransformEditor', options);
  runner.runEffects();
  let editor = runner.render('useTransformEditor', options);
  editor.handleRulerChange(2);
  assert.deepEqual(patches.pop(), { width: 200, height: 100, x: -40, y: -5 });
  editor.handleSelectFineEditorRulerMode('rotate');
  assert.deepEqual(events, [['text', undefined], ['ruler', 'rotate'], ['tool', 'rotate']]);
  editor = runner.render('useTransformEditor', { ...options, rulerMode: 'rotate' });
  editor.handleRulerChange(90);
  assert.deepEqual(patches.pop(), { rotation: 90 });
  runner.render('useTransformEditor', { ...options, selectedElement: undefined }).handleRulerChange(3);
  assert.equal(patches.length, 0);
  editor = runner.render('useTransformEditor', { ...options, activeTransformOverride: { elementId: 'image', transform: { width: 200, height: 100, x: -40, y: -5, rotation: 45 } } });
  assert.equal(editor.rulerValue, 2);
});

test('S4 图层门禁、先选再排序、末层删除下一帧回总览', () => {
  const runner = loadHook('./layers/use-layer-editor.ts');
  const events = [];
  const options = {
    draft: { activeScene: 'background' }, isDualMode: true, workspaceMode: 'fine-editor',
    getCurrentDraft: () => ({ scenes: { background: { elements: [{}] }, foreground: { elements: [] } } }),
    selectElement: (id) => events.push(['select', id]), closeTool: () => events.push(['close']),
    deleteElementById: (id) => events.push(['delete', id]),
    moveSelectedLayer: (direction) => events.push(['move', direction]),
    setWorkspaceMode: (mode) => events.push(['mode', mode]),
    selectedElementRef: { current: { id: 'last' } },
    duplicateSelectedElement: () => {}, moveSelectedLayerToEdge: () => {},
    finishElementGesture: () => events.push(['finish']),
  };
  const editor = runner.render('useLayerEditor', options);
  editor.handlePressElement({ id: 'wrong', scene: 'foreground' });
  assert.equal(events.length, 0);
  editor.handleMoveLayerUp('last');
  assert.deepEqual(events.splice(0), [['finish'], ['select', 'last'], ['move', 'up']]);
  editor.handleDeleteSelected();
  assert.deepEqual(events.splice(0), [['delete', 'last'], ['close'], ['select', undefined]]);
  assert.equal(runner.frames.length, 1);
  runner.frames.shift()();
  assert.deepEqual(events, [['mode', 'overview']]);
});

test('抠图入口先预览，有次数时才请求，成功后扣次并确认写回', async () => {
  let count = 0;
  const runner = loadHook('./cutout/use-selected-image-cutout.ts', {
    '@/features/diy/cutout-session': { getCutoutCount: () => count, consumeCutoutCount: () => { count--; }, syncCutoutCount: async () => count },
  });
  const events = [];
  const result = { status: 'success', sourceUri: 'original', preparedCutout: { elementId: 'image' } };
  const options = {
    selectedElement: { id: 'image', type: 'image', assetId: 'asset' }, assetUriMap: { asset: 'original' },
    fineEditorConfirming: false, isCuttingOut: false,
    cutoutSelectedImage: async () => { events.push('request'); return result; },
    confirmSelectedImageCutout: async () => { events.push('write'); return { status: 'success' }; },
    setErrorMessage: (message) => events.push(message),
  };
  await runner.render('useSelectedImageCutout', { ...options, selectedElement: { type: 'text' } }).start();
  assert.equal(events.length, 0);
  await runner.render('useSelectedImageCutout', options).start();
  assert.deepEqual(events, []);
  let editor = runner.render('useSelectedImageCutout', options);
  assert.equal(editor.state.status, 'ready');
  assert.equal(editor.state.sourceUri, 'original');
  await editor.run('original');
  assert.equal(events.length, 0);
  count = 2;
  await editor.run('original');
  assert.deepEqual(events, ['request']);
  assert.equal(count, 1);
  editor = runner.render('useSelectedImageCutout', options);
  await editor.confirm();
  assert.deepEqual(events, ['request', 'write']);
  editor.dismiss();
  assert.equal(runner.render('useSelectedImageCutout', options).state, null);
  await runner.render('useSelectedImageCutout', { ...options, isCuttingOut: true }).start();
  assert.equal(events.length, 2);
});

test('S5 描边预览不写草稿，换选中对象不得确认旧预览', () => {
  const runner = loadHook('./outline/use-image-outline-editor.ts', {
    '@/features/diy/document/constants': { DIY_DEFAULT_IMAGE_OUTLINE_COLOR: '#000000', DIY_DEFAULT_IMAGE_OUTLINE_WIDTH: 2, DIY_IMAGE_OUTLINE_COLOR_PRESETS: ['#000000'], DIY_IMAGE_OUTLINE_WIDTH_PRESETS: [0, 2, 4] },
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: (value) => value }) },
  });
  const patches = [];
  const options = { selectedImageElement: { id: 'first' }, disabled: false, updateSelectedImageOutline: (patch) => patches.push(patch) };
  runner.render('useImageOutlineEditor', options).open();
  let editor = runner.render('useImageOutlineEditor', options);
  editor.selectWidth(4);
  editor = runner.render('useImageOutlineEditor', options);
  assert.equal(editor.outlinePreview.outlineWidth, 4);
  assert.equal(patches.length, 0);
  editor = runner.render('useImageOutlineEditor', { ...options, selectedImageElement: { id: 'second' } });
  assert.equal(editor.outlinePreview, undefined);
  editor.confirm();
  assert.equal(patches.length, 0);
  runner.render('useImageOutlineEditor', options).open();
  runner.render('useImageOutlineEditor', options).confirm();
  assert.equal(patches.length, 1);
});

test('S5 文字颜色取消不写回、确认只写当前对象，字体失败可重试', async () => {
  let failFonts = true;
  const runner = loadHook('./text/use-text-editor.ts', {
    '@/features/diy/document/constants': { DIY_TEXT_COLOR_PRESETS: ['#000000'] },
    '../index.api': { listRemoteDiyFonts: async () => { if (failFonts) throw new Error('字体目录失败'); return []; } },
  });
  const patches = [];
  const options = { selectedTextElement: { id: 'text', color: '#000000' }, disabled: false, updateSelectedTextStyle: (patch) => patches.push(patch) };
  runner.render('useTextEditor', options).openColor();
  let editor = runner.render('useTextEditor', options);
  editor.selectColor('#FFFFFF');
  editor = runner.render('useTextEditor', options);
  assert.equal(editor.textColorPreview.color, '#FFFFFF');
  editor.closeColor();
  assert.equal(patches.length, 0);
  runner.render('useTextEditor', options).openColor();
  runner.render('useTextEditor', options).confirmColor();
  assert.equal(patches.length, 1);
  runner.render('useTextEditor', options).openColor();
  runner.render('useTextEditor', { ...options, selectedTextElement: { id: 'other', color: '#FFFFFF' } }).confirmColor();
  assert.equal(patches.length, 1);
  await runner.render('useTextEditor', options).retryFonts();
  assert.equal(runner.render('useTextEditor', options).fontListStatus, 'error');
  failFonts = false;
  await runner.render('useTextEditor', options).retryFonts();
  assert.equal(runner.render('useTextEditor', options).fontListStatus, 'ready');
});

test('文字复用描边面板的六档粗细，取消不写回，确认与重开恢复小数及自定义色', () => {
  const source = ts.transpileModule(read('../../../../../features/diy/document/constants.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const constants = { exports: {} };
  runInNewContext(source, { module: constants, exports: constants.exports });
  const runner = loadHook('./outline/use-image-outline-editor.ts', {
    '@/features/diy/document/constants': constants.exports,
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: value => value }) },
  });
  const patches = [];
  let options = { selectedImageElement: { id: 'text', type: 'text' }, disabled: false,
    updateSelectedImageOutline: patch => patches.push(patch) };
  runner.render('useImageOutlineEditor', options).open();
  let editor = runner.render('useImageOutlineEditor', options);
  assert.deepEqual(Array.from(editor.widthPresets), [0, 0.4, 0.8, 1.2, 1.6, 2]);
  assert.equal(editor.draft.width, 0.8);
  for (const width of editor.widthPresets) {
    editor.selectWidth(width);
    editor = runner.render('useImageOutlineEditor', options);
    assert.equal(editor.outlinePreview.outlineWidth, width);
    editor.outlineWidthSliderRef.current = { measureInWindow: callback => callback(10, 0, 118) };
    editor.onWidthSliderLayout();
    editor.handleWidthSliderMove({ nativeEvent: { pageX: 19 + width * 50 } });
    editor = runner.render('useImageOutlineEditor', options);
    assert.equal(editor.outlinePreview.outlineWidth, width, '滑动也按 0.4 对齐');
  }
  editor.selectWidth(4);
  assert.equal(runner.render('useImageOutlineEditor', options).draft.width, 2, '文字不能选图片粗细');
  editor.close();
  assert.equal(patches.length, 0);
  options = { ...options, selectedImageElement: { ...options.selectedImageElement, outlineWidth: 1.2,
    outlineColor: '#123456', outlineCustomColor: '#123456', outlineColorSource: 'custom' } };
  runner.render('useImageOutlineEditor', options).open();
  editor = runner.render('useImageOutlineEditor', options);
  assert.equal(editor.draft.width, 1.2);
  assert.equal(editor.selectedColorItemKey, 'custom');
  editor.confirm();
  assert.equal(patches.length, 1);
  assert.equal(patches[0].outlineWidth, 1.2);
  assert.equal(patches[0].outlineColor, '#123456');
});

// 使用实际预置色和默认色，避免测试数据掩盖“近黑色被当成常用色”的问题。
const actualConstants = {};
runInNewContext(ts.transpileModule(read('../../../../../features/diy/document/constants.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: actualConstants });

for (const root of ['.', '../../diy-editor-workspace']) {
  test(root + ' 新文字选中末尾黑色；黑色拖动色相并保留右端，确认预置色不重复', () => {
    const runner = loadHook(root + '/text/use-text-editor.ts', {
      '@/features/diy/document/constants': actualConstants,
      '../index.api': {},
      '@/features/diy/font/repository': {},
    });
    const options = { selectedTextElement: { id: 'text', color: actualConstants.DIY_DEFAULT_TEXT_COLOR },
      disabled: false, updateSelectedTextStyle() {} };
    const render = () => runner.render('useTextEditor', options);
    render().openColor();
    let editor = render();
    assert.equal(editor.selectedColorItemKey, 'preset-' + (actualConstants.DIY_TEXT_COLOR_PRESETS.length - 1));
    assert.equal(editor.colorItems.filter(item => item.color === '#000000').length, 1);
    editor.openColorPicker();
    editor = render();
    editor.hueSliderRef.current = { measureInWindow: callback => callback(20, 0, 200) };
    editor.onHueSliderLayout({ nativeEvent: { layout: { width: 200, height: 28 } } });
    editor.onColorPickerLayout({ nativeEvent: { layout: { width: 200, height: 100 } } });
    editor = render();
    // locationX 模拟原生子节点相对坐标；整个拖拽始终使用滑条的屏幕坐标。
    editor.handleHueSliderPress({ nativeEvent: { pageX: 120, locationX: 0 } });
    editor = render();
    assert.equal(editor.colorPickerDraft.hue, 180, '黑色不能抹掉刚选中的色相');
    assert.equal(editor.colorPickerDraft.value, 0);
    editor.handleHueSliderPress({ nativeEvent: { pageX: 240, locationX: 0 } });
    editor = render();
    assert.equal(editor.colorPickerDraft.hue, 360, '越过右端固定在右端');
    editor.handleColorPickerPress({ nativeEvent: { locationX: 200, locationY: 0 } });
    editor = render();
    assert.equal(editor.colorPickerDraft.hue, 360, '调整饱和度/明度不使色相回到左端');
    editor.handleColorPickerPress({ nativeEvent: { locationX: 200, locationY: 100 } });
    render().confirmColorPicker();
    editor = render();
    assert.equal(editor.selectedColorItemKey, 'preset-' + (actualConstants.DIY_TEXT_COLOR_PRESETS.length - 1));
    assert.equal(editor.colorItems.filter(item => item.color === '#000000').length, 1);
    assert.equal(editor.colorDraft.customColor, undefined);
  });

  test(root + ' 描边拖到最右端保持 360，反向拖动及越界钳制正常', () => {
    const runner = loadHook(root + '/outline/use-image-outline-editor.ts', {
      '@/features/diy/document/constants': actualConstants,
      '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: value => value }) },
    });
    const options = { selectedImageElement: { id: 'image', type: 'image', outlineColor: '#123456' },
      disabled: false, updateSelectedImageOutline() {} };
    const render = () => runner.render('useImageOutlineEditor', options);
    render().open(); render().openColorPicker();
    let editor = render();
    editor.hueSliderRef.current = { measureInWindow: callback => callback(20, 0, 200) };
    editor.onHueSliderLayout({ nativeEvent: { layout: { width: 200, height: 28 } } });
    editor = render();
    for (const [pageX, hue] of [[220, 360], [240, 360], [120, 180], [0, 0]]) {
      editor.handleHueSliderPress({ nativeEvent: { pageX, locationX: 0 } });
      editor = render();
      assert.equal(editor.colorPickerDraft.hue, hue);
    }
  });
}

test('图片保存后重新进入精调仍显示原基准倍数，0.1 倍围绕当前中心缩放', () => {
  const runner = loadHook('./transform/use-transform-editor.ts');
  const patches = [];
  const options = {
    selectedElement: { id: 'saved-image', type: 'image', scaleBaseWidth: 100,
      transform: { x: -390, y: -520, width: 1000, height: 1500, rotation: 0 } },
    workspaceMode: 'fine-editor', rulerMode: 'scale',
    updateSelectedTransform: patch => patches.push(JSON.parse(JSON.stringify(patch))),
  };
  runner.render('useTransformEditor', options); runner.runEffects();
  const editor = runner.render('useTransformEditor', options);
  assert.equal(editor.rulerValue, 10);
  editor.handleRulerChange(0.1);
  assert.deepEqual(patches.pop(), { width: 10, height: 15, x: 105, y: 222.5 });
});
