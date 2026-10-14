import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

/** 执行生产源码的队列回调，只替换截图与日志边界，不复制队列实现。
 * 本测试验证 Promise 调度，不模拟 React 挂载、原生截图或设备触摸。 */
function loadQueue(performCaptureOrderPrintImages) {
  const text = readFileSync(new URL('./use-diy-export.ts', import.meta.url), 'utf8');
  const source = ts.createSourceFile('export.ts', text, ts.ScriptTarget.Latest, true);
  const initializers = {};
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ['captureOrderPrintImages', 'enqueueCapture'].includes(node.name.getText(source))) {
      initializers[node.name.getText(source)] = node.initializer;
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  const initializer = initializers.captureOrderPrintImages;
  assert.ok(initializer, '生产队列回调必须存在');
  const code = ts.transpileModule(`(${initializer.getText(source)})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exportQueueRef = { current: Promise.resolve() };
  const context = {
    nativeTaskRef: { current: Promise.resolve() },
    exportGenerationRef: { current: 0 },
    assertExportActive: () => {},
    EXPORT_CAPTURE_TIMEOUT_MS: 15000,
    setTimeout, clearTimeout,
    useCallback: (callback) => callback,
    exportQueueRef,
    performCaptureOrderPrintImages,
    case3dTrace: () => {},
    case3dElapsedMs: (startedAt) => Date.now() - startedAt,
    Platform: { OS: 'android' },
  };
  const enqueueCode = ts.transpileModule('(' + initializers.enqueueCapture.getText(source) + ')', { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  context.enqueueCapture = vm.runInNewContext(enqueueCode, context);
  const capture = vm.runInNewContext(code, context);
  return { capture, exportQueueRef };
}

// 手动推进 Promise，无真实截图、长时间 sleep 或对微任务轮数的假设。
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

test('导出任务串行执行，参数与结果完整传递', async () => {
  const firstStarted = deferred();
  const firstFinished = deferred();
  const calls = [];
  const firstOptions = { textureResult: 'data-uri', traceSource: 'preview' };
  const secondOptions = { textureResult: 'tmpfile', traceSource: 'save' };
  const firstResult = { renderedPreviewUri: 'preview-1', printImg1Uri: 'background-1', printImg2Uri: 'foreground-1' };
  const secondResult = { renderedPreviewUri: 'preview-2', printImg1Uri: 'foreground-2', printImg2Uri: undefined };
  const { capture, exportQueueRef } = loadQueue(async (options) => {
    calls.push(options);
    if (options === firstOptions) {
      firstStarted.resolve();
      return firstFinished.promise;
    }
    return secondResult;
  });
  const first = capture(firstOptions);
  const second = capture(secondOptions);
  await firstStarted.promise;
  assert.deepEqual(calls, [firstOptions], '首任务未完成时后续截图不得启动');
  firstFinished.resolve(firstResult);
  assert.equal(await first, firstResult);
  assert.equal(await second, secondResult);
  assert.deepEqual(calls, [firstOptions, secondOptions]);
  assert.equal(await exportQueueRef.current, undefined);
});

test('截图失败向调用方报错，但不阻塞已排队或后续新增任务', async () => {
  const firstStarted = deferred();
  const firstFinished = deferred();
  const failure = new Error('模拟原生截图失败');
  const calls = [];
  const result = { renderedPreviewUri: 'latest-preview', printImg1Uri: 'latest-print' };
  const { capture, exportQueueRef } = loadQueue(async (options) => {
    calls.push(options?.traceSource);
    if (options?.traceSource === 'submit') {
      firstStarted.resolve();
      return firstFinished.promise;
    }
    return result;
  });
  const first = capture({ traceSource: 'submit' });
  // 拒绝发生前注册断言，避免测试自身产生未处理的 rejection。
  const rejected = assert.rejects(first, (error) => error === failure);
  const second = capture({ traceSource: 'save' });
  await firstStarted.promise;
  assert.deepEqual(calls, ['submit']);
  firstFinished.reject(failure);
  await rejected;
  assert.equal(await second, result);
  assert.equal(await capture({ traceSource: 'preview' }), result);
  assert.deepEqual(calls, ['submit', 'save', 'preview']);
  assert.equal(await exportQueueRef.current, undefined);
});
