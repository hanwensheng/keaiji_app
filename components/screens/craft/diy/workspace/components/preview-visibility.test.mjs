import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

for (const filename of ['workspace-overview.tsx', 'fine-editor-header.tsx']) {
  test(`${filename} 无模型隐藏 360 入口，有模型保留入口`, () => {
    const source = readFileSync(new URL(filename, import.meta.url), 'utf8');
    const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let button;
    function visit(node) {
      if (ts.isJsxElement(node) && node.openingElement.attributes.properties.some(attribute =>
        ts.isJsxAttribute(attribute) && attribute.name.getText(ast) === 'accessibilityLabel' &&
        attribute.initializer?.text === '360°View')) button = node;
      ts.forEachChild(node, visit);
    }
    visit(ast);
    assert.ok(button, '正式组件包含预览按钮');
    const gate = button.parent;
    assert.ok(ts.isConditionalExpression(gate), '按钮必须由条件控制是否渲染');
    for (const uri of [undefined, '', '  ', 'https://example.com/model.glb']) {
      const condition = runInNewContext(gate.condition.getText(ast), {
        draft: { product: { caseModelGlbUri: uri } }, canSwitchColorVariant: false,
      });
      const branch = condition ? gate.whenTrue : gate.whenFalse;
      assert.equal(branch === button, Boolean(uri?.trim()), `模型字段 ${JSON.stringify(uri)}`);
    }
  });
}
