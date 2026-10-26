import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function harness() {
  let cursor = 0;
  const states = [];
  const jsx = (type, props, key) => ({ type, props, key });
  const dependencies = {
    react: {
      useState(initial) { const i = cursor++; states[i] ??= { value: initial }; return [states[i].value, value => { states[i].value = value; }]; },
      useMemo: fn => fn(), useEffect: () => {},
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Image: 'Image', View: 'View' },
    '@/components/diy-canvas/canvas': { DiyEditorCanvas: 'Canvas' },
    '@/features/diy/document/queries': { shouldShowDiyRingLayer: () => false },
    '@/features/diy/font/repository': { restoreCachedDiyFont: async () => {} },
  };
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL('./draft-thumbnail.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: name => dependencies[name] });
  return draft => { cursor = 0; return exports.DraftThumbnail({ draft, width: 46, height: 94 }).props.children; };
}
const draft = () => ({ draftId: 'text-only', exports: {}, product: { craftMode: 'dual' }, assets: [],
  scenes: { background: { elements: [{ type: 'text', text: '设计文字', visible: true }] }, foreground: { elements: [] } } });

test('纯文字已持久化但没有合成图时，首页直接绘制原始场景；重挂载仍可显示', () => {
  const d = draft();
  for (let i = 0; i < 2; i++) {
    const node = harness()(d);
    assert.equal(node.type, 'Canvas');
    assert.equal(node.props.backgroundScene, d.scenes.background);
    assert.equal(node.props.showBackgroundLayer, true);
    assert.equal(node.props.showForegroundLayer, true);
    assert.equal(node.props.backgroundLayerOpacity, 1);
  }
});

test('合成图读取失败回退完整画布，新版本合成图仍可使用', () => {
  const render = harness(), d = draft();
  d.exports.renderedPreviewUri = 'file://missing.png';
  const image = render(d);
  assert.equal(image.type, 'Image');
  image.props.onError();
  assert.equal(render(d).type, 'Canvas');
  d.exports.renderedPreviewUri = 'file://new.png';
  assert.equal(render(d).type, 'Image');
});

test('无合成图的单层图片按设计图层展示，不用原图替代变换后的设计', () => {
  const d = draft(); d.product.craftMode = 'single';
  d.assets = [{ id: 'photo', uri: 'original', previewUri: 'preview' }];
  d.scenes.foreground.elements = [{ type: 'image', assetId: 'photo', transform: { rotation: 45 } }];
  const node = harness()(d);
  assert.equal(node.props.showBackgroundLayer, false);
  assert.equal(node.props.assetUriMap.photo, 'preview');
  assert.equal(node.props.foregroundScene, d.scenes.foreground);
});

test('回退缩略图使用成品壳体底图和遮罩，不被编辑线稿替代', () => {
  const d = draft();
  Object.assign(d.product, { caseBaseImageUri: 'base', caseBackImageUri: 'back',
    caseMaskImageUri: 'camera-mask', caseLineImageUri: 'editing-line', caseRingImageUri: 'ring' });
  const node = harness()(d);
  assert.equal(node.props.showCaseOverlay, true);
  assert.equal(node.props.caseBaseImageUri, 'base');
  assert.equal(node.props.caseBackImageUri, 'back');
  assert.equal(node.props.caseMaskImageUri, 'camera-mask');
  assert.equal(node.props.caseRingImageUri, 'ring');
  assert.equal(node.props.caseLineImageUri, undefined);
});
