import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDiyModule } from '../../../components/screens/craft/diy/workspace/test-utils/diy-modules.mjs';
const { buildPreviewExportPlan } = loadDiyModule('@/features/diy/export/preview-plan');
const { buildDiyPreviewTextures, createPreviewSession, readPreviewSession, deletePreviewSession } = loadDiyModule('@/features/diy/preview/session');
const { CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY } = loadDiyModule('@/features/case-3d/config');
const { DIY_CANVAS_WIDTH, DIY_CANVAS_HEIGHT } = loadDiyModule('@/features/diy/document/constants');

test('首页优先使用展示纹理，兼容旧印刷图；单层与缺前景的双层映射保持正确', () => {
  const input = { craftMode: 'dual', previewBackgroundTextureUri: 'preview-bg',
    previewForegroundTextureUri: 'preview-fg', printImg1Uri: 'print-bg', printImg2Uri: 'print-fg' };
  const dual = buildDiyPreviewTextures({ ...input, hasForegroundContent: true });
  assert.equal(dual.backgroundTextureUri, 'preview-bg');
  assert.equal(dual.foregroundTextureUri, 'preview-fg');
  const single = buildDiyPreviewTextures({ ...input, craftMode: 'single' });
  assert.equal(single.foregroundTextureUri, 'preview-fg');
  assert.equal(single.backgroundTextureUri, undefined);
  const backgroundOnly = buildDiyPreviewTextures({ ...input, hasForegroundContent: false });
  assert.equal(backgroundOnly.foregroundTextureUri, 'preview-bg');
  assert.equal(backgroundOnly.foregroundTextureUnderRing, true);
});

test('预览层计划：单层、编辑器背景/前景及完整成品；所有画质限制最大边并保留比例', () => {
  for (const [mode, scene, layers] of [
    ['single', undefined, ['composite', 'foreground']],
    ['single', 'background', ['composite', 'foreground']],
    ['dual', 'background', ['composite', 'background']],
    ['dual', 'foreground', ['composite', 'background', 'foreground']],
    ['dual', undefined, ['composite', 'background', 'foreground']],
  ]) {
    for (const [quality, maxSide] of Object.entries(CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY)) {
      const plan = buildPreviewExportPlan(mode, scene, quality);
      assert.deepEqual(Array.from(plan.layers), layers);
      assert.ok(Math.max(plan.pixelSize.width, plan.pixelSize.height) <= maxSide);
      assert.ok(Math.abs(plan.pixelSize.width / plan.pixelSize.height - DIY_CANVAS_WIDTH / DIY_CANVAS_HEIGHT) < 0.002);
    }
  }
});

test('编辑器背景只传背景纹理，前景保留完整双层；首页不传 scene 时旧映射不变', () => {
  const input = { craftMode: 'dual', printImg1Uri: 'bg', printImg2Uri: 'fg', hasForegroundContent: true };
  const background = buildDiyPreviewTextures({ ...input, activeScene: 'background' });
  assert.equal(background.backgroundTextureUri, 'bg');
  assert.equal(background.foregroundTextureUri, undefined);
  for (const scene of ['foreground', undefined]) {
    const full = buildDiyPreviewTextures({ ...input, activeScene: scene });
    assert.equal(full.backgroundTextureUri, 'bg');
    assert.equal(full.foregroundTextureUri, 'fg');
  }
  const missing = buildDiyPreviewTextures({ ...input, hasForegroundContent: false });
  assert.equal(missing.foregroundTextureUri, 'bg');
  assert.equal(missing.foregroundTextureUnderRing, true);
  const single = buildDiyPreviewTextures({ ...input, craftMode: 'single' });
  assert.equal(single.foregroundTextureUri, 'bg');
  assert.equal(single.backgroundTextureUri, undefined);
});

test('临时纹理只由 session 持有且释放一次，首页会话删除不处理持久文件', () => {
  let released = 0;
  const payload = { imageUri: 'tmp-image', backgroundTextureUri: 'tmp-bg' };
  const id = createPreviewSession(payload, () => released++);
  assert.equal(readPreviewSession(id), payload);
  deletePreviewSession(id);
  deletePreviewSession(id);
  assert.equal(released, 1);
  assert.equal(readPreviewSession(id), null);
  const craft = createPreviewSession({ imageUri: 'persisted-file' });
  deletePreviewSession(craft);
  assert.equal(released, 1);
});
