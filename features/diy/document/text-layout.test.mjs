import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const module = { exports: {} };
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, {
    module,
    exports: module.exports,
    require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error('未提供依赖：' + name);
    },
  });
  return module.exports;
}

const constants = load('./constants.ts');
const { createDiyTextLayout, getDiyTextLayout, limitDiyTextLength } = load('./text-layout.ts', { './constants': constants });

test('字符限制按用户感知字符计数且不拆分 Emoji', () => {
  assert.equal(limitDiyTextLength('a'.repeat(101)).length, 100);
  assert.equal(limitDiyTextLength('😀'.repeat(101)), '😀'.repeat(100));
  assert.equal(limitDiyTextLength('😀'.repeat(99) + 'x'), '😀'.repeat(99) + 'x');
});

test('中文长文本按画布宽度自动换行', () => {
  const layout = createDiyTextLayout({ text: '刻爱记手机壳文字排版测试', fontSize: 24 });
  assert.ok(layout.width <= constants.DIY_CANVAS_WIDTH);
  assert.equal(layout.height, Math.ceil(24 * constants.DIY_TEXT_LINE_HEIGHT_RATIO * layout.lines.length));
  assert.ok(layout.lines.length >= 2);
});

test('英文连续文本按字符断行，普通英文保留空格语义', () => {
  const longWord = 'internationalization'.repeat(10);
  const layout = createDiyTextLayout({ text: longWord, fontSize: 24 });
  assert.ok(layout.lines.every((line) => line.length > 0));
  assert.ok(layout.lines.length > 1);

  const english = createDiyTextLayout({ text: 'keaiji diy editor text layout', fontSize: 20 });
  assert.ok(english.lines.join(' ').includes('keaiji'));
});

test('手动换行与连续空行保留', () => {
  const layout = createDiyTextLayout({ text: '第一行\n\n第三行', fontSize: 24 });
  assert.deepEqual([...layout.lines], ['第一行', '', '第三行']);
  assert.equal(layout.height, Math.ceil(24 * constants.DIY_TEXT_LINE_HEIGHT_RATIO * 3));
});

test('截图中的数字中文混排及带空格长英文始终受宽度约束且不丢字符', () => {
  for (const text of ['72378837377:737377737 二二二二特特特特点\n击了服了服了', 'ABC123'.repeat(8) + ' 中文混排', 'word ' + 'internationalization'.repeat(3), '😀😀😀😀😀😀😀']) {
    for (const maxWidth of [100, constants.DIY_CANVAS_WIDTH]) {
      const layout = createDiyTextLayout({ text, fontSize: 24, maxWidth });
      assert.ok(layout.width <= maxWidth);
      assert.equal(layout.lines.join(''), text.replace(/\r?\n/g, ''));
      // 单独测量每行，防止仅钳制外框而让实际内容仍超宽。
      for (const line of layout.lines) {
        const measured = createDiyTextLayout({ text: line, fontSize: 24, maxWidth: 10000 });
        assert.ok(measured.width <= maxWidth, line);
      }
    }
  }
});

test('固定宽度布局沿用元素宽度，旧草稿无布局时即时推导', () => {
  const base = {
    type: 'text',
    text: '刻爱记刻爱记刻爱记刻爱记',
    fontSize: 24,
    transform: { x: 0, y: 0, width: 100, height: 60 },
    boxMode: 'fixed',
  };
  const fixed = getDiyTextLayout(base);
  assert.equal(fixed.width, 100);
  assert.equal(fixed.height, 60);
  assert.ok(fixed.lines.length > 1);

  const persisted = getDiyTextLayout({ ...base, layoutLines: ['一', '二'], transform: { ...base.transform, height: 72 } });
  assert.deepEqual(persisted.lines, ['一', '二']);
  assert.equal(persisted.height, 72);
});

test('旧草稿中的 Emoji 长行会在渲染时重新分行', () => {
  const base = { type: 'text', text: '中文💪💪💪💪', fontSize: 24, transform: { x: 0, y: 0, width: 100, height: 60 }, boxMode: 'fixed' };
  const reflowed = getDiyTextLayout({ ...base, layoutLines: [base.text] });
  assert.ok(reflowed.lines.length > 1);
  assert.equal(reflowed.width, 100);
});
