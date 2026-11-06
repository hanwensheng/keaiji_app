const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { parseArgs, loadConfig, fillFields, uploadFile } = require('./android-store-upload');

test('config uses per-store overrides and resolves paths relative to config', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-upload-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'app.apk'), 'apk');
  fs.writeFileSync(path.join(dir, 'screen.png'), 'screen');
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ common: { apk: 'app.apk', appName: 'App', description: '介绍', privacyUrl: 'https://example.com', screenshots: ['screen.png'] }, stores: { huawei: { appName: '华为名称' } } }));
  const loaded = loadConfig(file);
  assert.deepEqual(loaded.errors, []);
  assert.equal(loaded.stores.huawei.appName, '华为名称');
  assert.equal(loaded.stores.xiaomi.appName, 'App');
  assert.equal(loaded.stores.huawei.apk, path.join(dir, 'app.apk'));
  assert.throws(() => parseArgs(['--store', 'unknown']), /未知平台/);
  fs.unlinkSync(path.join(dir, 'screen.png'));
  assert.match(loadConfig(file).errors.join('\n'), /screenshots 文件不存在/);
});

test('fills only uniquely labelled empty inputs and selects the matching file', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-upload-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const apk = path.join(dir, 'app.apk');
  fs.writeFileSync(apk, 'apk');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<label>应用名称<input id="name"></label><label>应用介绍<textarea id="description">保留</textarea></label><label>安装包<input id="apk" type="file"></label>');
  const results = await fillFields(page, { appName: '刻爱记', description: '新介绍', privacyUrl: 'https://example.com' });
  assert.equal(await page.locator('#name').inputValue(), '刻爱记');
  assert.equal(await page.locator('#description').inputValue(), '保留');
  assert.match(results.join('\n'), /privacyUrl: 未找到/);
  assert.match(await uploadFile(page, { apk }, 'apk'), /已选择文件/);
  assert.equal(await page.locator('#apk').evaluate((el) => el.files[0].name), 'app.apk');
  await page.setContent('<label>应用名称<input></label><label>应用名称<input></label>');
  assert.match((await fillFields(page, { appName: '不可填写' })).join('\n'), /未找到唯一/);
  assert.deepEqual(await page.locator('input').evaluateAll((els) => els.map((el) => el.value)), ['', '']);
});
