import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function setup(bytes, fail = false) {
  const reads = [], closed = [];
  const api = {};
  const code = ts.transpileModule(readFileSync(new URL('./png-size.ts', import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(code, { exports: api, require: () => ({ File: class {
    open() { return { readBytes: count => { reads.push(count); if (fail) throw new Error('read failed'); return bytes; }, close: () => closed.push(true) }; }
  } }) });
  return { api, reads, closed };
}

test('精确读取 PNG 文件像素，无需原生图片解码，始终关闭句柄', () => {
  const bytes = new Uint8Array(24);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]); bytes.set([73, 72, 68, 82], 12);
  const view = new DataView(bytes.buffer); view.setUint32(16, 1742); view.setUint32(20, 3586);
  const h = setup(bytes);
  assert.equal(JSON.stringify(h.api.readDiyPngPixelSize('file:///test.png')), JSON.stringify({ width: 1742, height: 3586 }));
  assert.deepEqual(h.reads, [24]); assert.equal(h.closed.length, 1);
  for (const h of [setup(bytes.subarray(0, 18)), setup(new Uint8Array(24)), setup(bytes, true)]) {
    assert.equal(h.api.readDiyPngPixelSize('file:///invalid'), null);
    assert.equal(h.closed.length, 1);
  }
});
