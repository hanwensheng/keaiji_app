/** 删除旧 DIY 领域前的静态依赖门禁；覆盖静态 import/export、动态 import 和 require。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const legacy = path.join(root, 'features', 'diy-editor');
const excluded = new Set(['node_modules', '.git', '.expo', 'docs', 'helloagents', 'ios', 'android', 'dist', 'build', 'tmp']);
const violations = [];
let filesChecked = 0;

function isLegacyImport(specifier, filename) {
  const target = specifier.startsWith('@/')
    ? path.resolve(root, specifier.slice(2))
    : specifier.startsWith('.') ? path.resolve(path.dirname(filename), specifier) : null;
  return target && (target === legacy || target.startsWith(legacy + path.sep));
}

function checkFile(filename) {
  filesChecked++;
  const source = fs.readFileSync(filename, 'utf8');
  const sf = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const inspect = node => {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier = node.moduleSpecifier;
    else if (ts.isCallExpression(node) && (
      node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === 'require')
    )) specifier = node.arguments[0];
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) specifier = node.argument.literal;
    if (specifier && ts.isStringLiteralLike(specifier) && isLegacyImport(specifier.text, filename)) {
      const { line } = sf.getLineAndCharacterOfPosition(specifier.getStart(sf));
      violations.push(path.relative(root, filename) + ':' + (line + 1) + ' → ' + specifier.text);
    }
    ts.forEachChild(node, inspect);
  };
  inspect(sf);
}

function scan(directory) {
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    if (excluded.has(item.name)) continue;
    const filename = path.join(directory, item.name);
    // 旧模块的内部相对依赖随目录一起删除，不属于外部删除阻碍。
    if (filename === legacy) continue;
    if (item.isDirectory()) scan(filename);
    else if (/\.(?:[cm]?js|jsx|tsx?)$/.test(item.name)) checkFile(filename);
  }
}

scan(root);
if (violations.length) {
  console.error('旧 DIY 领域仍有外部引入：\n' + violations.join('\n'));
  process.exitCode = 1;
} else {
  console.log('旧 DIY 领域外部引入检查通过：' + filesChecked + ' 个源文件，0 条引入。');
}
