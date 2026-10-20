import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

// 隔离依赖安装目录，验证补丁不会覆盖未知版本，且安装/严格构建入口可重复运行。
test('SVG 补丁固定依赖版本，可重复应用；缺依赖/未知版本在严格模式阻断构建', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'keaiji-svg-patch-'));
  try {
    mkdirSync(path.join(root, 'scripts'));
    copyFileSync(new URL('./patch-react-native-svg.js', import.meta.url), path.join(root, 'scripts', 'patch-react-native-svg.js'));
    const patched = path.join(root, 'patches/react-native-svg+15.12.1');
    const pkg = path.join(root, 'node_modules/react-native-svg');
    const native = path.join(pkg, 'android/src/main/java/com/horcrux/svg');
    mkdirSync(patched, { recursive: true }); mkdirSync(native, { recursive: true });
    writeFileSync(path.join(patched, 'ImageView.java'), 'expected patch');
    writeFileSync(path.join(native, 'ImageView.java'), 'upstream');
    const run = () => spawnSync(process.execPath, [path.join(root, 'scripts/patch-react-native-svg.js'), '--strict']);
    assert.notEqual(run().status, 0);
    writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ version: '15.12.1' }));
    assert.equal(run().status, 0); assert.equal(run().status, 0);
    assert.equal(readFileSync(path.join(native, 'ImageView.java'), 'utf8'), 'expected patch');
    writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ version: '16.0.0' }));
    writeFileSync(path.join(native, 'ImageView.java'), 'new upstream');
    assert.notEqual(run().status, 0);
    assert.equal(readFileSync(path.join(native, 'ImageView.java'), 'utf8'), 'new upstream');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
