import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDiyModule } from '../../components/screens/craft/diy/workspace/test-utils/diy-modules.mjs';
const { getDiyOrderPreviewUri } = loadDiyModule('@/features/order/draft-preview');
const { createPrintExportVersion } = loadDiyModule('@/features/diy/export/snapshot');
function fixture(mode = 'dual') {
  const draft = { draftId: 'test', product: { craftMode: mode, caseBaseImageUri: 'bare-phone' }, assets: [],
    scenes: { background: { elements: [] }, foreground: { elements: [] } },
    exports: { renderedPreviewUri: 'design-and-phone', printImg1Uri: 'bg', printImg2Uri: 'fg', coverUri: 'raw-image' } };
  draft.exports.printExportVersion = createPrintExportVersion(draft);
  return draft;
}
test('确认页仅接受当前完整制作组的设计+模型合成图', () => {
  const draft = fixture();
  assert.equal(getDiyOrderPreviewUri(draft, () => true), 'design-and-phone');
  for (const missing of ['design-and-phone', 'bg', 'fg']) {
    assert.equal(getDiyOrderPreviewUri(draft, uri => uri !== missing), undefined);
  }
  draft.scenes.foreground.elements.push({ id: 'copy', type: 'text', text: 'new' });
  assert.equal(getDiyOrderPreviewUri(draft, () => true), undefined);
});
test('旧绘制版本不使用历史裸机/原素材兜底；重新生成后可用，单层不要求第二张设计图', () => {
  const draft = fixture('single');
  delete draft.exports.printImg2Uri;
  const current = draft.exports.printExportVersion;
  assert.ok(current.startsWith('print-v7-node-load:'));
  draft.exports.printExportVersion = current.replace('print-v7-node-load:', 'print-v6-ring:');
  assert.equal(getDiyOrderPreviewUri(draft, () => true), undefined);
  draft.exports.printExportVersion = current;
  assert.equal(getDiyOrderPreviewUri(draft, () => true), 'design-and-phone');
  delete draft.exports.renderedPreviewUri;
  assert.equal(getDiyOrderPreviewUri(draft, () => true), undefined);
});
