import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const jsx = (type, props) => ({ type, props });
let hidden = false;
const deps = {
  react: { useId: () => 'test' },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': { View: 'View', Image: 'Image', Text: 'Text', ActivityIndicator: 'Spinner' },
  './use-overview-transition': { useOverviewTransition: () => ({ hidden, showRecovery: true }) },
  '@/assets/images/default-phone.png': 1,
};
const module = { exports: {} };
const code = ts.transpileModule(readFileSync(new URL('./overview-design-placeholder.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
runInNewContext(code, { module, exports: module.exports, require(name) {
  assert.ok(name in deps, name); return deps[name];
} });
const render = module.exports.OverviewDesignPlaceholder;
function nodes(tree, type) {
  if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, type));
  if (!tree || typeof tree !== 'object') return [];
  return [...(tree.type === type ? [tree] : []), ...nodes(tree.props?.children, type)];
}
test('恢复底图与最终画布保持同一资源、完整尺寸和原点', () => {
  for (const width of [224, 231, 320]) {
    const height = width * 460 / 220;
    const draft = { product: { craftMode: 'dual', caseBackImageUri: 'back', caseBaseImageUri: 'base', caseMaskImageUri: 'camera' }, activeScene: 'foreground' };
    const tree = render({ draft, width, height, ready: false });
    const images = nodes(tree, 'Image');
    assert.equal(images.length, 2);
    assert.equal(images[0].props.source.uri, 'back');
    assert.equal(images[1].props.source.uri, 'camera');
    for (const image of images) {
      assert.deepEqual(JSON.parse(JSON.stringify(image.props.style)), { position: 'absolute', left: 0, top: 0, width, height });
      assert.equal(image.props.resizeMode, 'stretch');
      assert.equal(image.props.fadeDuration, 0);
    }
    assert.deepEqual(nodes(tree, 'View')[0].props.style.width, width);
  }
  hidden = true;
  assert.equal(render({ draft: { product: {} }, width: 231, height: 483, ready: true }), null);
  hidden = false;
});

test('即使有有效导出纹理也只显示恢复底图，设计元素只在最终画布中出现一次', () => {
  const draft = { product: { craftMode: 'dual', caseBackImageUri: 'back' },
    exports: { previewBackgroundTextureUri: 'bg', previewForegroundTextureUri: 'fg' } };
  for (const ready of [false, true]) {
    const tree = render({ draft, width: 231, height: 483, ready });
    assert.equal(nodes(tree, 'Image').length, 1);
    assert.equal(nodes(tree, 'Image')[0].props.source.uri, 'back');
    assert.equal(nodes(tree, 'Svg').length, 0);
    assert.equal(nodes(tree, 'Spinner').length, 1);
  }
});
