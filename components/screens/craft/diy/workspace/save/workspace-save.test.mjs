import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

/** 执行完整生产 Hook，仅替换 React、时钟和截图/持久化边界。
 * 不模拟原生截图、React 挂载卸载或真实设备保存。 */
function loadModule(path, require, extra = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require, ...extra });
  return exports;
}

const images = { renderedPreviewUri: 'preview', previewBackgroundTextureUri: 'background', previewForegroundTextureUri: 'foreground' };
const draft = { id: 'saved-draft', exports: { ...images } };

function setup({ platform = 'ios', isDualMode = false, capture, save } = {}) {
  // 平台重试次数和截图格式来自实际导出模块，不在测试中复制配置公式。
  const exportModule = loadModule('../export/use-diy-export.ts', (name) =>
    name === 'react-native' ? { Platform: { OS: platform } } : {});
  const refs = [];
  const states = [];
  const timers = [];
  const retries = [];
  const captures = [];
  const released = [];
  const saves = [];
  let refCursor = 0;
  let stateCursor = 0;
  let now = 0;
  let timerListener;
  const react = {
    useEffect: () => {},
    useCallback: (callback) => callback,
    useRef: (initial) => refs[refCursor++] ?? (refs[refCursor - 1] = { current: initial }),
    useState: (initial) => {
      const index = stateCursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (value) => { states[index] = value; }];
    },
  };
  const { useWorkspaceSave: runHook } = loadModule('./use-workspace-save.ts', (name) => {
    if (name === 'react') return react;
    if (name === 'react-native') return { AppState: { addEventListener: () => ({ remove() {} }) } };
    if (name === '@/features/diy/export/temporary-files') return { releaseDiyTemporaryExportFiles: uris => released.push(...uris.filter(Boolean)) };
    if (name === '@/api') return { debugLog: () => {} };
    if (name === '../export/use-diy-export') return {
      ...exportModule,
      waitBeforeExportRetry: async (attempt) => { retries.push(attempt); },
    };
    throw new Error(`未声明的测试依赖：${name}`);
  }, {
    Date: { now: () => now },
    setTimeout: (callback, delay) => {
      timers.push({ callback, delay });
      timerListener?.();
      timerListener = undefined;
    },
  });
  const render = () => {
    refCursor = stateCursor = 0;
    return runHook({
      isDualMode,
      captureDraftPreviewImages: async (options) => {
        captures.push(options);
        return capture ? capture(options, captures.length) : images;
      },
      saveNow: async (options) => {
        saves.push(options);
        return save ? save(options) : draft;
      },
    });
  };
  return {
    render, captures, saves, released, retries, timers,
    waitForTimer: () => timers.length ? Promise.resolve() : new Promise((resolve) => { timerListener = resolve; }),
    advance: () => {
      const timer = timers.shift();
      assert.ok(timer, '必须存在待执行的最小反馈计时器');
      now += timer.delay;
      timer.callback();
    },
  };
}

test('手动保存等待至少一秒，重渲染及等待期间重复点击不重复截图，结束后释放锁', async () => {
  const h = setup();
  const first = h.render().handleSave();
  await h.waitForTimer();
  assert.equal(h.render().manualSaveLoading, true);
  assert.equal(h.timers[0].delay, 1000);
  assert.equal(await h.render().handleSave(), undefined);
  assert.equal(h.captures.length, 1);
  h.advance();
  assert.equal(await first, draft);
  assert.equal(h.render().manualSaveLoading, false);
  const second = h.render().handleSave();
  await h.waitForTimer();
  h.advance();
  assert.equal(await second, draft);
  assert.equal(h.captures.length, 2);
});

test('截图尚未完成时手动重复点击已被锁住，截图异常最终释放锁', async () => {
  let rejectCapture;
  const pending = new Promise((_, reject) => { rejectCapture = reject; });
  const h = setup({ capture: () => pending });
  const first = h.render().handleSave();
  assert.equal(await h.render().handleSave(), undefined);
  assert.equal(h.captures.length, 1);
  rejectCapture(new Error('原生截图失败'));
  await h.waitForTimer();
  h.advance();
  assert.equal(await first, null);
  assert.equal(h.render().manualSaveLoading, false);
  assert.equal(h.saves.length, 0);
});

