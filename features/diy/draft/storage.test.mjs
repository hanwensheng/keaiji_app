/** 运行真实领域代码，仅替换原生文件系统、存储和网络边界。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function createRuntime(web = false) {
  const values = new Map();
  const files = new Map([['file:///picked.png', new Uint8Array([1, 2, 3])]]);
  const calls = [];
  let loggedIn = true;
  let failWrite = false;
  class Directory {
    constructor(parent, name) { this.uri = (parent.uri ?? parent) + '/' + name; }
  }
  class File {
    constructor(parent, name) { this.uri = name ? (parent.uri ?? parent) + '/' + name : parent; }
    get exists() { return files.has(this.uri); }
    create() { files.set(this.uri, ''); }
    write(data) { files.set(this.uri, data); }
    text() { return Promise.resolve(files.get(this.uri)); }
    copy(target) {
      if (!this.exists) throw new Error('missing source');
      files.set(target.uri, files.get(this.uri));
    }
    delete() { files.delete(this.uri); }
  }
  const storage = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => {
      if (failWrite) { failWrite = false; throw new Error('storage write failed'); }
      values.set(key, value);
    },
    removeItem: async key => { values.delete(key); },
    getAllKeys: async () => [...values.keys()],
    multiRemove: async keys => keys.forEach(key => values.delete(key)),
  };
  const deleteDirectory = directory => {
    for (const key of files.keys()) if (key.startsWith(directory.uri + '/')) files.delete(key);
  };
  const mocks = {
    '@react-native-async-storage/async-storage': { default: storage },
    'expo-file-system': { Directory, File },
    'react-native': { Image: { prefetch: async () => true } },
    'expo-image-manipulator': {
      SaveFormat: { JPEG: 'jpeg' },
      manipulateAsync: async () => { throw new Error('small images should not compress'); },
    },
    '@/utils/file-system': {
      IS_WEB: web,
      getDocumentDirectory: name => ({ uri: 'file:///documents/' + name }),
      ensureDirectory: () => {},
      deleteDirectoryIfExists: deleteDirectory,
      recreateDirectory: deleteDirectory,
      deleteFileIfExists: uri => files.delete(uri),
      readFileBytes: async uri => files.get(uri) ?? new Uint8Array([4, 5, 6]),
      createMultipartFilePart: async input => input,
    },
    '@/api': {
      getAccessToken: () => loggedIn ? 'test-token' : null,
      unwrapApiResult: result => result,
    },
    '@/api/modules': { userCutoutApi: {
      saveByFile: async () => { calls.push('upload'); return { pkId: '12', cutoutImg: 'https://test/cutout.png' }; },
      deleteById: async id => { calls.push(['delete', id]); throw new Error('remote unavailable'); },
      findAllBySearch: async () => [],
    } },
  };
  const modules = new Map();
  const load = (specifier, parent = path.join(process.cwd(), 'entry.ts')) => {
    if (mocks[specifier]) return mocks[specifier];
    let filename = specifier.startsWith('@/')
      ? path.join(process.cwd(), specifier.slice(2))
      : path.resolve(path.dirname(parent), specifier);
    if (!path.extname(filename)) filename += '.ts';
    if (!fs.existsSync(filename) && fs.existsSync(filename.replace(/\.ts$/, '/index.ts'))) filename = filename.replace(/\.ts$/, '/index.ts');
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, {
      module, exports: module.exports, require: name => load(name, filename),
      console, Uint8Array, FormData: class { append() {} },
      fetch: async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([4, 5]).buffer }),
    }, { filename });
    return module.exports;
  };
  return {
    storage: load('@/features/diy/draft/storage'),
    assets: load('@/features/diy/draft/assets'),
    cutout: load('@/features/diy/draft/cutout'),
    session: load('@/features/diy/draft/session'),
    values, files, calls,
    logout: () => { loggedIn = false; },
    failNextWrite: () => { failWrite = true; },
  };
}

for (const web of [false, true]) {
  test((web ? 'Web' : '原生') + '：导入、保存重开、复制与删除素材保持引用一致', async () => {
    const r = createRuntime(web);
    const draft = await r.storage.createDiyDraft({ modelName: 'iPhone 17 Pro Max', craftMode: 'dual' });
    const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 100, height: 120 } });
    assert.equal(r.calls.length, 0);
    assert.equal(added.draft.scenes.background.elements[0].assetId, added.asset.id);
    assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets[0].uri, added.asset.uri);
    if (!web) assert.ok(r.files.has(added.asset.uri));
    const copy = await r.storage.duplicateDiyDraft(draft.draftId);
    assert.notEqual(copy.draftId, draft.draftId);
    assert.notEqual(copy.assets[0].id, added.asset.id);
    assert.equal(copy.scenes.background.elements[0].assetId, copy.assets[0].id);
    const removed = await r.assets.removeDraftAsset({ draftId: draft.draftId, assetId: added.asset.id });
    assert.equal(removed.assets.length, 0);
    assert.equal(removed.scenes.background.elements.length, 0);
    assert.equal((await r.storage.loadDiyDraft(copy.draftId)).assets.length, 1);
  });
}

test('抠图预览不写回；拒绝过期确认，正常确认保留图层变换', async () => {
  const r = createRuntime();
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground', asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const prepared = await r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId });
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 1);
  assert.equal(await r.cutout.replaceImageWithCutoutResult({ draftId: draft.draftId, preparedCutout: { ...prepared, sourceAssetId: 'another-source' } }), null);
  const original = added.draft.scenes.foreground.elements[0];
  const confirmed = await r.cutout.replaceImageWithCutoutResult({ draftId: draft.draftId, preparedCutout: prepared });
  const element = confirmed.draft.scenes.foreground.elements[0];
  assert.equal(element.id, original.id);
  assert.equal(element.type, 'cutout');
  assert.equal(JSON.stringify(element.transform), JSON.stringify(original.transform));
  assert.equal(confirmed.asset.derivedFromAssetId, added.asset.id);
  await r.assets.removeDraftAsset({ draftId: draft.draftId, assetId: confirmed.asset.id });
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).scenes.foreground.elements.length, 0);
  assert.deepEqual(r.calls, ['upload', ['delete', 12]]);
});

test('待确认抠图取消删除素材，确认始终插入发起场景', async () => {
  const r = createRuntime();
  const draft = await r.storage.createDiyDraft({ modelName: 'test', craftMode: 'dual' });
  const params = { draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 100, height: 100 } };
  const pending = await r.cutout.storePendingCutoutAsset(params);
  assert.equal(pending.draft.scenes.background.elements.length, 0);
  const cleared = await r.cutout.clearPendingCutoutAsset(draft.draftId);
  assert.equal(cleared.assets.length, 0);
  assert.equal(cleared.pendingCutoutAssetId, undefined);
  const next = await r.cutout.storePendingCutoutAsset(params);
  next.draft.activeScene = 'foreground';
  await r.storage.saveDiyDraft(next.draft);
  const added = await r.cutout.addCutoutAssetToDraft({ draftId: draft.draftId, assetId: next.asset.id });
  assert.equal(added.draft.scenes.background.elements.length, 1);
  assert.equal(added.draft.scenes.foreground.elements.length, 0);
});

test('产品会话保留已存底图，线稿更新只清理工厂成图', async () => {
  const r = createRuntime(true);
  const draft = await r.storage.createDiyDraft({ modelName: 'test', caseBaseImageUri: 'old-base', caseLineImageUri: 'old-line' });
  draft.printImg1Uri = 'saved-print';
  draft.renderedPreviewUri = 'saved-preview';
  draft.factoryCompositeStatus = 'ready';
  await r.storage.saveDiyDraft(draft);
  const restored = await r.session.resolveDiyDraftSession({ draftId: draft.draftId, caseBaseImageUri: 'new-base', caseLineImageUri: 'new-line' });
  assert.equal(restored.product.caseBaseImageUri, 'old-base');
  assert.equal(restored.product.caseLineImageUri, 'new-line');
  assert.equal(restored.printImg1Uri, 'saved-print');
  assert.equal(restored.renderedPreviewUri, 'saved-preview');
  assert.equal(restored.factoryCompositeStatus, 'idle');
  assert.equal(await r.storage.getActiveDiyDraftId(), draft.draftId);
});

test('保存失败可重试；清空后旧快照不复活，v2 数据不受影响', async () => {
  const r = createRuntime(true);
  r.values.set('@keaiji/diy-v2/draft-index', 'keep-v2');
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  r.failNextWrite();
  await assert.rejects(r.storage.saveDiyDraft(draft), /storage write failed/);
  await r.storage.saveDiyDraft(draft);
  const queued = r.storage.saveDiyDraft(draft);
  await r.storage.clearAllDiyDrafts();
  await queued;
  await r.storage.saveDiyDraft(draft);
  assert.equal((await r.storage.readDiyDraftIndex()).length, 0);
  assert.equal(await r.storage.loadDiyDraft(draft.draftId), null);
  assert.equal(r.values.get('@keaiji/diy-v2/draft-index'), 'keep-v2');
});

test('未登录抠图不上传，也不写入结果', async () => {
  const r = createRuntime();
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground', asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  r.logout();
  await assert.rejects(r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId }), /请先登录/);
  assert.equal(r.calls.length, 0);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 1);
});
