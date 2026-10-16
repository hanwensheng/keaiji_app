import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const parse = (text) => ts.createSourceFile('feature.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** 对照真实函数 AST；只排除移入对应 Hook 的预览派生与新增返回字段。 */
function normalizedFunctions(text) {
  const source = parse(text);
  const printer = ts.createPrinter({ removeComments: true });
  return source.statements.filter(ts.isFunctionDeclaration).map((node) => {
    const result = ts.transform(node, [(context) => {
      const visit = (child) => {
        if (ts.isVariableStatement(child) && child.declarationList.declarations.some((declaration) =>
          ['outlinePreview', 'textColorPreview', 'textStylePreview'].includes(declaration.name.getText(source)))) return undefined;
        if (ts.isObjectLiteralExpression(child)) {
          return ts.factory.updateObjectLiteralExpression(child, child.properties.filter((property) =>
            !ts.isShorthandPropertyAssignment(property) || !['outlinePreview', 'textColorPreview', 'textStylePreview'].includes(property.name.text)));
        }
        return ts.visitEachChild(child, visit, context);
      };
      return (root) => ts.visitNode(root, visit);
    }]);
    const printed = printer.printNode(ts.EmitHint.Unspecified, result.transformed[0], source);
    result.dispose();
    return printed;
  });
}

for (const file of [
  'text/use-text-editor.ts', 'text/text-font-editor-sheet.tsx',
  'text/text-color-editor-sheet.tsx', 'text/text-keyboard-input.tsx',
  'outline/use-image-outline-editor.ts', 'outline/image-outline-editor-sheet.tsx',
  'cutout/use-selected-image-cutout.ts', 'cutout/selected-image-cutout-dialog.tsx',
]) {
  // 文字输入 Hook 有明确的焦点/失焦修复，改用下方行为断言，不再把新增行为误判为迁移差异。
  if (file === 'text/text-keyboard-input.tsx') continue;
  test('S5 保留原函数/事件/UI：' + file, () => {
    assert.deepEqual(normalizedFunctions(read('./' + file)), normalizedFunctions(read('../../diy-editor-workspace/' + file)));
  });
}

test('文字输入只在显式请求时聚焦，并在失焦时通知工作区', () => {
  const source = read('./text/text-keyboard-input.tsx');
  assert.match(source, /const elementId = element\?\.id/);
  assert.match(source, /if \(!elementId \|\| requestVersion === 0 \|\| disabled\)/);
  assert.match(source, /onBlur=\{\(\) => \{/);
  assert.match(source, /onKeyboardVisibilityChange\(false\)/);
});

test('新工作区不再依赖旧文字/描边/抠图操作目录', () => {
  for (const file of ['./index.tsx', './index.logic.ts']) {
    assert.doesNotMatch(read(file), new RegExp('diy-editor-workspace/(text|outline|cutout)'));
  }
  assert.match(read('./index.api.ts'), /listRemoteDiyFonts/);
  assert.ok(read('./index.tsx').includes('cutout/selected-image-cutout-dialog'));
});