test('无 loading 保存不受手动锁限制，也不产生最小反馈计时器', async () => {
  const h = setup();
  const manual = h.render().handleSave();
  await h.waitForTimer();
  assert.equal(await h.render().handleSave({ showLoading: false }), draft);
  assert.equal(h.captures.length, 2);
  assert.equal(h.timers.length, 1);
  assert.equal(h.render().manualSaveLoading, true);
  h.advance();
  await manual;
  assert.equal(await h.render().handleSave({ showLoading: false }), draft);
  assert.equal(h.timers.length, 0);
});

for (const [platform, attempts] of [['android', 3], ['ios', 2], ['web', 2]]) {
  test(`${platform} 截图重试耗尽后不持久化，返回 null`, async () => {
    const h = setup({ platform, capture: async () => { throw new Error('截图失败'); } });
    assert.equal(await h.render().handleSave({ showLoading: false }), null);
    assert.equal(h.captures.length, attempts);
    assert.deepEqual(h.retries, Array.from({ length: attempts - 1 }, (_, index) => index + 1));
    assert.ok(h.captures.every((options) => typeof options.isCancelled === 'function'));
    assert.equal(h.saves.length, 0);
    assert.equal(h.timers.length, 0);
  });
}

test('暂时失败重试成功后只保存一次，完整传递截图字段及草稿结果', async () => {
  const h = setup({ isDualMode: true, capture: async (_, attempt) => {
    if (attempt === 1) throw new Error('暂时失败');
    return images;
  } });
  assert.equal(await h.render().handleSave({ showLoading: false }), draft);
  assert.deepEqual(h.retries, [1]);
  assert.equal(h.saves.length, 1);
  assert.equal(JSON.stringify(h.saves[0]), JSON.stringify(images));
});

test('存储失败也等待最小时长并释放手动锁，后续保存可成功', async () => {
  let fail = true;
  const h = setup({ save: async () => { if (fail) throw new Error('存储失败'); return draft; } });
  const failed = h.render().handleSave();
  await h.waitForTimer();
  assert.equal(await h.render().handleSave(), undefined);
  h.advance();
  assert.equal(await failed, null);
  assert.equal(h.render().manualSaveLoading, false);
  fail = false;
  assert.equal(await h.render().handleSave({ showLoading: false }), draft);
});

test('空截图、空草稿与必需成图缺失均返回 null，不回退旧结果', async () => {
  const emptyCapture = setup({ capture: async () => undefined });
  assert.equal(await emptyCapture.render().handleSave({ showLoading: false }), null);
  assert.equal(emptyCapture.saves.length, 0);
  for (const result of [null, { ...draft, exports: { ...images, renderedPreviewUri: undefined } }, { ...draft, exports: { ...images, previewForegroundTextureUri: undefined } }]) {
    const h = setup({ save: async () => result });
    assert.equal(await h.render().handleSave({ showLoading: false }), null);
  }
});

test('普通保存不要求印刷图：单层要求前景展示纹理，双层还要求背景纹理', async () => {
  const singleDraft = { ...draft, exports: { ...images, previewBackgroundTextureUri: undefined } };
  const single = setup({ save: async () => singleDraft });
  assert.equal(await single.render().handleSave({ showLoading: false }), singleDraft);
  const dual = setup({ isDualMode: true, save: async () => singleDraft });
  assert.equal(await dual.render().handleSave({ showLoading: false }), null);
});

for (const failure of [false, true]) test('保存' + (failure ? '失败' : '成功') + '后释放本次临时展示图，持久化完成前不释放', async () => {
  let h;
  h = setup({ save: async () => {
    assert.equal(h.released.length, 0);
    if (failure) throw new Error('save failed');
    return draft;
  } });
  await h.render().handleSave({ showLoading: false });
  assert.deepEqual(h.released, ['preview', 'background', 'foreground']);
});
