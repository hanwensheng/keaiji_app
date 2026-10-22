import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDiyModule } from '../../../components/screens/craft/diy/workspace/test-utils/diy-modules.mjs';
const { hasDiyPreviewContent, shouldShowDiyRingLayer } = loadDiyModule('@/features/diy/document/queries');

test('双层任一可见场景即可预览，单层仅使用前景，完全空白禁止预览', () => {
  for (const hasBackgroundContent of [false, true]) {
    for (const hasForegroundContent of [false, true]) {
      const content = { hasBackgroundContent, hasForegroundContent };
      assert.equal(hasDiyPreviewContent('dual', content), hasBackgroundContent || hasForegroundContent);
      assert.equal(hasDiyPreviewContent('single', content), hasForegroundContent);
    }
  }
});

test('磁环由款式与资源决定，删除背景或清空设计不改变磁环，普通款和缺资源不显示', () => {
  for (const craftMode of ['single', 'dual']) {
    const draft = { product: { craftMode, materialVariantKey: 'MAG-SAFE', caseRingImageUri: 'ring' },
      scenes: { background: { elements: [] }, foreground: { elements: [] } } };
    assert.equal(shouldShowDiyRingLayer(draft), true);
    draft.product.materialVariantKey = 'normal';
    assert.equal(shouldShowDiyRingLayer(draft), false);
    draft.product.materialVariantKey = 'mag-safe';
    delete draft.product.caseRingImageUri;
    assert.equal(shouldShowDiyRingLayer(draft), false);
  }
  assert.equal(shouldShowDiyRingLayer(null), false);
});
