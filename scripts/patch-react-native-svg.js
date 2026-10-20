#!/usr/bin/env node
// 15.12.1 Android 仅异步取图发送 onLoad，缓存副本缺回调；逐节点主动准备缓存/离屏资源并回调，JS 再跨两帧提交。
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const packageRoot = path.join(root, 'node_modules', 'react-native-svg');
const source = path.join(root, 'patches', 'react-native-svg+15.12.1', 'ImageView.java');
const target = path.join(packageRoot, 'android', 'src', 'main', 'java', 'com', 'horcrux', 'svg', 'ImageView.java');
const strict = process.argv.includes('--strict');
try {
  const version = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).version;
  if (version !== '15.12.1') throw new Error('Unsupported react-native-svg version: ' + version + '; review the image-load patch before upgrading.');
  const next = fs.readFileSync(source, 'utf8');
  const current = fs.readFileSync(target, 'utf8');
  if (next !== current) fs.writeFileSync(target, next);
  console.log('[patch-react-native-svg] Android per-node image readiness patch applied.');
} catch (error) {
  console.warn('[patch-react-native-svg] ' + error.message);
  if (strict) process.exit(1);
}
