import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { deferred, settle } from '../test-utils/hook-harness.mjs';

/** 执行生产重试闭包，原生截图与等待可控；不复制重试循环或次数配置。 */
function setup(capture, wait = async () => {}) {
  const source = ts.createSourceFile('export.ts', readFileSync(new URL('./use-diy-export.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const declarations = new Map();
  const visit = (node) => {
    if (ts.isVariableDeclaration(node)) declarations.set(node.name.getText(source), node.initializer);
    ts.forEachChild(node, visit);
  };
  visit(source);
  const cancelled = { current: false };
  const retries = [];
  const code = ts.transpileModule('(' + declarations.get('captureOrderPrintImagesForSubmit').getText(source) + ')', {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const run = vm.runInNewContext(code, {
    exportGenerationRef: { current: 0 }, assertExportActive: () => {},
    useCallback: (callback) => callback, captureOrderPrintImages: capture,
    submitExportCancelledRef: cancelled, debugLog: () => {},
    SUBMIT_EXPORT_MAX_ATTEMPTS: Number(declarations.get('SUBMIT_EXPORT_MAX_ATTEMPTS').getText(source)),
    waitBeforeExportRetry: async (attempt) => { retries.push(attempt); await wait(attempt); },
  });
  return { run, cancelled, retries };
}

test('提交截图有限重试直至成功，透传新输出和 submit 标记', async () => {
  let calls = 0;
  const images = { renderedPreviewUri: 'new' };
  const h = setup(async (options) => {
    assert.equal(options.traceSource, 'submit');
    if (++calls < 3) throw new Error('decode');
    return images;
  });
  assert.equal(await h.run(), images);
  assert.deepEqual(h.retries, [1, 2]);
  assert.equal(calls, 3);
});

test('提交截图耗尽后抛出最后错误，不使用旧图', async () => {
  let calls = 0;
  const error = new Error('capture');
  const h = setup(async () => { calls++; throw error; });
  await assert.rejects(h.run(), (failure) => failure === error);
  assert.equal(calls, 3);
  assert.deepEqual(h.retries, [1, 2]);
});

test('卸载发生在重试等待期，不再启动下一次截图', async () => {
  const wait = deferred();
  let calls = 0;
  const h = setup(async () => { calls++; throw new Error('capture'); }, () => wait.promise);
  const rejected = assert.rejects(h.run(), /DIY submit export cancelled/);
  await settle();
  h.cancelled.current = true;
  wait.resolve();
  await rejected;
  assert.equal(calls, 1);
});

test('取消不能中止正在执行的截图；失败后不重试，未开始则直接阻断', async () => {
  const capture = deferred();
  let calls = 0;
  const h = setup(() => { calls++; return capture.promise; });
  const error = new Error('native capture');
  const rejected = assert.rejects(h.run(), (failure) => failure === error);
  h.cancelled.current = true;
  capture.reject(error);
  await rejected;
  assert.equal(calls, 1);
  assert.deepEqual(h.retries, []);
  await assert.rejects(h.run(), /DIY submit export cancelled/);
  assert.equal(calls, 1);
});
