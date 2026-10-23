import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function setup() {
  const api = {}, calls = [], timers = new Map(); let owners = 0, serial = 0;
  const mocks = {
    './canvas-variant-cache': { retainDiyCanvasVariants: () => { owners++; return () => { owners--; }; } },
    './canvas-preview-cache': { resolveDiyCanvasPreviewUri: async uri => { calls.push(['preview', uri]); return uri + '-preview'; } },
    './flipped-image-cache': { resolveDiyFlippedImageUri: async (uri, x, y) => { calls.push(['flip', uri, x, y]); return x || y ? uri + '-flip' : uri; } },
    './cutout-outline': { resolveDiyCutoutOutline: async uri => { calls.push(['outline', uri]); } },
    './line-art-inner-clip': { toLineArtPreviewUri: uri => uri + '-small',
      resolveDiyLineArtInnerClip: async (uri, key) => { calls.push(['clip', uri, key]); } },
    '@/features/app-cache/model-cache': { resolveCachedDeviceAssetUri: async uri => uri },
  };
  const code = ts.transpileModule(readFileSync(new URL('./draft-preview-warmup.ts', import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(code, { exports: api, require: name => { assert.ok(mocks[name], name); return mocks[name]; },
    setTimeout: (fn, ms) => { timers.set(++serial, { fn, ms }); return serial; }, clearTimeout: id => timers.delete(id) });
  const draft = { draftId: 'test', product: {}, assets: [{ id: 'asset', uri: 'original', previewUri: 'display' }],
    scenes: { background: { elements: [{ type: 'cutout', visible: true, assetId: 'asset', transform: { flipX: true }, outlineWidth: 3, outlineColor: '#fff' }] },
      foreground: { elements: [{ type: 'image', visible: false, assetId: 'hidden', transform: {} }] } } };
  return { api, draft, calls, timers, get owners() { return owners; } };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('预热真实显示素材与实际翻转描边，首页失焦到总览接管之间保留资源', async () => {
  const h = setup(); const dispose = h.api.warmDiyDraftPreview(h.draft);
  await settle();
  assert.deepEqual(h.calls, [['flip', 'display', true, false], ['preview', 'display-flip'], ['outline', 'display-flip-preview']]);
  h.api.handoffDiyDraftPreview('test'); dispose();
  assert.equal(h.owners, 1); assert.equal([...h.timers.values()][0].ms, 10000);
  h.api.claimDiyDraftPreview('test'); await settle();
  assert.equal(h.owners, 0); assert.equal(h.timers.size, 0);
});

test('取消导航的预热持有者在期限后释放，普通首页失焦立即释放', async () => {
  const h = setup(); const dispose = h.api.warmDiyDraftPreview(h.draft);
  h.api.handoffDiyDraftPreview('test'); dispose();
  [...h.timers.values()][0].fn(); await settle(); assert.equal(h.owners, 0);
  const next = h.api.warmDiyDraftPreview(h.draft); next(); await settle(); assert.equal(h.owners, 0);
});

test('首页已有机型时提前解析线稿，导航前取消不继续启动解析', async () => {
  const h = setup(); h.draft.product.caseLineImageUri = 'line';
  const dispose = h.api.warmDiyDraftPreview(h.draft);
  await settle();
  assert.ok(h.calls.some(call => JSON.stringify(call) === JSON.stringify(['clip', 'line-small', 'line-small'])));
  dispose();
  const cancelled = setup(); cancelled.draft.product.caseLineImageUri = 'line';
  cancelled.api.warmDiyDraftPreview(cancelled.draft)();
  await settle();
  assert.equal(cancelled.calls.some(call => call[0] === 'clip'), false);
});
