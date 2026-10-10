import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** 迁移期对照函数体，忽略注释/缩进；不代替设备 UI 与事件验收。 */
function panelTokens(text, name) {
  const source = ts.createSourceFile('panel.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const panel = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(panel?.body);
  // AST 打印能正确处理 JSX 中的模板字符串，避免普通扫描器将后续注释吞入字符串。
  return ts.createPrinter({ removeComments: true }).printNode(ts.EmitHint.Unspecified, panel.body, source);
}

test('图层面板布局、边界动作、缩略图与事件顺序原样迁移', () => {
  assert.deepEqual(
    panelTokens(read('./layers-panel.tsx'), 'DiyWorkspaceLayersPanel'),
    panelTokens(read('../../../../../diy-editor/panels/diy-editor-panels.tsx'), 'DiyLayersPanel'),
  );
});

test('S4 图层面板已迁入 workspace，并保留旧操作契约', () => {
  const source = read('./layers-panel.tsx');
  const workspace = read('../index.tsx');

  assert.match(source, /export function DiyWorkspaceLayersPanel/);
  assert.match(source, /onSelectLayer/);
  assert.match(source, /onBringLayerToFront/);
  assert.match(source, /onSendLayerToBack/);
  assert.match(source, /onDeleteLayer/);
  assert.match(source, /暂无图层/);
  assert.match(source, /置顶层/);
  assert.match(source, /置底层/);
  assert.match(source, /删除图层/);
  assert.match(workspace, /from ['"]\.\/components\/layers-panel['"]/);
  assert.match(workspace, /<DiyWorkspaceLayersPanel/);
  assert.doesNotMatch(workspace, /<DiyLayersPanel/);
});
