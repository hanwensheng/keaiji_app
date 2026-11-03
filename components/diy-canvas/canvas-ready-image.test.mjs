import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function setup(os) {
  const queries = [], reports = [], cleanups = [];
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  const code = ts.transpileModule(readFileSync(new URL('./canvas-ready-image.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const dependencies = {
    react: { useEffect(callback) { const cleanup = callback(); if (cleanup) cleanups.push(cleanup); } },
    'react/jsx-runtime': { jsx },
    'react-native': { Platform: { OS: os }, Image: Object.assign(() => {}, {
      getSize: (_uri, success) => queries.push(success),
    }) },
    'react-native-svg': { Image: 'SvgImage' },
    './use-canvas-node-readiness': { useCanvasNodeReporter: key => () => reports.push(key) },
  };
  runInNewContext(code, { exports, require: name => dependencies[name] });
  return { ...exports, queries, reports, unmount: () => cleanups.forEach(cleanup => cleanup()) };
}

test('iOS 双层图片分别等待实际节点 onLoad，尺寸元数据不能提前放行截图', () => {
  const h = setup('ios');
  for (const component of ['CanvasReadyImage', 'CanvasReadySvgImage']) {
    const before = h.reports.length;
    const draw = key => h[component]({ nodeKey: key, source: { uri: key }, href: { uri: key } });
    const background = draw('background'), foreground = draw('foreground');
    assert.equal(h.queries.length, 0, 'iOS 不用尺寸查询替代节点加载');
    assert.equal(h.reports.length, before);
    foreground.props.onLoad({});
    assert.deepEqual(h.reports.slice(before), ['foreground'], '前景加载不放行背景');
    background.props.onLoad({});
    assert.deepEqual(h.reports.slice(before), ['foreground', 'background']);
  }
});

test('Android 保留缓存命中时的尺寸补偿，卸载后忽略迟到结果', () => {
  const h = setup('android');
  h.CanvasReadySvgImage({ nodeKey: 'cached', href: { uri: 'cached' } });
  h.queries[0](100, 200);
  assert.deepEqual(h.reports, ['cached']);
  h.CanvasReadyImage({ nodeKey: 'removed', source: { uri: 'removed' } });
  h.unmount();
  h.queries[1](100, 200);
  assert.deepEqual(h.reports, ['cached']);
});
