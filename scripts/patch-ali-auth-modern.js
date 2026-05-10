#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const strict = process.argv.includes('--strict');
const packageRoot = path.join(root, 'node_modules', 'react-native-ali-auth-modern');
const patchRoot = path.join(root, 'patches', 'react-native-ali-auth-modern+0.2.11');

const patches = [
  {
    source: path.join(patchRoot, 'AliAuthModernModule.kt'),
    target: path.join(
      packageRoot,
      'android',
      'src',
      'main',
      'java',
      'com',
      'aliauthmodern',
      'AliAuthModernModule.kt'
    ),
  },
  {
    source: path.join(patchRoot, 'AndroidManifest.xml'),
    target: path.join(packageRoot, 'android', 'src', 'main', 'AndroidManifest.xml'),
  },
  {
    source: path.join(patchRoot, 'AliAuthModern.mm'),
    target: path.join(packageRoot, 'ios', 'AliAuthModern.mm'),
  },
];

let applied = false;
let missing = false;

for (const patch of patches) {
  if (!fs.existsSync(patch.source)) {
    console.warn(`[patch-ali-auth-modern] Patch source not found: ${patch.source}`);
    missing = true;
    continue;
  }

  if (!fs.existsSync(patch.target)) {
    console.warn(`[patch-ali-auth-modern] Target file not found: ${patch.target}`);
    missing = true;
    continue;
  }

  const next = fs.readFileSync(patch.source, 'utf8');
  const current = fs.readFileSync(patch.target, 'utf8');

  if (current === next) {
    continue;
  }

  fs.writeFileSync(patch.target, next);
  applied = true;
  console.log(`[patch-ali-auth-modern] Patched ${path.relative(root, patch.target)}.`);
}

if (!applied && !missing) {
  console.log('[patch-ali-auth-modern] AliAuthModern native patches already applied.');
}

if (strict && missing) {
  console.error('[patch-ali-auth-modern] Missing patch source or target file.');
  process.exit(1);
}
