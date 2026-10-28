/** 运行真实领域代码，仅替换原生文件系统、存储和网络边界。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function createRuntime(web = false, previewOptions = {}, persisted = {}) {
  const values = persisted.values ?? new Map();
  const files = persisted.files ?? new Map([['file:///picked.png', new Uint8Array([1, 2, 3])]]);
  const directories = new Set();
  const calls = [];
  let draftWrites = 0;
  let loggedIn = true;
  let failWrite = false;
  let failDelete = false;
  let failFileWrite = false;
  let failFileRead = false;
  let failAssetDelete = false;
  let failUpload = false;
  const heldWrites = new Map();
  const heldRemovals = new Map();
  const heldReads = new Map();
  function hold(map, key) {
    let started, release;
    const entered = new Promise(resolve => { started = resolve; });
    const gate = new Promise(resolve => { release = resolve; });
    map.set(key, { started, gate });
    return { entered, release };
  }
  class Directory {
    constructor(parent, name) { this.uri = name ? (parent.uri ?? parent) + '/' + name : (parent.uri ?? parent); }
    get name() { return this.uri.split('/').at(-1); }
    get exists() { return directories.has(this.uri) || [...files.keys()].some(uri => uri.startsWith(this.uri + '/')); }
    create() { directories.add(this.uri); }
    list() {
      const prefix = this.uri + '/';
      const children = new Set([...directories, ...files.keys()]
        .filter(uri => uri.startsWith(prefix)).map(uri => prefix + uri.slice(prefix.length).split('/')[0]));
      return [...children].map(uri => files.has(uri) ? new File(uri) : new Directory(uri));
    }
    delete() { deleteDirectory(this); directories.delete(this.uri); }
  }
  class File {
    constructor(parent, name) { this.uri = name ? (parent.uri ?? parent) + '/' + name : parent; }
    get exists() { return files.has(this.uri); }
    create() { files.set(this.uri, ''); }
    write(data) {
      if (failFileWrite) { failFileWrite = false; throw new Error('file write failed'); }
      files.set(this.uri, data);
      if (this.uri.endsWith('/draft.json')) draftWrites++;
    }
    textSync() {
      if (failFileRead) { failFileRead = false; throw new Error('file read failed'); }
      return files.get(this.uri);
    }
    text() {
      if (failFileRead) { failFileRead = false; return Promise.reject(new Error('file read failed')); }
      const held = heldReads.get(this.uri);
      if (held) {
        heldReads.delete(this.uri); held.started();
        const snapshot = files.get(this.uri);
        return held.gate.then(() => snapshot);
      }
      return Promise.resolve(files.get(this.uri));
    }
    copy(target) {
      if (!this.exists) throw new Error('missing source');
      if (previewOptions.failExportCopy && target.uri.includes('/print_img_1_')) {
        files.set(target.uri, new Uint8Array()); throw new Error('export partial copy failed');
      }
      if (previewOptions.failOriginalCopy && !target.uri.endsWith('_preview.png')) {
        files.set(target.uri, new Uint8Array());
        throw new Error('partial copy failed');
      }
      if (previewOptions.failCopy && target.uri.endsWith('_preview.png')) throw new Error('copy failed');
      files.set(target.uri, files.get(this.uri));
    }
    move(target) {
      if (!this.exists) throw new Error('missing source');
      files.set(target.uri, files.get(this.uri));
      files.delete(this.uri);
      this.uri = target.uri;
    }
    delete() {
      if (failAssetDelete) { failAssetDelete = false; throw new Error('asset delete failed'); }
      files.delete(this.uri);
    }
  }
  const storage = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => {
      const held = heldWrites.get(key);
      if (held) { heldWrites.delete(key); held.started(); await held.gate; }
      if (failWrite) { failWrite = false; throw new Error('storage write failed'); }
      values.set(key, value);
      if (key.startsWith('diy-documents-v3:')) draftWrites++;
    },
    removeItem: async key => {
      const held = heldRemovals.get(key);
      if (held) { heldRemovals.delete(key); held.started(); await held.gate; }
      if (failDelete) { failDelete = false; throw new Error('delete failed'); }
      values.delete(key);
    },
    getAllKeys: async () => [...values.keys()],
    multiRemove: async keys => keys.forEach(key => values.delete(key)),
  };
  const deleteDirectory = directory => {
    if (failDelete) { failDelete = false; throw new Error('delete failed'); }
    for (const key of files.keys()) if (key.startsWith(directory.uri + '/')) files.delete(key);
  };
  const mocks = {
    '@react-native-async-storage/async-storage': { default: storage },
    'expo-file-system': { Directory, File, Paths: { cache: new Directory('file:///cache') } },
    'react-native': { Image: { prefetch: async () => true, getSize: (_uri, success) => success(...(previewOptions.size ?? [100, 120])) } },
    'expo-image-manipulator': {
      SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
      manipulateAsync: async () => {
        calls.push('preview');
        if (previewOptions.fail) throw new Error('preview failed');
        const uri = `file:///cache/temporary-preview-${calls.length}.png`;
        files.set(uri, new Uint8Array([7, 8]));
        return { uri, width: 1000, height: 1000 };
      },
    },
    '@/utils/file-system': {
      IS_WEB: web,
      getDocumentDirectory: name => new Directory('file:///documents/' + name),
      ensureDirectory: directory => directory.create(),
      deleteDirectoryIfExists: deleteDirectory,
      recreateDirectory: deleteDirectory,
      deleteFileIfExists: uri => files.delete(uri),
      readFileBytes: async uri => {
        const held = heldReads.get(uri);
        if (held) { heldReads.delete(uri); held.started(); await held.gate; }
        return files.get(uri) ?? new Uint8Array([4, 5, 6]);
      },
      createMultipartFilePart: async input => input,
    },
    '@/api': {
      getAccessToken: () => loggedIn ? 'test-token' : null,
      unwrapApiResult: result => result,
    },
    '@/api/modules': { userCutoutApi: {
      saveByFile: async () => {
        calls.push('upload');
        if (failUpload) { failUpload = false; throw new Error('upload failed'); }
        return { pkId: '12', cutoutImg: 'https://test/cutout.png' };
      },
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
      fetch: async uri => ({ ok: !previewOptions.failFetch, status: 503, arrayBuffer: async () => { const held = heldReads.get(uri); if (held) { heldReads.delete(uri); held.started(); await held.gate; } return new Uint8Array([4, 5]).buffer; } }),
    }, { filename });
    return module.exports;
  };
  return {
    storage: load('@/features/diy/draft/storage'),
    assets: load('@/features/diy/draft/assets'),
    cutout: load('@/features/diy/draft/cutout'),
    cutoutService: load('@/features/diy/draft/cutout-service'),
    lease: load('@/features/diy/export/asset-lease'),
    session: load('@/features/diy/draft/session'),
    values, files, calls,
    get draftWrites() { return draftWrites; },
    logout: () => { loggedIn = false; },
    failNextWrite: () => { failWrite = true; },
    failNextDelete: () => { failDelete = true; },
    failNextFileWrite: () => { failFileWrite = true; },
    failNextFileRead: () => { failFileRead = true; },
    failNextAssetDelete: () => { failAssetDelete = true; },
    failNextUpload: () => { failUpload = true; },
    holdRead: uri => hold(heldReads, uri),
    holdWrite: key => hold(heldWrites, key),
    holdRemoval: key => hold(heldRemovals, key),
  };
}

function draftAssetFiles(runtime, draftId) {
  return [...runtime.files.keys()].filter(uri => uri.includes('/' + draftId + '/assets/')).sort();
}

test('原图部分复制和 fetch 均失败时清理目标，保留选图源与已有设计', async () => {
  const r = createRuntime(false, { failOriginalCopy: true, failFetch: true });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  await assert.rejects(r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 120 } }), /503/);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
  assert.ok(r.files.has('file:///picked.png'));
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 0);
});

test('普通裁剪和抠图裁剪复制成功后释放临时生成源，不删除 picker 原图', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const cropUri = 'file:///temporary-crop-result.png';
  r.files.set(cropUri, new Uint8Array([9, 8, 7]));
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: cropUri, width: 100, height: 120, source: 'generated', kind: 'editor-image' } });
  assert.equal(r.files.has(cropUri), false);
  assert.ok(r.files.has(added.asset.uri));
  const pickerUri = 'file:///picked-camera.png';
  r.files.set(pickerUri, new Uint8Array([1, 2, 3]));
  await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground',
    asset: { uri: pickerUri, width: 100, height: 120, source: 'picker', kind: 'editor-image' } });
  assert.equal(r.files.has(pickerUri), true);
});

test('导出持有原图租约时删除等待，租约释放后才清理文件', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 120, source: 'picker', kind: 'editor-image' } });
  const release = r.lease.acquireDiyExportAssetLease([added.asset.uri]);
  const deletion = r.assets.removeDraftAsset({ draftId: draft.draftId, assetId: added.asset.id });
  let finished = false;
  deletion.then(() => { finished = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  assert.equal(r.files.has(added.asset.uri), true);
  release();
  await deletion;
  assert.equal(r.files.has(added.asset.uri), false);
});

test('JSON 写入失败清理新原图与预览；重试和原有素材不受影响', async () => {
  const r = createRuntime(false, { size: [6000, 4000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const params = { draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 6000, height: 4000 } };
  await r.assets.addImageAssetToDraft(params);
  const before = draftAssetFiles(r, draft.draftId);
  r.failNextFileWrite();
  await assert.rejects(r.assets.addImageAssetToDraft(params), /file write failed/);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), before);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 1);
  await r.assets.addImageAssetToDraft(params);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 2);
});

test('JSON 已写入但索引失败时保留原图与预览，避免清理已提交素材', async () => {
  const r = createRuntime(false, { size: [6000, 4000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  r.failNextWrite();
  await assert.rejects(r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground',
    asset: { uri: 'file:///picked.png', width: 6000, height: 4000 } }), /storage write failed/);
  const restored = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(restored.assets.length, 1);
  assert.ok(r.files.has(restored.assets[0].uri));
  assert.ok(r.files.has(restored.assets[0].previewUri));
});

test('抠图上传及确认保存失败清理新文件，保留原图层与变换', async () => {
  const r = createRuntime(false, { size: [6000, 4000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const params = { draftId: draft.draftId, scene: 'foreground', asset: { uri: 'file:///picked.png', width: 6000, height: 4000 } };
  const added = await r.assets.addImageAssetToDraft(params);
  const before = draftAssetFiles(r, draft.draftId);
  r.failNextUpload();
  await assert.rejects(r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId }), /抠图失败/);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), before);
  assert.equal([...r.files.keys()].some(uri => uri.startsWith('file:///cache/')), false);
  const preparedCutout = await r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId });
  r.failNextFileWrite();
  await assert.rejects(r.cutout.replaceImageWithCutoutResult({ draftId: draft.draftId, preparedCutout }), /file write failed/);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), before);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).scenes.foreground.elements[0].type, 'image');
});

test('删除素材先保存引用，保存失败保留文件，重试才清理', async () => {
  const r = createRuntime(false, { size: [6000, 4000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const before = draftAssetFiles(r, draft.draftId);
  r.failNextFileWrite();
  await assert.rejects(r.assets.removeDraftAsset({ draftId: draft.draftId, assetId: added.asset.id }), /file write failed/);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), before);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets[0].id, added.asset.id);
  await r.assets.removeDraftAsset({ draftId: draft.draftId, assetId: added.asset.id });
  assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
});

test('抠图替换索引失败只保留 JSON 引用的透明图并回收无引用原图', async () => {
  const r = createRuntime(false, { size: [6000, 4000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const prepared = await r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId });
  r.failNextWrite();
  await assert.rejects(r.cutout.replaceImageWithCutoutResult({ draftId: draft.draftId, preparedCutout: prepared }), /storage write failed/);
  const restored = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(restored.assets.length, 1);
  assert.equal(restored.scenes.background.elements[0].type, 'cutout');
  assert.deepEqual(draftAssetFiles(r, draft.draftId), Array.from(restored.assets).flatMap(asset => [asset.uri, asset.previewUri]).filter(Boolean).sort());
});

test('删除时 JSON 已移除素材而索引失败，仍清理未引用文件', async () => {
  const r = createRuntime(false, { size: [6000, 4000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  r.failNextWrite();
  await assert.rejects(r.assets.removeDraftAsset({ draftId: draft.draftId, assetId: added.asset.id }), /storage write failed/);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 0);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
});

test('Web 导入保存失败保留源图，重试后正常；抠图失败不增加草稿素材', async () => {
  const r = createRuntime(true);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const params = { draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 100, height: 100 } };
  r.failNextWrite();
  await assert.rejects(r.assets.addImageAssetToDraft(params), /storage write failed/);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 0);
  assert.ok(r.files.has('file:///picked.png'));
  const added = await r.assets.addImageAssetToDraft(params);
  r.failNextUpload();
  await assert.rejects(r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId }), /抠图失败/);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 1);
  assert.ok(r.files.has('file:///picked.png'));
});

for (const clear of [false, true]) {
  test((clear ? '清空' : '删除') + '发生在原图字节读取期间，晚到导入返回空结果并清理新文件', async () => {
    const r = createRuntime(false, { size: [6000, 4000] });
    const draft = await r.storage.createDiyDraft({ modelName: 'test' });
    const gate = r.holdRead('content://picked');
    const importing = r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
      asset: { uri: 'content://picked', width: 6000, height: 4000 } });
    await gate.entered;
    if (clear) await r.storage.clearAllDiyDrafts();
    else await r.storage.deleteDiyDraft(draft.draftId);
    gate.release();
    assert.equal(await importing, null);
    assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
    assert.equal(await r.storage.loadDiyDraft(draft.draftId), null);
  });
}

test('清理不删除来源/其他草稿/已引用 URI；读取失败时保留文件', async () => {
  const r = createRuntime();
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 120 } });
  const candidate = { ...added.asset, id: 'not-committed' };
  await r.assets.discardUnreferencedDraftAssets(draft.draftId, [candidate, { ...candidate, uri: 'file:///picked.png' }]);
  assert.ok(r.files.has(added.asset.uri));
  assert.ok(r.files.has('file:///picked.png'));
  const orphanUri = added.asset.uri + '_orphan.png';
  const other = await r.storage.createDiyDraft({ modelName: 'other' });
  const otherAsset = await r.assets.copyLocalImageToDraft(other.draftId, { uri: 'file:///picked.png', width: 100, height: 100 });
  await r.assets.discardUnreferencedDraftAssets(draft.draftId, [otherAsset]);
  assert.ok(r.files.has(otherAsset.uri), '其他草稿的未引用文件也不属于当前清理任务');
  r.files.set(orphanUri, new Uint8Array([1]));
  r.failNextFileRead();
  await r.assets.discardUnreferencedDraftAssets(draft.draftId, [{ ...candidate, uri: orphanUri }]);
  assert.ok(r.files.has(orphanUri));
  await r.assets.discardUnreferencedDraftAssets(draft.draftId, [{ ...candidate, uri: orphanUri }]);
  assert.equal(r.files.has(orphanUri), false);
});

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

test('产品会话保留已存底图，线稿更新只清理工厂成图', async () => {
  const r = createRuntime(true);
  const draft = await r.storage.createDiyDraft({ modelName: 'test', caseBaseImageUri: 'old-base', caseLineImageUri: 'old-line' });
  draft.exports.printImg1Uri = 'saved-print';
  draft.exports.renderedPreviewUri = 'saved-preview';
  draft.exports.factoryCompositeStatus = 'ready';
  await r.storage.saveDiyDraft(draft);
  const restored = await r.session.resolveDiyDraftSession({ draftId: draft.draftId, caseBaseImageUri: 'new-base', caseLineImageUri: 'new-line' });
  assert.equal(restored.product.caseBaseImageUri, 'old-base');
  assert.equal(restored.product.caseLineImageUri, 'new-line');
  assert.equal(restored.exports.printImg1Uri, 'saved-print');
  assert.equal(restored.exports.renderedPreviewUri, 'saved-preview');
  assert.equal(restored.exports.factoryCompositeStatus, 'idle');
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


test('大图预览随素材持久化、重开与独立复制，删除源草稿不破坏副本', async () => {
  const r = createRuntime(false, { size: [6000, 4000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground',
    asset: { uri: 'file:///picked.png', width: 6000, height: 4000 } });
  assert.ok(added.asset.previewUri.includes('/' + draft.draftId + '/assets/'));
  assert.notEqual(added.asset.previewUri, added.asset.uri);
  assert.ok(r.files.has(added.asset.uri));
  assert.ok(r.files.has(added.asset.previewUri));
  assert.equal(added.asset.width, 6000);
  assert.equal(added.asset.height, 4000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal([...r.files.keys()].some(uri => uri.startsWith('file:///cache/')), false);
  const reopened = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(reopened.assets[0].previewUri, added.asset.previewUri);
  const copy = await r.storage.duplicateDiyDraft(draft.draftId);
  assert.notEqual(copy.assets[0].previewUri, added.asset.previewUri);
  assert.ok(copy.assets[0].previewUri.includes('/' + copy.draftId + '/assets/'));
  assert.ok(r.files.has(copy.assets[0].previewUri));
  await r.assets.removeDraftAsset({ draftId: draft.draftId, assetId: added.asset.id });
  assert.equal(r.files.has(added.asset.uri), false);
  assert.equal(r.files.has(added.asset.previewUri), false);
  assert.ok(r.files.has(copy.assets[0].uri));
  assert.ok(r.files.has(copy.assets[0].previewUri));
});

test('预览文件随沙盒路径恢复，缺失预览回退原图，小图无需生成派生文件', async () => {
  const r = createRuntime(false, { size: [4000, 6000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 4000, height: 6000 } });
  const previewUri = added.asset.previewUri;
  added.draft.assets[0].previewUri = 'file:///previous-container/' + previewUri.split('/').at(-1);
  await r.storage.saveDiyDraft(added.draft);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets[0].previewUri, previewUri);
  r.files.delete(previewUri);
  const missing = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(missing.assets[0].previewUri, undefined);
  assert.equal(missing.assets[0].uri, added.asset.uri);
  const small = createRuntime();
  const smallDraft = await small.storage.createDiyDraft({ modelName: 'small' });
  const local = await small.assets.copyLocalImageToDraft(smallDraft.draftId, { uri: 'file:///picked.png', width: 100, height: 120 });
  assert.equal(local.previewUri, undefined);
  assert.deepEqual(small.calls, []);
});

test('生成/持久复制预览失败不阻断原图导入，Web 不存 native 预览 URI', async () => {
  for (const options of [{ size: [4000, 3000], fail: true }, { size: [4000, 3000], failCopy: true }]) {
    const r = createRuntime(false, options);
    const draft = await r.storage.createDiyDraft({ modelName: 'test' });
    const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground',
      asset: { uri: 'file:///picked.png', width: 4000, height: 3000 } });
    assert.equal(added.asset.previewUri, undefined);
    assert.ok(r.files.has(added.asset.uri));
    assert.equal(added.draft.scenes.foreground.elements.length, 1);
  }
  const web = createRuntime(true, { size: [4000, 3000] });
  const webDraft = await web.storage.createDiyDraft({ modelName: 'web' });
  const asset = await web.assets.copyLocalImageToDraft(webDraft.draftId, { uri: 'data:image/png;base64,test', width: 4000, height: 3000 });
  assert.equal(asset.previewUri, undefined);
  assert.deepEqual(web.calls, []);
});

test('复制预览失败不引用源草稿文件，删除整个草稿清理持久预览', async () => {
  const options = { size: [4000, 3000] };
  const r = createRuntime(false, options);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground',
    asset: { uri: 'file:///picked.png', width: 4000, height: 3000 } });
  options.failCopy = true;
  const copy = await r.storage.duplicateDiyDraft(draft.draftId);
  assert.equal(copy.assets[0].previewUri, undefined);
  assert.ok(r.files.has(copy.assets[0].uri));
  await r.storage.deleteDiyDraft(draft.draftId);
  assert.equal(r.files.has(added.asset.previewUri), false);
  assert.ok(r.files.has(copy.assets[0].uri));
});


test('当前图片抠图压缩上传后释放临时文件，回收无引用原图并保留透明结果预览', async () => {
  const r = createRuntime(false, { size: [4000, 3000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground', asset: { uri: 'file:///picked.png', width: 4000, height: 3000 } });
  const prepared = await r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId });
  const replaced = await r.cutout.replaceImageWithCutoutResult({ draftId: draft.draftId, preparedCutout: prepared });
  assert.ok(replaced.asset.previewUri);
  assert.equal(r.files.has(added.asset.previewUri), false);
  assert.ok(r.files.has(replaced.asset.previewUri));
  assert.equal([...r.files.keys()].some(uri => uri.startsWith('file:///cache/')), false);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), Array.from(replaced.draft.assets).flatMap(asset => [asset.uri, asset.previewUri]).filter(Boolean).sort());
});


test('Web 删除等待 removeItem 完成；删除索引写入失败可重试', async () => {
  const r = createRuntime(true);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const gate = r.holdRemoval('diy-documents-v3:' + draft.draftId);
  const deletion = r.storage.deleteDiyDraft(draft.draftId);
  await gate.entered;
  let finished = false;
  deletion.then(() => { finished = true; }, () => {});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  r.failNextWrite();
  gate.release();
  await assert.rejects(deletion, /storage write failed/);
  await r.storage.deleteDiyDraft(draft.draftId);
  assert.equal((await r.storage.readDiyDraftIndex()).length, 0);
});

for (const web of [false, true]) test((web ? 'Web' : '原生') + '：嵌套文档保存为平铺 JSON，重开和清空完整保留契约', async () => {
  const r = createRuntime(web);
  const draft = await r.storage.createDiyDraft({ modelName: '契约测试', craftMode: 'dual' });
  draft.exports = {
    renderedPreviewUri: 'data:image/png;base64,cHJldmlldw==',
    previewBackgroundTextureUri: 'data:image/png;base64,Ymc=',
    previewForegroundTextureUri: 'data:image/png;base64,Zmc=',
    printImg1Uri: 'data:image/png;base64,Ymc=', printImg2Uri: 'data:image/png;base64,Zmc=',
    printImg1RemoteUri: 'https://print-1', printImg2RemoteUri: 'https://print-2',
    factoryCompositeStatus: 'ready', factoryCompositeImg1Uri: 'file:///factory-1',
    factoryCompositeImg2Uri: 'file:///factory-2', factoryCompositeGeneratedAt: 'generated',
    factoryTifStatus: 'ready', factoryTifUri: 'file:///legacy.tif',
  };
  if (!web) for (const uri of Object.values(draft.exports)) {
    if (uri?.startsWith('data:')) r.files.set(uri, new Uint8Array([1]));
  }
  await r.storage.saveDiyDraft(draft);
  const raw = web ? r.values.get('diy-documents-v3:' + draft.draftId)
    : [...r.files.entries()].find(([uri]) => uri.endsWith('/' + draft.draftId + '/draft.json'))?.[1];
  const stored = JSON.parse(raw);
  assert.equal(stored.exports, undefined);
  assert.equal(stored.factoryCompositeImg2Uri, 'file:///factory-2');
  const restored = await r.storage.loadDiyDraft(draft.draftId);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.exports)), JSON.parse(JSON.stringify(draft.exports)));
  assert.equal(restored.printImg1Uri, undefined);
  assert.equal(restored.summary.printImg1Uri, draft.exports.printImg1Uri);
  restored.exports = {};
  await r.storage.saveDiyDraft(restored);
  assert.deepEqual(JSON.parse(JSON.stringify((await r.storage.loadDiyDraft(draft.draftId)).exports)), {});
});

test('不同草稿索引读改写串行，不丢并发新增的草稿', async () => {
  const r = createRuntime();
  const drafts = await Promise.all(['a', 'b', 'c'].map(modelName => r.storage.createDiyDraft({ modelName })));
  assert.equal((await r.storage.readDiyDraftIndex()).length, 3);
  await Promise.all(drafts.map(draft => r.storage.deleteDiyDraft(draft.draftId)));
  assert.equal((await r.storage.readDiyDraftIndex()).length, 0);
});

test('展示纹理落盘重开、复制独立持有、设计清空后失效，全程不需要印刷图', async () => {
  const r = createRuntime();
  const draft = await r.storage.createDiyDraft({ modelName: '展示图草稿', craftMode: 'dual' });
  for (const [key, name] of [['renderedPreviewUri', 'cover'], ['previewBackgroundTextureUri', 'bg'], ['previewForegroundTextureUri', 'fg']]) {
    const uri = `file:///tmp-${name}.png`;
    r.files.set(uri, new Uint8Array([1, 2, 3]));
    draft.exports[key] = uri;
  }
  const saved = await r.storage.saveDiyDraft(draft);
  for (const uri of Object.values(saved.exports).filter(uri => typeof uri === 'string' && uri.startsWith('file:'))) {
    assert.ok(uri.includes('/' + draft.draftId + '/'));
    assert.ok(r.files.has(uri));
  }
  for (const name of ['cover', 'bg', 'fg']) r.files.delete(`file:///tmp-${name}.png`);
  const reopened = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(reopened.exports.previewBackgroundTextureUri, saved.exports.previewBackgroundTextureUri);
  assert.equal(reopened.summary.previewForegroundTextureUri, saved.exports.previewForegroundTextureUri);
  assert.equal(reopened.exports.printImg1Uri, undefined);
  assert.equal(reopened.exports.printImg2Uri, undefined);
  const duplicate = await r.storage.duplicateDiyDraft(draft.draftId);
  await r.storage.deleteDiyDraft(draft.draftId);
  const independent = await r.storage.loadDiyDraft(duplicate.draftId);
  for (const key of ['previewBackgroundTextureUri', 'previewForegroundTextureUri']) {
    assert.ok(independent.exports[key].includes('/' + duplicate.draftId + '/'));
    assert.ok(r.files.has(independent.exports[key]));
  }
  const cleared = await r.session.clearDraftDesign(duplicate.draftId);
  assert.equal(cleared.exports.previewBackgroundTextureUri, undefined);
  assert.equal(cleared.exports.previewForegroundTextureUri, undefined);
});

test('上传回填在草稿写队列内重读，不丢并发成功项，旧版本和已删除草稿不回填', async () => {
  const r = createRuntime(true);
  const draft = await r.storage.createDiyDraft({ modelName: 'test', craftMode: 'dual' });
  await Promise.all(['preview', 'print1'].map(purpose => r.storage.updatePersistedDiyDraft(draft.draftId, async latest => {
    latest.exports.uploadedImages = { ...latest.exports.uploadedImages, [purpose]: {
      accountScope: 'user-test', localUri: purpose, exportVersion: 'test', remoteUri: 'https://test/' + purpose } };
    return latest;
  })));
  const latest = await r.storage.loadDiyDraft(draft.draftId);
  assert.deepEqual(Object.keys(latest.exports.uploadedImages).sort(), ['preview', 'print1']);
  latest.product.modelName = 'new-design';
  await r.storage.saveDiyDraft(latest);
  assert.equal(await r.storage.updatePersistedDiyDraft(draft.draftId, async value =>
    value.product.modelName === 'test' ? value : null), null);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).product.modelName, 'new-design');
  const duplicate = await r.storage.duplicateDiyDraft(draft.draftId);
  assert.equal(duplicate.exports.uploadedImages, undefined);
  await r.storage.deleteDiyDraft(draft.draftId);
  assert.equal(await r.storage.updatePersistedDiyDraft(draft.draftId, async value => value), null);
});

for (const web of [false, true]) {
  const platform = web ? 'Web' : '原生';
  test(platform + '：账号 A/B/游客索引、激活态与正文隔离，重新登录和重启恢复', async () => {
    const r = createRuntime(web);
    await r.storage.switchDiyDraftAccount('A');
    const a = await r.storage.createDiyDraft({ modelName: 'A 的双层', craftMode: 'dual' });
    await r.storage.setActiveDiyDraftId(a.draftId);
    await r.storage.switchDiyDraftAccount();
    assert.equal((await r.storage.readDiyDraftIndex()).length, 0);
    assert.equal(await r.storage.loadDiyDraft(a.draftId), null);
    await r.storage.switchDiyDraftAccount('B');
    const b = await r.storage.createDiyDraft({ modelName: 'B 的单层', craftMode: 'single' });
    await r.storage.setActiveDiyDraftId(b.draftId);
    await r.storage.saveDiyDraft({ ...a, product: { ...a.product, modelName: '泄漏' } });
    await r.storage.deleteDiyDraft(a.draftId);
    assert.equal(await r.storage.duplicateDiyDraft(a.draftId), null);
    assert.equal(await r.storage.updatePersistedDiyDraft(a.draftId, async d => d), null);
    assert.equal((await r.storage.readDiyDraftIndex()).length, 1);
    await r.storage.switchDiyDraftAccount('A');
    assert.equal((await r.storage.loadDiyDraft(a.draftId)).product.modelName, 'A 的双层');
    assert.equal(await r.storage.getActiveDiyDraftId(), a.draftId);
    // 同一账号重新登录后，退出前仍存活的旧页面快照也不可覆盖新会话。
    await r.storage.saveDiyDraft({ ...a, product: { ...a.product, modelName: '过期快照' } });
    assert.equal((await r.storage.loadDiyDraft(a.draftId)).product.modelName, 'A 的双层');
    const restarted = createRuntime(web, {}, r);
    await restarted.storage.switchDiyDraftAccount('B');
    assert.equal((await restarted.storage.loadDiyDraft(b.draftId)).product.modelName, 'B 的单层');
    assert.equal(await restarted.storage.getActiveDiyDraftId(), b.draftId);
    assert.equal(await restarted.storage.loadDiyDraft(a.draftId), null);
  });

  test(platform + '：仅带入指定游客草稿，保留账号旧草稿，重复登录不重复认领', async () => {
    const r = createRuntime(web);
    await r.storage.switchDiyDraftAccount('A');
    const old = await r.storage.createDiyDraft({ modelName: '已有设计' });
    await r.storage.switchDiyDraftAccount();
    const selected = await r.storage.createDiyDraft({ modelName: '本次选择', craftMode: 'dual' });
    const other = await r.storage.createDiyDraft({ modelName: '其他游客选择' });
    r.storage.prepareGuestDiyLogin(selected.draftId);
    await r.storage.switchDiyDraftAccount('A', { adoptGuest: true });
    assert.deepEqual(Array.from(await r.storage.readDiyDraftIndex(), d => d.draftId), [old.draftId, selected.draftId]);
    assert.equal(await r.storage.getActiveDiyDraftId(), selected.draftId);
    assert.equal((await r.storage.loadDiyDraft(selected.draftId)).product.craftMode, 'dual');
    await r.storage.switchDiyDraftAccount('A', { adoptGuest: true });
    assert.equal((await r.storage.readDiyDraftIndex()).length, 2);
    await r.storage.switchDiyDraftAccount();
    assert.deepEqual(Array.from(await r.storage.readDiyDraftIndex(), d => d.draftId), [other.draftId]);
    r.storage.prepareGuestDiyLogin(other.draftId);
    r.storage.cancelGuestDiyLogin();
    await r.storage.switchDiyDraftAccount('B', { adoptGuest: true });
    assert.equal((await r.storage.readDiyDraftIndex()).length, 0);
  });

  test(platform + '：旧设备草稿游客不可见，首次账号一次认领；失败重试不丢旧索引', async () => {
    const r = createRuntime(web);
    // 模拟升级前：正文位置不变，只有设备级索引。
    const draft = await r.storage.createDiyDraft({ modelName: '历史设计' });
    const index = await r.storage.readDiyDraftIndex();
    r.values.delete('@keaiji/diy-v3/accounts');
    r.values.set('@keaiji/diy-v3/draft-index', JSON.stringify(index));
    r.values.set('@keaiji/diy-v3/active-draft-id', draft.draftId);
    const upgraded = createRuntime(web, {}, r);
    await upgraded.storage.switchDiyDraftAccount();
    assert.equal((await upgraded.storage.readDiyDraftIndex()).length, 0);
    upgraded.failNextWrite();
    await assert.rejects(upgraded.storage.switchDiyDraftAccount('A'), /storage write failed/);
    assert.ok(r.values.has('@keaiji/diy-v3/draft-index'));
    await upgraded.storage.switchDiyDraftAccount('A');
    assert.equal((await upgraded.storage.loadDiyDraft(draft.draftId)).product.modelName, '历史设计');
    assert.equal(await upgraded.storage.getActiveDiyDraftId(), draft.draftId);
    await upgraded.storage.switchDiyDraftAccount('B');
    assert.equal((await upgraded.storage.readDiyDraftIndex()).length, 0);
    assert.equal(await upgraded.storage.loadDiyDraft(draft.draftId), null);
  });

  test(platform + '：注销只删除当前账号；应用重置清除所有账号文件', async () => {
    const r = createRuntime(web);
    await r.storage.switchDiyDraftAccount('A');
    const a = await r.storage.createDiyDraft({ modelName: 'A' });
    await r.storage.switchDiyDraftAccount('B');
    const b = await r.storage.createDiyDraft({ modelName: 'B' });
    await r.storage.clearCurrentAccountDiyDrafts();
    assert.equal(await r.storage.loadDiyDraft(b.draftId), null);
    await r.storage.switchDiyDraftAccount('A');
    assert.ok(await r.storage.loadDiyDraft(a.draftId));
    await r.storage.clearAllDiyDrafts();
    assert.equal(await r.storage.loadDiyDraft(a.draftId), null);
    await r.storage.switchDiyDraftAccount('B');
    assert.equal((await r.storage.readDiyDraftIndex()).length, 0);
    assert.equal([...r.files.keys()].some(uri => uri.includes('diy-documents-v3/')), false);
  });

  test(platform + '：切换账号等待写盘尾任务，拒绝旧保存与上传回调', async () => {
    const r = createRuntime(web);
    await r.storage.switchDiyDraftAccount('A');
    const a = await r.storage.createDiyDraft({ modelName: 'A' });
    const gate = r.holdWrite(web ? 'diy-documents-v3:' + a.draftId : '@keaiji/diy-v3/accounts');
    const saving = r.storage.saveDiyDraft(a);
    await gate.entered;
    const switching = r.storage.switchDiyDraftAccount('B');
    assert.equal(r.storage.isDiyDraftSessionReady(), false);
    assert.equal((await r.storage.readDiyDraftIndex()).length, 0);
    gate.release();
    await Promise.all([saving, switching]);
    assert.equal((await r.storage.readDiyDraftIndex()).length, 0);
    await r.storage.saveDiyDraft(a);
    assert.equal(await r.storage.updatePersistedDiyDraft(a.draftId, async d => d), null);
    await r.storage.switchDiyDraftAccount('A');
    assert.ok(await r.storage.loadDiyDraft(a.draftId));
  });
}

test('切换账号后不能向其他账号草稿直接复制素材；预处理中的抠图不上传到新账号', async () => {
  const r = createRuntime();
  await r.storage.switchDiyDraftAccount('A');
  const a = await r.storage.createDiyDraft({ modelName: 'A' });
  const added = await r.assets.addImageAssetToDraft({ draftId: a.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 120 } });
  const gate = r.holdRead(added.asset.uri);
  const upload = r.cutoutService.uploadCutoutAssetToRemote(added.asset);
  await gate.entered;
  await r.storage.switchDiyDraftAccount('B');
  gate.release();
  await assert.rejects(upload, /账号已切换/);
  assert.equal(r.calls.includes('upload'), false);
  await assert.rejects(r.assets.copyLocalImageToDraft(a.draftId,
    { uri: 'file:///picked.png', width: 100, height: 120 }), /无法访问此草稿/);
});

test('损坏的旧索引保留原数据并允许修复后重试，不能空认领后清理', async () => {
  const r = createRuntime();
  r.values.set('@keaiji/diy-v3/draft-index', '{broken');
  await assert.rejects(r.storage.switchDiyDraftAccount('A'));
  assert.equal(r.values.get('@keaiji/diy-v3/draft-index'), '{broken');
  r.values.set('@keaiji/diy-v3/draft-index', '[]');
  await r.storage.switchDiyDraftAccount('A');
  assert.equal(r.storage.isDiyDraftSessionReady(), true);
});

for (const web of [false, true]) {
  test((web ? 'Web' : '原生') + '：并发商品字段更新在同草稿队列内合并，不覆盖先前已保存字段', async () => {
    const r = createRuntime(web);
    const draft = await r.storage.createDiyDraft({ modelName: '并发商品', craftMode: 'dual' });
    await Promise.all([
      r.session.updateDraftProductSelection(draft.draftId, { effectKey: 'effect-new' }),
      r.session.updateDraftProductSelection(draft.draftId, { materialKey: 'material-new' }),
    ]);
    const latest = await r.storage.loadDiyDraft(draft.draftId);
    assert.equal(latest.product.effectKey, 'effect-new');
    assert.equal(latest.product.materialKey, 'material-new');
  });

  test((web ? 'Web' : '原生') + '：排队保存固定调用时快照，后续修改调用方对象不混入落盘', async () => {
    const r = createRuntime(web);
    const draft = await r.storage.createDiyDraft({ modelName: '原始机型' });
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    const blocker = r.storage.updatePersistedDiyDraft(draft.draftId, async () => { entered(); await gate; return null; });
    await started;
    const saving = r.storage.saveDiyDraft(draft);
    draft.product.modelName = '尚未保存的新修改';
    release();
    await blocker;
    assert.equal((await saving).product.modelName, '原始机型');
    assert.equal((await r.storage.loadDiyDraft(draft.draftId)).product.modelName, '原始机型');
    assert.equal(draft.product.modelName, '尚未保存的新修改');
  });

  test((web ? 'Web' : '原生') + '：公开读取等待先前已入队更新结束，失败更新不阻塞恢复', async () => {
    const r = createRuntime(web);
    const draft = await r.storage.createDiyDraft({ modelName: 'before' });
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    const updating = r.storage.updatePersistedDiyDraft(draft.draftId, async latest => {
      entered(); await gate; latest.product.modelName = 'after'; return latest;
    });
    await started;
    let settled = false;
    const reading = r.storage.loadDiyDraft(draft.draftId).then(value => { settled = true; return value; });
    await new Promise(resolve => setImmediate(resolve));
    const settledBeforeWrite = settled;
    release(); await updating;
    const read = await reading;
    assert.equal(settledBeforeWrite, false);
    assert.equal(read.product.modelName, 'after');
    const failed = r.storage.updatePersistedDiyDraft(draft.draftId, async () => { throw new Error('update failed'); });
    await assert.rejects(failed, /update failed/);
    assert.equal((await r.storage.loadDiyDraft(draft.draftId)).product.modelName, 'after');
  });
}

for (const web of [false, true]) {
  test((web ? 'Web' : '原生') + '：排队产品参数固定且保留显式清空，机型切换不意外清除未提供的颜色列表', async () => {
    const r = createRuntime(web);
    const draft = await r.storage.createDiyDraft({ modelName: 'old', colorVariants: [{ id: 'old-color' }] });
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    const blocker = r.storage.updatePersistedDiyDraft(draft.draftId, async latest => {
      entered(); await gate; latest.product.brandLogoUri = 'prior-logo'; return latest;
    });
    await started;
    const patch = { colorVariants: [{ id: 'new-color', baseImageUri: 'before' }], brandLogoUri: undefined };
    const updating = r.session.updateDraftProductSelection(draft.draftId, patch);
    patch.colorVariants[0].baseImageUri = 'not-saved';
    release(); await blocker;
    const updated = await updating;
    assert.equal(updated.product.brandLogoUri, undefined);
    assert.equal(updated.product.colorVariants[0].baseImageUri, 'before');
    const replaced = await r.session.replaceDraftDevice(draft.draftId, { modelName: 'new-model' });
    assert.equal(replaced.product.colorVariants[0].id, 'new-color');
  });

  test((web ? 'Web' : '原生') + '：商品/工艺/机型及清空排队后遇删除或切账号，不复活旧草稿', async () => {
    for (const cancel of ['delete', 'account']) {
      const r = createRuntime(web);
      const draft = await r.storage.createDiyDraft({ modelName: 'old', craftMode: 'dual' });
      let release, entered;
      const gate = new Promise(resolve => { release = resolve; });
      const started = new Promise(resolve => { entered = resolve; });
      const blocker = r.storage.updatePersistedDiyDraft(draft.draftId, async () => { entered(); await gate; return null; });
      await started;
      const tasks = [r.session.updateDraftProductSelection(draft.draftId, { materialKey: 'new' }),
        r.session.updateDraftCraftMode(draft.draftId, 'single'),
        r.session.replaceDraftDevice(draft.draftId, { modelName: 'replaced' }),
        r.session.clearDraftDesign(draft.draftId)];
      const cancelled = cancel === 'delete' ? r.storage.deleteDiyDraft(draft.draftId)
        : r.storage.switchDiyDraftAccount('another-user');
      release(); await blocker; await cancelled;
      assert.deepEqual(await Promise.all(tasks), [null, null, null, null]);
      assert.equal(await r.storage.loadDiyDraft(draft.draftId), null);
      if (cancel === 'account') {
        await r.storage.switchDiyDraftAccount();
        assert.equal((await r.storage.loadDiyDraft(draft.draftId)).product.modelName, 'old');
      }
    }
  });
}

for (const web of [false, true]) test((web ? 'Web' : '原生') + '：连续切换工艺按调用顺序执行，后一次与旧值相同也不能跳过', async () => {
  const r = createRuntime(web);
  const draft = await r.storage.createDiyDraft({ modelName: 'test', craftMode: 'dual' });
  await Promise.all([r.session.updateDraftCraftMode(draft.draftId, 'single'),
    r.session.updateDraftCraftMode(draft.draftId, 'dual')]);
  const latest = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(latest.product.craftMode, 'dual');
  assert.equal(latest.activeScene, 'background');
});

for (const web of [false, true]) test((web ? 'Web' : '原生') + '：工艺和目录无变化不重写 JSON/索引，另一草稿读取不等待本草稿写队列', async () => {
  const r = createRuntime(web);
  const draft = await r.storage.createDiyDraft({ modelName: 'same', craftMode: 'dual' });
  const other = await r.storage.createDiyDraft({ modelName: 'other' });
  const writes = r.draftWrites;
  await r.session.updateDraftCraftMode(draft.draftId, 'dual');
  await r.session.resolveDiyDraftSession({ draftId: draft.draftId });
  assert.equal(r.draftWrites, writes);
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const pending = r.storage.updatePersistedDiyDraft(draft.draftId, async () => { entered(); await gate; return null; });
  await started;
  try { assert.equal((await r.storage.loadDiyDraft(other.draftId)).product.modelName, 'other'); }
  finally { release(); await pending; }
});

test('目录刷新读取到旧机型后晚到，不能把旧线稿补到已切换的新机型', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'old-model', modelId: 'old-id' });
  const held = r.holdRead('file:///documents/diy-documents-v3/' + draft.draftId + '/draft.json');
  const restoring = r.session.resolveDiyDraftSession({ draftId: draft.draftId, caseLineImageUri: 'old-line' });
  await held.entered;
  await r.session.replaceDraftDevice(draft.draftId, { modelName: 'new-model', modelId: 'new-id', caseLineImageUri: 'new-line' });
  held.release();
  assert.equal((await restoring).product.caseLineImageUri, 'new-line');
  const latest = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(latest.product.modelName, 'new-model');
  assert.equal(latest.product.caseLineImageUri, 'new-line');
});


test('导图复制期间保存的新编辑在原子插入后保留', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const gate = r.holdRead('content://importing');
  const importing = r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'content://importing', width: 100, height: 100 } });
  await gate.entered;
  const latest = await r.storage.loadDiyDraft(draft.draftId);
  latest.scenes.background.opacity = 0.3;
  await r.storage.saveDiyDraft(latest);
  gate.release();
  const result = await importing;
  assert.equal(result.draft.scenes.background.opacity, 0.3);
  assert.equal(result.draft.scenes.background.elements.length, 1);
});

test('取消准备中的导图不插入图层并清理新素材', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  let cancelled = false;
  const gate = r.holdRead('content://cancelled');
  const importing = r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'content://cancelled', width: 100, height: 100 }, isCancelled: () => cancelled });
  await gate.entered; cancelled = true; gate.release();
  assert.equal(await importing, null);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
});

for (const deleted of [false, true]) test('抠图下载期间目标' + (deleted ? '删除后不复活' : '移动后保留最新变换'), async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const prepared = await r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId });
  const gate = r.holdRead(prepared.remoteUri);
  const replacing = r.cutout.replaceImageWithCutoutResult({ draftId: draft.draftId, preparedCutout: prepared });
  await gate.entered;
  const latest = await r.storage.loadDiyDraft(draft.draftId);
  if (deleted) latest.scenes.background.elements = [];
  else latest.scenes.background.elements[0].transform.x = 37;
  latest.scenes.background.opacity = 0.4;
  await r.storage.saveDiyDraft(latest);
  gate.release();
  const result = await replacing;
  if (deleted) {
    assert.equal(result, null);
    assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
  } else {
    assert.equal(result.draft.scenes.background.elements[0].transform.x, 37);
    assert.equal(result.draft.scenes.background.opacity, 0.4);
  }
});

test('19 层时并发导入共享最后一个名额，失败者回收素材', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test', craftMode: 'dual' });
  const seed = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const base = seed.draft;
  base.scenes.background.elements = Array.from({ length: 19 }, (_, i) => ({ ...seed.draft.scenes.background.elements[0], id: 'seed-' + i }));
  await r.storage.saveDiyDraft(base);
  const firstGate = r.holdRead('content://first');
  const secondGate = r.holdRead('content://second');
  const first = r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background', asset: { uri: 'content://first', width: 100, height: 100 } });
  const second = r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground', asset: { uri: 'content://second', width: 100, height: 100 } });
  await Promise.all([firstGate.entered, secondGate.entered]);
  firstGate.release(); secondGate.release();
  const results = await Promise.all([first, second]);
  assert.equal(results.filter(Boolean).length, 1);
  const saved = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(saved.scenes.background.elements.length + saved.scenes.foreground.elements.length, 20);
  assert.equal(saved.assets.length, 2);
  const referenced = new Set(saved.assets.flatMap(asset => [asset.uri, asset.previewUri]).filter(Boolean));
  assert.deepEqual(draftAssetFiles(r, draft.draftId), [...referenced].sort());
});


test('最后一个双场景引用移除才回收原图和预览，其他素材不受影响', async () => {
  const r = createRuntime(false, { size: [4000, 3000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 4000, height: 3000 } });
  const latest = added.draft;
  latest.scenes.foreground.elements.push({ ...latest.scenes.background.elements[0], id: 'shared', scene: 'foreground' });
  latest.scenes.background.elements = [];
  await r.storage.saveDiyDraft(latest);
  assert.ok(r.files.has(added.asset.uri)); assert.ok(r.files.has(added.asset.previewUri));
  latest.scenes.foreground.elements = [];
  await r.storage.saveDiyDraft(latest);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
  assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 0);
  assert.ok(r.files.has('file:///picked.png'));
});

test('清空/换工艺/换机型 JSON 写入失败保留原图与预览，成功后回收', async () => {
  for (const action of ['clear', 'craft', 'device']) {
    const r = createRuntime(false, { size: [4000, 3000] });
    const draft = await r.storage.createDiyDraft({ modelName: 'test', craftMode: 'single' });
    await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'foreground',
      asset: { uri: 'file:///picked.png', width: 4000, height: 3000 } });
    const before = draftAssetFiles(r, draft.draftId);
    const run = () => action === 'clear' ? r.session.clearDraftDesign(draft.draftId)
      : action === 'craft' ? r.session.updateDraftCraftMode(draft.draftId, 'dual')
      : r.session.replaceDraftDevice(draft.draftId, { modelName: 'another' });
    r.failNextFileWrite(); await assert.rejects(run(), /file write failed/);
    assert.deepEqual(draftAssetFiles(r, draft.draftId), before);
    assert.equal((await r.storage.loadDiyDraft(draft.draftId)).assets.length, 1);
    await run(); assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
  }
});

test('使用中的素材不阻塞清空保存，最后一个租约释放后重新检查并回收', async () => {
  const r = createRuntime(false, { size: [4000, 3000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 4000, height: 3000 } });
  const releaseCanvas = r.lease.acquireDiyExportAssetLease([added.asset.uri, added.asset.previewUri]);
  const releaseExport = r.lease.acquireDiyExportAssetLease([added.asset.uri]);
  await r.session.clearDraftDesign(draft.draftId);
  assert.ok(r.files.has(added.asset.uri));
  releaseCanvas(); await Promise.resolve(); assert.ok(r.files.has(added.asset.uri));
  assert.equal(r.files.has(added.asset.previewUri), false);
  releaseExport(); await Promise.resolve(); assert.equal(r.files.has(added.asset.uri), false);
});

test('租约等待期间重新引用的素材释放后保留，跨草稿原图回退引用同样保留', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const release = r.lease.acquireDiyExportAssetLease([added.asset.uri]);
  await r.session.clearDraftDesign(draft.draftId);
  const other = await r.storage.createDiyDraft({ modelName: 'other' });
  other.assets = [added.asset];
  other.scenes.background.elements = [{ ...added.draft.scenes.background.elements[0], id: 'borrowed' }];
  await r.storage.saveDiyDraft(other);
  release(); await Promise.resolve(); assert.ok(r.files.has(added.asset.uri));
  await r.storage.saveDiyDraft(added.draft);
  await r.session.clearDraftDesign(other.draftId);
  assert.ok(r.files.has(added.asset.uri));
  await r.session.clearDraftDesign(draft.draftId);
  assert.equal(r.files.has(added.asset.uri), false);
});

test('复制/下载中的素材受保护，清空后晚到任务只回收自己的文件', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const gate = r.holdRead('content://pending');
  const adding = r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'content://pending', width: 100, height: 100 } });
  await gate.entered;
  // 清空并改变效果，使开始于旧商品快照的导入失效。
  await r.session.updateDraftProductSelection(draft.draftId, { effectKey: 'changed' });
  gate.release(); assert.equal(await adding, null);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
});

test('重启回收异常退出残留，仅清理私有素材直属文件，损坏 JSON 则保留待重试', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const base = added.asset.uri.slice(0, added.asset.uri.lastIndexOf('/') + 1);
  const orphan = base + 'abandoned.png', preview = base + 'abandoned_preview.png';
  const nested = base + 'unknown/nested.png';
  const exported = base.replace(/assets\/$/, '') + 'print_img_1.png';
  r.files.set(orphan, 'old'); r.files.set(preview, 'old'); r.files.set(nested, 'keep'); r.files.set(exported, 'keep');
  const corrupt = base.replace(/[^/]+\/assets\/$/, 'broken/draft.json');
  r.files.set(corrupt, '{broken');
  const restarted = createRuntime(false, {}, { files: r.files, values: r.values });
  await restarted.storage.loadDiyDraft(draft.draftId);
  assert.ok(r.files.has(orphan)); assert.ok(r.files.has(preview));
  r.files.delete(corrupt);
  await restarted.storage.loadDiyDraft(draft.draftId);
  assert.equal(r.files.has(orphan), false); assert.equal(r.files.has(preview), false);
  assert.ok(r.files.has(added.asset.uri)); assert.ok(r.files.has(nested));
  assert.ok(r.files.has(exported)); assert.ok(r.files.has('file:///picked.png'));
});

test('文件删除失败不影响草稿保存，下次加载重试回收', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  r.failNextAssetDelete();
  await r.session.clearDraftDesign(draft.draftId);
  assert.ok(r.files.has(added.asset.uri));
  await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(r.files.has(added.asset.uri), false);
});


test('同帧租约交接及 effect 重放不提前回收，真实释放后清理', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const release = r.lease.acquireDiyExportAssetLease([added.asset.uri]);
  await r.session.clearDraftDesign(draft.draftId);
  release();
  const nextRelease = r.lease.acquireDiyExportAssetLease([added.asset.uri]);
  await Promise.resolve(); assert.ok(r.files.has(added.asset.uri));
  nextRelease(); await Promise.resolve(); assert.equal(r.files.has(added.asset.uri), false);
});


test('已复制但尚未提交的原图和预览不被其他保存回收，放弃提交才释放', async () => {
  const r = createRuntime(false, { size: [4000, 3000] });
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const prepared = await r.assets.copyLocalImageToDraft(draft.draftId,
    { uri: 'file:///picked.png', width: 4000, height: 3000 });
  await r.session.clearDraftDesign(draft.draftId);
  assert.ok(r.files.has(prepared.uri)); assert.ok(r.files.has(prepared.previewUri));
  assert.equal(await r.assets.saveDraftWithNewAsset(draft, prepared, () => null), null);
  assert.deepEqual(draftAssetFiles(r, draft.draftId), []);
});

test('抠图上传读取期间清空保留原文件，上传完成才回收', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test' });
  const added = await r.assets.addImageAssetToDraft({ draftId: draft.draftId, scene: 'background',
    asset: { uri: 'file:///picked.png', width: 100, height: 100 } });
  const gate = r.holdRead(added.asset.uri);
  const uploading = r.cutout.requestSelectedImageCutout({ draftId: draft.draftId, elementId: added.elementId });
  await gate.entered;
  await r.session.clearDraftDesign(draft.draftId);
  assert.ok(r.files.has(added.asset.uri));
  gate.release(); assert.ok(await uploading);
  await Promise.resolve(); assert.equal(r.files.has(added.asset.uri), false);
});

function managedExportInput(r, draft) {
  for (const [key, suffix] of [['renderedPreviewUri', 1], ['printImg1Uri', 2]]) {
    const uri = `file:///cache/diy-export-temporary-v1/session-test-abc/export-${suffix}.png`;
    r.files.set(uri, new Uint8Array([1, 2, suffix]));
    draft.exports[key] = uri;
  }
}

for (const failure of ['copy', 'json', 'missing']) test('受管导出 ' + failure + ' 失败保留旧 JSON/有效成图并回滚本批副本，重试后不保存临时 URI', async () => {
  const options = {}, r = createRuntime(false, options);
  let draft = await r.storage.createDiyDraft({ modelName: '导出文件回收' });
  r.files.set('file:///old-print.png', new Uint8Array([9]));
  draft.exports.printImg1Uri = 'file:///old-print.png';
  draft = await r.storage.saveDiyDraft(draft);
  const old = structuredClone(draft), before = new Set(r.files.keys());
  managedExportInput(r, draft);
  if (failure === 'copy') options.failExportCopy = true;
  if (failure === 'json') r.failNextFileWrite();
  if (failure === 'missing') r.files.delete(draft.exports.printImg1Uri);
  await assert.rejects(r.storage.saveDiyDraft(draft));
  const loaded = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(loaded.exports.printImg1Uri, old.exports.printImg1Uri);
  assert.ok(r.files.has(old.exports.printImg1Uri));
  assert.deepEqual([...r.files.keys()].filter(uri => uri.includes('/' + draft.draftId + '/') && !before.has(uri)), []);
  options.failExportCopy = false;
  managedExportInput(r, draft);
  const saved = await r.storage.saveDiyDraft(draft);
  for (const uri of [saved.exports.printImg1Uri, saved.exports.renderedPreviewUri]) {
    assert.ok(uri.includes('/' + draft.draftId + '/'));
    assert.ok(!uri.includes('diy-export-temporary-v1'));
    assert.ok(r.files.has(uri));
  }
});

test('受管导出 JSON 已写成功但索引失败时，保留已提交副本；临时源释放后可重开', async () => {
  const r = createRuntime();
  const draft = await r.storage.createDiyDraft({ modelName: '索引失败的成图' });
  managedExportInput(r, draft);
  r.failNextWrite();
  await assert.rejects(r.storage.saveDiyDraft(draft));
  r.files.delete(draft.exports.renderedPreviewUri); r.files.delete(draft.exports.printImg1Uri);
  const loaded = await r.storage.loadDiyDraft(draft.draftId);
  assert.ok(loaded.exports.printImg1Uri.includes('/' + draft.draftId + '/'));
  assert.ok(r.files.has(loaded.exports.printImg1Uri));
  assert.ok(r.files.has(loaded.exports.renderedPreviewUri));
});

test('首页只读解析旧草稿不覆盖当前激活 ID，默认会话恢复仍正常激活', async () => {
  const r = createRuntime();
  const a = await r.storage.createDiyDraft({ modelName: 'A' });
  const b = await r.storage.createDiyDraft({ modelName: 'B' });
  await r.storage.setActiveDiyDraftId(b.draftId);
  const resolved = await r.session.resolveDiyDraftSession({ draftId: a.draftId, activate: false });
  assert.equal(resolved.draftId, a.draftId);
  assert.equal(await r.storage.getActiveDiyDraftId(), b.draftId);
  await r.session.resolveDiyDraftSession({ draftId: a.draftId });
  assert.equal(await r.storage.getActiveDiyDraftId(), a.draftId);
});

test('完成设计后切换效果清空磁环规格图，重新载入仍为空', async () => {
  const r = createRuntime(false);
  const draft = await r.storage.createDiyDraft({ modelName: 'test', craftMode: 'dual' });
  draft.product.effectKey = 'old-effect';
  draft.product.materialKey = 'ring';
  draft.product.materialVariantKey = 'mag-safe';
  draft.product.caseMaterialImageUri = 'https://example.com/ring.png';
  draft.activeScene = 'foreground';
  draft.exports.printImg1Uri = 'old-print';
  await r.storage.saveDiyDraft(draft);
  await r.session.updateDraftProductSelection(draft.draftId, { effectKey: 'new-effect' });
  const next = await r.storage.loadDiyDraft(draft.draftId);
  assert.equal(next.product.materialKey, undefined);
  assert.equal(next.product.materialVariantKey, undefined);
  assert.equal(next.product.caseMaterialImageUri, undefined);
  assert.equal(next.activeScene, 'background');
  assert.equal(next.exports.printImg1Uri, undefined);
});

test('完成设计后切换规格重置起始图层及透明度，同规格确认保留编辑状态', async () => {
  for (const craftMode of ['dual', 'single']) {
    const r = createRuntime(false);
    const draft = await r.storage.createDiyDraft({ modelName: 'test', craftMode });
    draft.product.materialKey = 'ring';
    draft.product.caseMaterialImageUri = 'ring.png';
    draft.activeScene = 'foreground';
    draft.scenes.background.backgroundOpacity = 0.2;
    draft.scenes.foreground.backgroundOpacity = 0.3;
    await r.storage.saveDiyDraft(draft);
    await r.session.updateDraftProductSelection(draft.draftId, { materialKey: 'ring' });
    assert.equal((await r.storage.loadDiyDraft(draft.draftId)).scenes.foreground.backgroundOpacity, 0.3);
    await r.session.updateDraftProductSelection(draft.draftId, { materialKey: 'bare', caseMaterialImageUri: 'bare.png' });
    const next = await r.storage.loadDiyDraft(draft.draftId);
    assert.equal(next.activeScene, craftMode === 'dual' ? 'background' : 'foreground');
    assert.equal(next.scenes.background.backgroundOpacity, 1);
    assert.notEqual(next.scenes.foreground.backgroundOpacity, 0.3);
    assert.equal(next.product.caseMaterialImageUri, 'bare.png');
  }
});
