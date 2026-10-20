import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDiyModule } from '../../../components/screens/craft/diy/workspace/test-utils/diy-modules.mjs';
const { getOverviewPlaceholderTextures } = loadDiyModule('@/features/diy/export/overview-placeholder');
const { createPreviewExportVersion } = loadDiyModule('@/features/diy/export/snapshot');

test('总览仅使用匹配当前绘制输入的完整展示纹理，旧草稿、缺图、元素透明度走恢复占位', () => {
  const draft = { draftId: 'test', product: { craftMode: 'dual' }, assets: [], scenes: {
    background: { elements: [{ visible: true, opacity: 1 }] }, foreground: { elements: [] } },
    exports: { previewBackgroundTextureUri: 'bg', previewForegroundTextureUri: 'fg' } };
  const exists = uri => uri !== 'missing';
  assert.equal(getOverviewPlaceholderTextures(draft, exists), null);
  draft.exports.previewExportVersion = createPreviewExportVersion(draft);
  assert.equal(getOverviewPlaceholderTextures(draft, exists).foreground, 'fg');
  draft.activeScene = 'foreground';
  assert.ok(getOverviewPlaceholderTextures(draft, exists));
  draft.exports.previewForegroundTextureUri = 'missing';
  assert.equal(getOverviewPlaceholderTextures(draft, exists), null);
  draft.exports.previewForegroundTextureUri = 'fg';
  draft.scenes.background.elements[0].opacity = 0.5;
  draft.exports.previewExportVersion = createPreviewExportVersion(draft);
  assert.equal(getOverviewPlaceholderTextures(draft, exists), null);
});
