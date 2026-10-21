import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('./temporary-files.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const root = 'file:///cache/diy-export-temporary-v1/';
function disk() {
  const entries = new Map(), deleted = [];
  let failDelete, failList = false, failMove = false, accesses = 0;
  const join = (parts, directory) => parts.map(part => typeof part === 'string' ? part : part.uri)
    .map(part => part.endsWith('/') ? part.slice(0, -1) : part).join('/') + (directory ? '/' : '');
  class File {
    constructor(...parts) { this.uri = join(parts, false); assert.ok(!this.uri.startsWith('/'), '原生 File 应接收标准 file URI'); }
    get name() { return this.uri.split('/').at(-1); }
    get exists() { accesses++; return entries.has(this.uri); }
    delete() { accesses++; if (this.uri === failDelete) throw new Error('delete failed'); deleted.push(this.uri); entries.delete(this.uri); }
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

test('接管 iOS 绝对路径和 Android file URI；新进程只回收导出旧会话，热更新保留活动图', () => {
  const d = disk(), first = d.boot();
  d.entries.set('file:///tmp/native.png', 'file');
  const firstUri = first.api.adoptDiyTemporaryExportFile('/tmp/native.png');
  assert.ok(firstUri.startsWith(root));
  d.entries.set('file:///cache/native.png', 'file');
  const secondUri = first.reload().adoptDiyTemporaryExportFile('file:///cache/native.png');
  assert.notEqual(firstUri, secondUri);
  assert.ok(d.entries.has(firstUri));
  for (const uri of [root + 'unknown/', 'file:///document/draft/print.png', 'file:///cache/ImageManipulator/unknown.png']) {
    d.entries.set(uri, uri.endsWith('/') ? 'directory' : 'file');
  }
  d.entries.set('file:///cache/next.png', 'file');
  const current = d.boot().api.adoptDiyTemporaryExportFile('file:///cache/next.png');
  assert.ok(!d.entries.has(firstUri));
  assert.ok(!d.entries.has(secondUri));
  assert.ok(d.entries.has(current));
  assert.ok(d.entries.has(root + 'unknown/'));
  assert.ok(d.entries.has('file:///document/draft/print.png'));
  assert.ok(d.entries.has('file:///cache/ImageManipulator/unknown.png'));
});

test('释放仅删除受管输出、支持去重和幂等；持久图、未知路径和 Web 不删除', () => {
  const d = disk(), { api } = d.boot();
  d.entries.set('file:///cache/new.png', 'file');
  const uri = api.adoptDiyTemporaryExportFile('file:///cache/new.png');
  const untouched = ['file:///document/print.png', root + 'unknown/file.png', root + 'session-a-b/../original.png', 'data:image/png;base64,abc'];
  untouched.forEach(item => d.entries.set(item, 'file'));
  api.releaseDiyTemporaryExportFiles([uri, uri, undefined, ...untouched]);
  api.releaseDiyTemporaryExportFiles([uri]);
  assert.equal(d.deleted.filter(item => item === uri).length, 1);
  untouched.forEach(item => assert.ok(d.entries.has(item)));
  const before = d.accesses, web = d.boot({ web: true }).api;
  assert.equal(web.adoptDiyTemporaryExportFile('data:image/png;base64,abc'), 'data:image/png;base64,abc');
  web.releaseDiyTemporaryExportFiles([uri]);
  assert.equal(d.accesses, before);
});

test('旧会话/单图删除失败可留待重启重试；移动失败不发布 URI，原生结果可单独释放', () => {
  const d = disk(), { api } = d.boot();
  const stale = root + 'session-old-abc/';
  d.entries.set(stale, 'directory'); d.failDelete(stale);
  d.entries.set('file:///cache/one.png', 'file');
  const one = api.adoptDiyTemporaryExportFile('file:///cache/one.png');
  d.failDelete(one); api.releaseDiyTemporaryExportFiles([one]);
  assert.ok(d.entries.has(one));
  d.failDelete(undefined);
  d.entries.set('file:///cache/two.png', 'file');
  api.adoptDiyTemporaryExportFile('file:///cache/two.png');
  assert.ok(!d.entries.has(stale));
  d.failMove(true);
  d.entries.set('file:///tmp/fail.png', 'file');
  assert.throws(() => api.adoptDiyTemporaryExportFile('/tmp/fail.png'), /move failed/);
  api.discardDiyGeneratedExportFile('/tmp/fail.png');
  assert.ok(!d.entries.has('file:///tmp/fail.png'));
  d.failMove(false);
  d.entries.set('file:///cache/next.png', 'file');
  d.boot().api.adoptDiyTemporaryExportFile('file:///cache/next.png');
  assert.ok(!d.entries.has(one));
});
