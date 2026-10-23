/**
 * iOS 硬件标识映射回归：新机型必须能解析成目录里的营销型号。
 */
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

const { resolveIosDeviceMarketingName } = load('./ios-device-identifiers.ts');
const normalize = load('../../utils/normalize-device-model.ts', {
  './android-device-aliases.generated': { GENERATED_ANDROID_DEVICE_ALIASES: {} },
});

test('iPhone 18 系列硬件标识解析为营销型号', () => {
  assert.equal(resolveIosDeviceMarketingName('iPhone19,2'), 'iPhone 18 Pro');
  assert.equal(resolveIosDeviceMarketingName('iPhone19,3'), 'iPhone 18 Pro Max');
  assert.equal(resolveIosDeviceMarketingName('iPhone19,7'), 'iPhone 18 Pro Max');
  assert.equal(resolveIosDeviceMarketingName(' iPhone19,2 '), 'iPhone 18 Pro');
});

test('往期 iPhone 标识保持可解析', () => {
  assert.equal(resolveIosDeviceMarketingName('iPhone18,1'), 'iPhone 17 Pro');
  assert.equal(resolveIosDeviceMarketingName('iPhone18,2'), 'iPhone 17 Pro Max');
  assert.equal(resolveIosDeviceMarketingName('iPhone18,3'), 'iPhone 17');
  assert.equal(resolveIosDeviceMarketingName('iPhone18,4'), 'iPhone Air');
  assert.equal(resolveIosDeviceMarketingName('iPhone17,1'), 'iPhone 16 Pro');
  assert.equal(resolveIosDeviceMarketingName('iPhone17,5'), 'iPhone 16e');
  assert.equal(resolveIosDeviceMarketingName('iPhone16,2'), 'iPhone 15 Pro Max');
});

test('未收录标识与空值不猜测机型', () => {
  assert.equal(resolveIosDeviceMarketingName('iPhone99,9'), null);
  assert.equal(resolveIosDeviceMarketingName('arm64'), null);
  assert.equal(resolveIosDeviceMarketingName(''), null);
  assert.equal(resolveIosDeviceMarketingName(null), null);
});

test('硬件标识经候选名参与目录匹配，不再落到“不支持”', () => {
  const marketingName = resolveIosDeviceMarketingName('iPhone19,2');
  const deviceKeys = normalize.getDeviceModelMatchKeys(marketingName, { brand: 'Apple' });
  const catalogKeys = normalize.getDeviceModelMatchKeys('iPhone 18 Pro', { brand: '苹果' });

  assert.deepEqual([...deviceKeys], [...catalogKeys]);
  assert.equal(
    normalize.resolveDeviceModelDisplayName(['iPhone', marketingName, 'iPhone19,2'], { brand: 'Apple' }),
    'iPhone 18 Pro'
  );
});
