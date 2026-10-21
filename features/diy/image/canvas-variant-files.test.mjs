import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('./canvas-variant-files.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const root = 'file:///cache/diy-canvas-variants-v1/';
function disk() {
  const entries = new Map(), deleted = [];
  let failDelete, failList = false, failMove = false, accesses = 0;
  const join = (parts, directory) => parts.map(part => typeof part === 'string' ? part : part.uri)
    .map(part => part.endsWith('/') ? part.slice(0, -1) : part).join('/') + (directory ? '/' : '');
  class File {
    constructor(...parts) { this.uri = join(parts, false); }
    get name() { return this.uri.split('/').at(-1); }
    get exists() { accesses++; return entries.has(this.uri); }
    move(target) {
      accesses++;
      if (failMove) throw new Error('move failed');
      assert.equal(entries.get(this.uri), 'file');
      assert.equal(entries.has(target.uri), false, '不能覆盖其他正在使用的变体');
      entries.delete(this.uri); entries.set(target.uri, 'file'); this.uri = target.uri;
    }
  }
  class Directory {
    constructor(...parts) { this.uri = join(parts, true); }
    get name() { return this.uri.split('/').at(-2); }
    create() { accesses++; entries.set(this.uri, 'directory'); }
    list() {
      accesses++;
      if (failList) throw new Error('list failed');
      return [...entries].filter(([uri]) => uri.startsWith(this.uri) && uri !== this.uri
        && uri.slice(this.uri.length).split('/').filter(Boolean).length === 1)
        .map(([uri, type]) => type === 'directory' ? new Directory(uri) : new File(uri));
    }
    delete() {
      accesses++;
      if (this.uri === failDelete) throw new Error('delete failed');
      deleted.push(this.uri);
      for (const uri of entries.keys()) if (uri.startsWith(this.uri)) entries.delete(uri);
    }
  }
  function boot({ web = false } = {}) {
    const sandbox = createContext({ console: { warn() {} }, require(name) {
      if (name === 'expo-file-system') return { Directory, File, Paths: { cache: new Directory('file:///cache/') } };
      if (name === '@/utils/file-system') return { IS_WEB: web, deleteFileIfExists(uri) { deleted.push(uri); entries.delete(uri); } };
      throw new Error(name);
    } });
    const reload = () => {
      sandbox.exports = {};
      runInContext('(function () {' + code + '})()', sandbox);
      return sandbox.exports;
    };
    return { api: reload(), reload };
  }
  return { entries, deleted, boot, get accesses() { return accesses; },
    failDelete(uri) { failDelete = uri; }, failList(value) { failList = value; }, failMove(value) { failMove = value; } };
}

test('首次进入只清理 DIY 旧会话目录，不触碰草稿、公共缓存或未知条目', () => {
  const d = disk();
  for (const [uri, type] of [
    [root + 'session-old-abc/', 'directory'], [root + 'session-old-abc/variant-1.png', 'file'],
    [root + 'unknown/', 'directory'], [root + 'session-file-abc', 'file'],
    ['file:///document/diy-documents-v3/draft/assets/original.png', 'file'],
    ['file:///cache/ImageManipulator/unregistered.png', 'file'],
  ]) d.entries.set(uri, type);
  d.boot().api.prepareDiyCanvasVariantFiles();
  assert.deepEqual(d.deleted, [root + 'session-old-abc/']);
  assert.ok(d.entries.has('file:///document/diy-documents-v3/draft/assets/original.png'));
  assert.ok(d.entries.has('file:///cache/ImageManipulator/unregistered.png'));
  assert.ok(d.entries.has(root + 'unknown/'));
});

test('生成图接管后可跨模块热更新继续使用，完整 JS 重启才回收旧会话', () => {
  const d = disk(), first = d.boot();
  const source = 'file:///cache/ImageManipulator/new.png';
  d.entries.set(source, 'file');
  const managed = first.api.adoptDiyCanvasVariantFile(source);
  assert.ok(managed.startsWith(root + 'session-'));
  assert.ok(!d.entries.has(source));
  first.reload().prepareDiyCanvasVariantFiles();
  assert.ok(d.entries.has(managed), '热更新不能删掉旧画布正在读取的图');
  d.entries.set(source, 'file');
  const secondManaged = first.reload().adoptDiyCanvasVariantFile(source);
  assert.notEqual(managed, secondManaged);
  d.boot().api.prepareDiyCanvasVariantFiles();
  assert.ok(!d.entries.has(managed));
  assert.ok(!d.entries.has(secondManaged));
});

test('旧会话删除失败继续处理其他目录，下次准备重试，当前图不受影响', () => {
  const d = disk();
  d.entries.set(root + 'session-old-aaa/', 'directory');
  d.entries.set(root + 'session-old-bbb/', 'directory');
  d.failDelete(root + 'session-old-aaa/');
  const { api } = d.boot();
  api.prepareDiyCanvasVariantFiles();
  assert.deepEqual(d.deleted, [root + 'session-old-bbb/']);
  const source = 'file:///cache/new.png'; d.entries.set(source, 'file');
  const managed = api.adoptDiyCanvasVariantFile(source);
  d.failDelete(undefined); api.prepareDiyCanvasVariantFiles();
  assert.ok(!d.entries.has(root + 'session-old-aaa/'));
  assert.ok(d.entries.has(managed));
});

test('目录读取失败可重试；接管移动失败不发布 URI 并释放新生成文件', () => {
  const d = disk(), { api } = d.boot();
  d.failList(true);
  assert.throws(() => api.prepareDiyCanvasVariantFiles(), /list failed/);
  d.failList(false); api.prepareDiyCanvasVariantFiles();
  const source = 'file:///cache/new.png'; d.entries.set(source, 'file');
  d.failMove(true);
  assert.throws(() => api.adoptDiyCanvasVariantFile(source), /move failed/);
  assert.ok(!d.entries.has(source));
  d.failMove(false); d.entries.set(source, 'file');
  assert.ok(d.entries.has(api.adoptDiyCanvasVariantFile(source)));
});

test('非缓存输入与路径穿越被拒绝且不删除原文件，Web 不访问文件系统', () => {
  const d = disk(), { api } = d.boot();
  for (const uri of ['file:///document/original.png', 'file:///cache/../document/original.png', 'https://example.com/a.png']) {
    d.entries.set(uri, 'file');
    assert.throws(() => api.adoptDiyCanvasVariantFile(uri), /不在原生缓存目录/);
    assert.ok(d.entries.has(uri));
  }
  assert.equal(d.accesses, 0);
  const web = d.boot({ web: true }).api;
  web.prepareDiyCanvasVariantFiles();
  assert.equal(web.adoptDiyCanvasVariantFile('blob:preview'), 'blob:preview');
  assert.equal(d.accesses, 0);
});
