#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const source = path.join(root, 'patches', 'react-native-ali-auth-modern+0.2.11', 'AliAuthModernModule.kt');
const target = path.join(
  root,
  'node_modules',
  'react-native-ali-auth-modern',
  'android',
  'src',
  'main',
  'java',
  'com',
  'aliauthmodern',
  'AliAuthModernModule.kt'
);

if (!fs.existsSync(source)) {
  console.warn(`[patch-ali-auth-modern] Patch source not found: ${source}`);
  process.exit(0);
}

if (!fs.existsSync(target)) {
  console.warn(`[patch-ali-auth-modern] Target module not found: ${target}`);
  process.exit(0);
}

const next = fs.readFileSync(source, 'utf8');
const current = fs.readFileSync(target, 'utf8');

if (current === next) {
  console.log('[patch-ali-auth-modern] AliAuthModern native patch already applied.');
  process.exit(0);
}

fs.writeFileSync(target, next);
console.log('[patch-ali-auth-modern] AliAuthModern native patch applied.');
