import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDiyModule } from '../../components/screens/craft/diy/workspace/test-utils/diy-modules.mjs';
import { deferred, settle } from '../../components/screens/craft/diy/workspace/test-utils/hook-harness.mjs';
const { resolveDiyOrderUploads } = loadDiyModule('@/features/order/print-image-upload');
const { createPrintExportVersion } = loadDiyModule('@/features/diy/export/snapshot');
const clone = value => JSON.parse(JSON.stringify(value));

function setup(mode = 'dual') {
  let current = { draftId: 'test-draft', product: { craftMode: mode }, scenes: {}, assets: [],
    exports: { renderedPreviewUri: 'file:///preview-v1.png', printImg1Uri: 'file:///print1-v1.png',
      printImg2Uri: mode === 'dual' ? 'file:///print2-v1.png' : undefined } };
  current.exports.printExportVersion = createPrintExportVersion(current);
  let scope = 'user-one', active = 0, maxActive = 0, queue = Promise.resolve();
  const calls = [];
  const deps = {
    getAccountScope: async () => scope,
    readDraft: async () => current && clone(current),
    updateDraft: (_, update) => {
      const task = queue.then(async () => {
        if (!current) return null;
        const next = await update(clone(current));
        if (next) current = next;
        return next;
      });
      queue = task.catch(() => {});
      return task;
    },
    upload: async input => {
      calls.push(input.uri); active++; maxActive = Math.max(maxActive, active);
      try { return await runtime.upload(input); } finally { active--; }
    },
  };
  const runtime = { upload: async input => { await settle(); return { showUrl: 'https://uploaded.test/' + input.fileName }; } };
  return { deps, runtime, calls, get current() { return current; }, set current(value) { current = value; },
    get maxActive() { return maxActive; }, setScope: value => { scope = value; },
    run: () => resolveDiyOrderUploads(clone(current), deps) };
}

test('双层最多两路上传；重复支付准备复用账号、用途和本地版本匹配的成功结果', async () => {
  const h = setup();
  const first = await h.run();
  assert.equal(h.calls.length, 3);
  assert.equal(h.maxActive, 2);
  assert.ok(first.printImg1 && first.printImg2 && first.previewUri);
  assert.equal(Object.keys(h.current.exports.uploadedImages).length, 3);
  await h.run();
  assert.equal(h.calls.length, 3);
});

test('一张上传失败仍持久化其他成功项；重试只上传失败图片', async () => {
  const h = setup();
  const original = h.runtime.upload;
  h.runtime.upload = async input => {
    if (input.uri.includes('print1')) throw new Error('network failed');
    return original(input);
  };
  await assert.rejects(h.run(), /network failed/);
  assert.deepEqual(Object.keys(h.current.exports.uploadedImages).sort(), ['preview', 'print2']);
  h.runtime.upload = original;
  await h.run();
  assert.equal(h.calls.length, 4);
  assert.equal(h.calls.at(-1), 'file:///print1-v1.png');
});

test('账号切换重传；单层只上传预览及一张设计图', async () => {
  const h = setup('single');
  await h.run();
  h.setScope('user-two');
  await h.run();
  assert.equal(h.calls.length, 4);
  assert.equal(Object.keys(h.current.exports.uploadedImages).length, 2);
  assert.equal(h.current.exports.uploadedImages.print1.accountScope, 'user-two');
});

for (const change of ['account', 'design', 'file', 'deleted']) test('上传期间 ' + change + ' 变化拒绝晚到回填和下单', async () => {
  const h = setup();
  const gate = deferred();
  h.runtime.upload = async () => { await gate.promise; return { showUrl: 'https://uploaded.test/result' }; };
  const task = h.run();
  const failure = assert.rejects(task, /账号已切换|设计已更新|设计已失效/);
  while (h.calls.length < 2) await settle();
  if (change === 'account') h.setScope('user-two');
  if (change === 'design') h.current.product.modelName = 'changed';
  if (change === 'file') h.current.exports.printImg1Uri = 'file:///different.png';
  if (change === 'deleted') h.current = null;
  gate.resolve();
  await failure;
  assert.equal(h.current?.exports.uploadedImages, undefined);
});

test('相同远端 URL 不证明本地文件已上传；替换一张本地文件仅重传该用途', async () => {
  const h = setup();
  h.current.exports.printImg1RemoteUri = 'https://old.test/image';
  await h.run();
  h.current.exports.printImg1Uri = 'file:///print1-v2.png';
  await h.run();
  assert.equal(h.calls.length, 4);
  assert.equal(h.calls.at(-1), 'file:///print1-v2.png');
});

test('缺失前景图、过期导出版本和访客不能开始上传', async () => {
  const h = setup();
  h.current.exports.printImg2Uri = undefined;
  await assert.rejects(h.run(), /未找到有效/);
  h.current.exports.printImg2Uri = 'file:///fg.png';
  h.current.product.modelName = 'changed';
  await assert.rejects(h.run(), /设计已更新/);
  h.setScope('guest');
  await assert.rejects(h.run(), /请先登录/);
  assert.equal(h.calls.length, 0);
});
