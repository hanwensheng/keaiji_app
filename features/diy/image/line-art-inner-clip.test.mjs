import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

test('远程预热和落盘后的同一线稿共享解析；不同机型不共用轮廓', async () => {
  const api = {}, reads = [], scans = [];
  const deps = {
    '@/utils/file-system': { readFileBytes: async uri => { reads.push(uri); return uri; } },
    '@/api': { debugLog: () => {} },
    './png-alpha-decoder': { decodePngAlphaAsync: async bytes => bytes },
    './line-art-inner-clip-detection': { detectDiyLineArtInnerClipAsync: async image => { scans.push(image); return { silhouettePath: image }; } },
  };
  const code = ts.transpileModule(readFileSync(new URL('./line-art-inner-clip.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, { exports: api, require: name => { assert.ok(name in deps, name); return deps[name]; },
    fetch: async uri => { reads.push(uri); return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }; } });
  const remote = api.resolveDiyLineArtInnerClip('https://test/line.png', 'line');
  const local = api.resolveDiyLineArtInnerClip('file:///line.png', 'line');
  assert.equal(remote, local);
  await remote;
  assert.equal(reads.length, 1); assert.equal(scans.length, 1);
  assert.equal(api.resolveDiyLineArtInnerClip('file:///line.png', 'line'), remote);
  const next = api.resolveDiyLineArtInnerClip('file:///next.png', 'next');
  assert.notEqual(next, remote); await next;
  assert.equal(scans.length, 2);
  assert.equal(await api.resolveDiyLineArtInnerClip(), undefined);
});
