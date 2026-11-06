#!/usr/bin/env node
/* Local, interactive assistance for first-time Android store submissions. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const readline = require('node:readline/promises');

const ROOT = path.resolve(__dirname, '..');
const STORES = {
  huawei: { name: '华为', domains: ['huawei.com'], url: 'https://appgalleryconnect.huawei.com/' },
  xiaomi: { name: '小米', domains: ['mi.com', 'xiaomi.com'], url: 'https://dev.mi.com/console/' },
  oppo: { name: 'OPPO', domains: ['oppo.com', 'oppomobile.com'], url: 'https://open.oppomobile.com/' },
  vivo: { name: 'vivo', domains: ['vivo.com', 'vivo.com.cn'], url: 'https://dev.vivo.com.cn/' },
  honor: { name: '荣耀', domains: ['honor.com'], url: 'https://developer.honor.com/' },
  yingyongbao: { name: '应用宝', domains: ['tencent.com', 'qq.com'], url: 'https://open.tencent.com/' },
};
const TEXT_FIELDS = {
  appName: ['应用名称', '应用名'],
  description: ['应用介绍', '应用描述', '产品介绍'],
  updateNotes: ['更新说明', '版本更新说明', '更新内容'],
  privacyUrl: ['隐私政策链接', '隐私政策URL', '隐私政策地址'],
};
const FILE_FIELDS = {
  apk: ['安装包', 'APK', '应用安装包', '上传安装包'],
  icon: ['应用图标', '图标'],
  screenshots: ['应用截图', '截图', '手机截图'],
};

function parseArgs(args) {
  const result = { config: path.join(ROOT, '.expo/android-store/config.json'), apk: null, store: null, check: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--check') { result.check = true; continue; }
    if (['--config', '--apk', '--store'].includes(arg) && args[i + 1] && !args[i + 1].startsWith('--')) {
      result[arg.slice(2)] = args[++i];
      continue;
    }
    throw new Error(`无法识别参数或缺少参数值：${arg}`);
  }
  if (result.store && !STORES[result.store]) throw new Error(`未知平台：${result.store}；可选 ${Object.keys(STORES).join(', ')}`);
  return result;
}

function loadConfig(configPath, apkOverride) {
  const fullPath = path.resolve(configPath);
  let config;
  try { config = JSON.parse(fs.readFileSync(fullPath, 'utf8')); }
  catch (error) { throw new Error(`无法读取配置 ${fullPath}：${error.message}`); }
  const base = path.dirname(fullPath);
  const resolveFile = (value) => typeof value === 'string' && value.trim() ? path.resolve(base, value) : '';
  const errors = [];
  const common = config.common || {};
  const chosen = config.stores || {};
  const stores = {};
  for (const [id, store] of Object.entries(STORES)) {
    const override = chosen[id] || {};
    const data = { ...common, ...override };
    for (const key of ['appName', 'description', 'privacyUrl']) {
      if (typeof data[key] !== 'string' || !data[key].trim()) errors.push(`${store.name}: 缺少 ${key}`);
    }
    if (data.privacyUrl) {
      try { if (!['http:', 'https:'].includes(new URL(data.privacyUrl).protocol)) throw new Error(); }
      catch { errors.push(`${store.name}: privacyUrl 必须是 http 或 https 地址`); }
    }
    const files = {
      apk: apkOverride ? path.resolve(apkOverride) : resolveFile(data.apk || path.join(ROOT, 'android/app/build/outputs/apk/release/app-release.apk')),
      icon: resolveFile(data.icon),
      screenshots: Array.isArray(data.screenshots) ? data.screenshots.map(resolveFile) : [],
    };
    if (!files.screenshots.length) errors.push(`${store.name}: 缺少 screenshots`);
    for (const [key, values] of Object.entries(files)) {
      for (const file of Array.isArray(values) ? values : [values]) {
        if (!file && key === 'icon') continue;
        try { if (!file || !fs.statSync(file).isFile()) throw new Error(); }
        catch { errors.push(`${store.name}: ${key} 文件不存在：${file || '(空)'}`); }
      }
    }
    stores[id] = { ...data, ...files };
  }
  return { stores, errors };
}

function inspectApk(apk) {
  const roots = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, path.join(os.homedir(), 'Library/Android/sdk'), path.join(os.homedir(), 'Android/Sdk')].filter(Boolean);
  for (const root of roots) {
    const dir = path.join(root, 'build-tools');
    let versions;
    try { versions = fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })); } catch { continue; }
    for (const version of versions) {
      const aapt = path.join(dir, version, process.platform === 'win32' ? 'aapt.exe' : 'aapt');
      const result = spawnSync(aapt, ['dump', 'badging', apk], { encoding: 'utf8' });
      if (result.status === 0) {
        const line = result.stdout.split('\n').find((item) => item.startsWith('package: '));
        if (line) return line;
      }
    }
  }
  return null;
}

async function uniqueLocator(page, labels, selector) {
  const found = [];
  for (const frame of [page.mainFrame()]) {
    for (const label of labels) {
      const candidates = [frame.getByLabel(label, { exact: true }), frame.getByPlaceholder(label, { exact: true })];
      for (const candidate of candidates) {
        const n = await candidate.count();
        for (let i = 0; i < n; i++) {
          const item = candidate.nth(i);
          if (await item.evaluate((el, sel) => el.matches(sel), selector).catch(() => false)) found.push(item);
        }
      }
    }
  }
  // The same control may be discoverable by more than one label or strategy.
  const unique = [];
  for (const item of found) {
    const handle = await item.elementHandle();
    let duplicate = false;
    for (const prior of unique) {
      if (await handle.evaluate((el, other) => el === other, prior.handle).catch(() => false)) { duplicate = true; break; }
    }
    if (!duplicate) unique.push({ item, handle });
  }
  return unique.length === 1 ? unique[0].item : null;
}

function storePage(browser, store) {
  const pages = browser.pages();
  const page = pages[pages.length - 1];
  let hostname;
  try { hostname = new URL(page.url()).hostname.toLowerCase(); } catch { throw new Error('当前页面地址无效，请先打开对应平台页面'); }
  if (!store.domains.some((domain) => hostname === domain || hostname.endsWith('.' + domain))) {
    throw new Error('当前页面 ' + hostname + ' 不属于 ' + store.name + ' 平台，请切换到平台页面');
  }
  return page;
}

async function fillFields(page, data) {
  const results = [];
  for (const [key, labels] of Object.entries(TEXT_FIELDS)) {
    if (!data[key]) continue;
    const input = await uniqueLocator(page, labels, 'input:not([type]), input[type="text"], input[type="url"], textarea');
    if (!input || !await input.isVisible() || !await input.isEditable()) { results.push(`${key}: 未找到唯一可编辑字段，请手动填写`); continue; }
    if (await input.inputValue()) { results.push(`${key}: 已有内容，保留原值`); continue; }
    try { await input.fill(data[key]); results.push(`${key}: 已填写，请核对`); }
    catch { results.push(`${key}: 填写失败，请手动填写`); }
  }
  return results;
}

async function uploadFile(page, data, key) {
  if (!FILE_FIELDS[key]) return '未知文件类型，可用：apk、icon、screenshots';
  const files = Array.isArray(data[key]) ? data[key] : [data[key]].filter(Boolean);
  if (!files.length) return `${key}: 配置中没有文件`;
  const input = await uniqueLocator(page, FILE_FIELDS[key], 'input[type="file"]');
  if (!input) return `${key}: 未找到唯一文件输入框，请在网页手动上传：${files.join(', ')}`;
  if (files.length > 1 && !await input.evaluate((el) => el.multiple)) return `${key}: 页面不支持批量选择，请手动逐张上传：${files.join(', ')}`;
  try { await input.setInputFiles(files); return `${key}: 已选择文件，请在网页核对上传结果`; }
  catch (error) { return `${key}: 文件选择失败，请手动上传（${error.message.split('\n')[0]}）`; }
}

function printHelp() {
  console.log(`安卓应用商店上架助手

用法：node scripts/android-store-upload.js [--config 文件] [--apk 文件] [--store 平台] [--check]
平台：${Object.keys(STORES).join(', ')}
默认配置：.expo/android-store/config.json
--check 只检查配置和 APK，不启动浏览器。
网页内手动登录并进入资料页面后，在终端输入 fill 或 upload apk/icon/screenshots。
工具不会点击创建应用、提交审核或发布。`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return printHelp();
  const loaded = loadConfig(opts.config, opts.apk);
  const ids = opts.store ? [opts.store] : Object.keys(STORES);
  const errors = loaded.errors.filter((error) => ids.some((id) => error.startsWith(`${STORES[id].name}:`)));
  if (errors.length) throw new Error(`资料检查未通过：\n- ${errors.join('\n- ')}`);
  for (const id of ids) {
    const apk = loaded.stores[id].apk;
    console.log(`\n${STORES[id].name} APK: ${apk}`);
    console.log(inspectApk(apk) || '无法读取 APK 包名和版本：请检查 Android SDK 的 aapt 和 APK 文件');
  }
  if (opts.check) return;
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('交互模式需要在终端中运行');
  const { chromium } = require('playwright');
  const browser = await chromium.launchPersistentContext(path.join(ROOT, '.expo/android-store/browser-profile'), { channel: 'chrome', headless: false });
  let page = browser.pages()[0] || await browser.newPage();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const status = {};
  const progressPath = path.join(ROOT, '.expo/android-store/progress.json');
  try { Object.assign(status, JSON.parse(fs.readFileSync(progressPath, 'utf8'))); } catch {}
  try {
    for (const id of ids) {
      const store = STORES[id];
      const data = loaded.stores[id];
      console.log('上次记录：' + (status[id] || '未处理'));
      console.log(`\n=== ${store.name} ===\n请在浏览器登录，手动进入应用创建或资料填写页面。`);
      page = browser.pages().at(-1) || await browser.newPage();
      try { await page.goto(store.url, { waitUntil: 'domcontentloaded', timeout: 30000 }); }
      catch { console.log(`打开入口失败，请在浏览器手动访问 ${store.url}`); }
      console.log('命令：fill | upload apk | upload icon | upload screenshots | paths | done | skip | quit');
      while (true) {
        const command = (await rl.question(`${store.name}> `)).trim();
        if (command === 'fill' || command.startsWith('upload ')) {
          try {
            const target = storePage(browser, store);
            if (command === 'fill') console.log((await fillFields(target, data)).join('\n'));
            else console.log(await uploadFile(target, data, command.slice(7).trim()));
          } catch (error) { console.log('操作未完成：' + error.message); }
        }
        else if (command === 'paths') console.log(`APK: ${data.apk}\n图标: ${data.icon || '未配置'}\n截图: ${data.screenshots.join(', ')}`);
        else if (command === 'done' || command === 'skip') { status[id] = command === 'done' ? '用户标记资料已处理，待核对提交' : '跳过，待处理'; fs.mkdirSync(path.dirname(progressPath), { recursive: true }); fs.writeFileSync(progressPath, JSON.stringify(status, null, 2) + '\n'); break; }
        else if (command === 'quit') return;
        else console.log('请输入列出的命令；done 表示资料已处理，不代表已提交审核。');
      }
    }
  } finally {
    console.log('\n本次处理结果（未自动提交审核）：');
    for (const id of ids) console.log(`${STORES[id].name}: ${status[id] || '未处理'}`);
    rl.close();
    await browser.close();
  }
}

if (require.main === module) main().catch((error) => { console.error(`上架助手：${error.message}`); process.exitCode = 1; });
module.exports = { STORES, parseArgs, loadConfig, inspectApk, fillFields, uploadFile };
