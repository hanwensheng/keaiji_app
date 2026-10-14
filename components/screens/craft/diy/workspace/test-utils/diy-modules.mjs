import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

/** 加载实际纯领域模块；不替换快照、导出计划、尺寸上限或纹理映射算法。 */
export function loadDiyModule(specifier, parent = path.join(process.cwd(), 'entry.ts'), cache = new Map()) {
  let filename = specifier.startsWith('@/') ? path.join(process.cwd(), specifier.slice(2)) : path.resolve(path.dirname(parent), specifier);
  if (!path.extname(filename)) filename += '.ts';
  if (cache.has(filename)) return cache.get(filename);
  const exports = {};
  cache.set(filename, exports);
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(code, { exports, require: name => loadDiyModule(name, filename, cache) });
  return exports;
}
