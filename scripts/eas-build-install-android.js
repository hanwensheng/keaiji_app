#!/usr/bin/env node

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BUILD_ID_PATTERN = /builds\/([0-9a-f-]{36})/i;
const FINAL_STATUSES = new Set(['FINISHED', 'ERRORED', 'CANCELED']);
const LOCAL_PROXY_PORTS = [7897, 7890, 7891, 7892, 7893, 1080, 10808];
const DIRECT_HOSTS = ['storage.googleapis.com', '.googleapis.com'];

function parseArgs(argv) {
  const options = {
    profile: process.env.EAS_PROFILE || 'preview-apk',
    platform: process.env.EAS_PLATFORM || 'android',
    message: process.env.EAS_BUILD_MESSAGE || '',
    outputDir: process.env.EAS_APK_DIR || path.join(process.cwd(), 'tmp', 'eas-builds'),
    packageName: process.env.ANDROID_PACKAGE || '',
    serial: process.env.ANDROID_SERIAL || '',
    expectedMd5: process.env.APK_CERT_MD5 || '348be95fd171ecf545b29b52c241827f',
    pollIntervalSeconds: Number(process.env.EAS_POLL_INTERVAL_SECONDS || 30),
    timeoutMinutes: Number(process.env.EAS_BUILD_TIMEOUT_MINUTES || 90),
    install: true,
    launch: true,
    verifySignature: true,
    clearCache: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];

    if (arg === '--profile' && next) {
      options.profile = next;
      index += 1;
    } else if (arg === '--message' && next) {
      options.message = next;
      index += 1;
    } else if (arg === '--output-dir' && next) {
      options.outputDir = path.resolve(next);
      index += 1;
    } else if (arg === '--package' && next) {
      options.packageName = next;
      index += 1;
    } else if (arg === '--serial' && next) {
      options.serial = next;
      index += 1;
    } else if (arg === '--timeout-minutes' && next) {
      options.timeoutMinutes = Number(next);
      index += 1;
    } else if (arg === '--poll-seconds' && next) {
      options.pollIntervalSeconds = Number(next);
      index += 1;
    } else if (arg === '--no-install') {
      options.install = false;
      options.launch = false;
    } else if (arg === '--no-launch') {
      options.launch = false;
    } else if (arg === '--no-verify-signature') {
      options.verifySignature = false;
    } else if (arg === '--clear-cache') {
      options.clearCache = true;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!Number.isFinite(options.pollIntervalSeconds) || options.pollIntervalSeconds < 5) {
    options.pollIntervalSeconds = 30;
  }

  if (!Number.isFinite(options.timeoutMinutes) || options.timeoutMinutes < 5) {
    options.timeoutMinutes = 90;
  }

  return options;
}

function printHelp() {
  console.log(`
Build an Android APK with EAS, wait for completion, download it, verify it, install it, and launch it.

Usage:
  npm run android:cloud:install
  npm run android:cloud:build
  npm run android:cloud:install -- --profile production-apk --serial <adb-serial>

Environment:
  EAS_PROFILE                 EAS profile, default: preview-apk
  ANDROID_SERIAL              adb device serial
  ANDROID_PACKAGE             Package name, auto-detected when omitted
  APK_CERT_MD5                Expected signing cert MD5
  EAS_APK_DIR                 APK download directory
  EAS_BUILD_TIMEOUT_MINUTES   Poll timeout, default: 90
  EAS_POLL_INTERVAL_SECONDS   Poll interval, default: 30

Flags:
  --profile <name>            EAS profile
  --message <text>            EAS build message
  --output-dir <dir>          APK download directory
  --package <id>              Android package id
  --serial <adb-serial>       adb device serial
  --no-install                Build and download only
  --no-launch                 Install but do not launch
  --no-verify-signature       Skip apksigner check
  --clear-cache               Pass --clear-cache to EAS
`);
}

function log(message) {
  console.log(`[cloud-android] ${message}`);
}

function run(command, args, options = {}) {
  const printable = [command, ...args].join(' ');
  log(`$ ${printable}`);
  const result = childProcess.spawnSync(command, args, {
    cwd: options.cwd || process.cwd(),
    env: options.env || process.env,
    encoding: 'utf8',
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    shell: process.platform === 'win32',
  });

  if (options.capture) {
    if (result.stdout) {
      process.stdout.write(result.stdout);
    }
    if (result.stderr) {
      process.stderr.write(result.stderr);
    }
  }

  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${printable}`);
  }

  return result;
}

function hasProxyEnv(env = process.env) {
  return Boolean(
    env.HTTP_PROXY ||
      env.HTTPS_PROXY ||
      env.http_proxy ||
      env.https_proxy ||
      env.ALL_PROXY ||
      env.all_proxy,
  );
}

function normalizeProxyUrl(proxy) {
  if (!proxy) {
    return '';
  }

  const firstProxy = proxy.split(';')[0]?.replace(/^(https?|socks)=/i, '').trim();
  if (!firstProxy) {
    return '';
  }

  return /^[a-z][a-z0-9+.-]*:\/\//i.test(firstProxy) ? firstProxy : `http://${firstProxy}`;
}

function readWindowsProxyServer() {
  if (process.platform !== 'win32') {
    return '';
  }

  const result = childProcess.spawnSync(
    'reg',
    [
      'query',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
      '/v',
      'ProxyServer',
    ],
    {
      encoding: 'utf8',
      shell: true,
    },
  );

  if (result.status !== 0) {
    return '';
  }

  const match = result.stdout.match(/ProxyServer\s+REG_SZ\s+(.+)/i);
  return normalizeProxyUrl(match?.[1] || '');
}

function isLocalPortListening(port) {
  const result = childProcess.spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `if (Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }`,
    ],
    {
      encoding: 'utf8',
      shell: true,
    },
  );

  return result.status === 0;
}

function detectLocalProxy() {
  const windowsProxy = readWindowsProxyServer();
  if (windowsProxy) {
    return windowsProxy;
  }

  if (process.platform !== 'win32') {
    return '';
  }

  const port = LOCAL_PROXY_PORTS.find(isLocalPortListening);
  return port ? `http://127.0.0.1:${port}` : '';
}

function createToolEnv() {
  const env = { ...process.env };
  const sdkDir = findAndroidSdkDir();
  const javaHome = findJavaHome();
  const proxy = normalizeProxyUrl(env.HTTPS_PROXY || env.HTTP_PROXY || env.https_proxy || env.http_proxy || env.ALL_PROXY || env.all_proxy) || detectLocalProxy();

  if (!hasProxyEnv(env) && proxy) {
    log(`Proxy: ${proxy}`);
  }

  if (proxy) {
    env.HTTP_PROXY = env.HTTP_PROXY || proxy;
    env.HTTPS_PROXY = env.HTTPS_PROXY || proxy;
    env.http_proxy = env.http_proxy || proxy;
    env.https_proxy = env.https_proxy || proxy;
    env.ALL_PROXY = env.ALL_PROXY || proxy;
    env.all_proxy = env.all_proxy || proxy;
  }

  const noProxy = new Set(
    [env.NO_PROXY, env.no_proxy]
      .filter(Boolean)
      .flatMap((value) => value.split(',').map((part) => part.trim()).filter(Boolean)),
  );
  DIRECT_HOSTS.forEach((host) => noProxy.add(host));
  env.NO_PROXY = Array.from(noProxy).join(',');
  env.no_proxy = env.NO_PROXY;

  if (sdkDir) {
    env.ANDROID_HOME = env.ANDROID_HOME || sdkDir;
    env.ANDROID_SDK_ROOT = env.ANDROID_SDK_ROOT || sdkDir;
    appendPath(env, [
      path.join(sdkDir, 'platform-tools'),
      path.join(sdkDir, 'cmdline-tools', 'latest', 'bin'),
      path.join(sdkDir, 'tools', 'bin'),
    ]);
  }

  if (javaHome) {
    env.JAVA_HOME = env.JAVA_HOME || javaHome;
    appendPath(env, [path.join(javaHome, 'bin')]);
  }

  return env;
}

function commandExists(command) {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  const result = childProcess.spawnSync(checker, [command], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return result.status === 0;
}

function getAndroidSdkCandidates() {
  return [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    path.join(os.homedir(), 'Library', 'Android', 'sdk'),
    '/opt/homebrew/share/android-sdk',
    '/usr/local/share/android-sdk',
    'D:\\AndroidSdk',
    path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk'),
  ].filter(Boolean);
}

function appendPath(env, entries) {
  const currentPath = env.PATH || env.Path || '';
  const nextEntries = entries.filter(Boolean).filter((entry) => fs.existsSync(entry));
  env.PATH = [...nextEntries, currentPath].filter(Boolean).join(path.delimiter);
  return env;
}

function getJavaHomeCandidates() {
  return [
    process.env.JAVA_HOME,
    path.join(os.homedir(), '.local', 'jdks', 'microsoft-jdk-17.0.18', 'Library', 'Java', 'JavaVirtualMachines', 'microsoft-17.jdk', 'Contents', 'Home'),
    '/Library/Java/JavaVirtualMachines/microsoft-17.jdk/Contents/Home',
    '/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home',
    '/Library/Java/JavaVirtualMachines/zulu-17.jdk/Contents/Home',
  ].filter(Boolean);
}

function findJavaHome() {
  return getJavaHomeCandidates().find((candidate) => fs.existsSync(path.join(candidate, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'))) || '';
}

function readPackageName() {
  const appJsonPath = path.join(process.cwd(), 'app.json');
  if (fs.existsSync(appJsonPath)) {
    try {
      const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
      const packageName = appJson?.expo?.android?.package;
      if (packageName) {
        return packageName;
      }
    } catch {
      // Fall through to native Gradle parsing.
    }
  }

  const gradlePath = path.join(process.cwd(), 'android', 'app', 'build.gradle');
  if (fs.existsSync(gradlePath)) {
    const text = fs.readFileSync(gradlePath, 'utf8');
    const match = text.match(/applicationId\s+['"]([^'"]+)['"]/);
    if (match) {
      return match[1];
    }
  }

  return '';
}

function extractBuildId(output) {
  const match = output.match(BUILD_ID_PATTERN);
  return match?.[1] || '';
}

function normalizeBuildMessage(message, profile) {
  const text = message || `Android-APK-${profile}-${new Date().toISOString()}`;
  return text.trim().replace(/\s+/g, '-');
}

function applyNativePatches() {
  run(process.execPath, [path.join('scripts', 'patch-native-dependencies.js'), '--strict'], { env: createToolEnv() });
}

function startBuild(options) {
  const args = [
    'eas-cli',
    'build',
    '-p',
    options.platform,
    '--profile',
    options.profile,
    '--non-interactive',
    '--no-wait',
    '--message',
    normalizeBuildMessage(options.message, options.profile),
  ];

  if (options.clearCache) {
    args.push('--clear-cache');
  }

  const result = run('npx', args, { capture: true, env: createToolEnv() });
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  const buildId = extractBuildId(output);

  if (!buildId) {
    throw new Error('EAS build was created but the build ID could not be parsed from output.');
  }

  return buildId;
}

function viewBuild(buildId) {
  const result = run('npx', ['eas-cli', 'build:view', buildId, '--json'], {
    capture: true,
    env: createToolEnv(),
  });
  const combined = `${result.stdout || ''}\n${result.stderr || ''}`;
  const jsonStart = combined.indexOf('{');
  const jsonEnd = combined.lastIndexOf('}');

  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd <= jsonStart) {
    throw new Error('Could not parse EAS build JSON.');
  }

  return JSON.parse(combined.slice(jsonStart, jsonEnd + 1));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForBuild(buildId, options) {
  const startedAt = Date.now();
  const timeoutMs = options.timeoutMinutes * 60 * 1000;

  while (Date.now() - startedAt < timeoutMs) {
    const build = viewBuild(buildId);
    const status = build.status;
    const queue = build.queuePosition !== undefined ? `, queue=${build.queuePosition}` : '';
    log(`Build ${buildId}: ${status}${queue}`);

    if (FINAL_STATUSES.has(status)) {
      return build;
    }

    await sleep(options.pollIntervalSeconds * 1000);
  }

  throw new Error(`Timed out waiting for EAS build after ${options.timeoutMinutes} minutes.`);
}

function getArtifactUrl(build) {
  return build?.artifacts?.applicationArchiveUrl || build?.artifacts?.buildUrl || '';
}

function downloadApk(url, outputPath) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  if (commandExists('curl')) {
    run('curl', ['-L', '--fail', '--retry', '3', '--output', outputPath, url]);
    return;
  }

  const psCommand = [
    'Invoke-WebRequest',
    '-Uri',
    JSON.stringify(url),
    '-OutFile',
    JSON.stringify(outputPath),
  ].join(' ');
  run('powershell', ['-NoProfile', '-Command', psCommand]);
}

function findAndroidSdkDir() {
  return getAndroidSdkCandidates().find((candidate) => fs.existsSync(candidate)) || '';
}

function findAndroidSdkTool(relativePath, fallbackCommand) {
  const sdkDir = findAndroidSdkDir();
  const extension = process.platform === 'win32' ? '.exe' : '';
  const candidate = sdkDir ? path.join(sdkDir, relativePath + extension) : '';

  if (candidate && fs.existsSync(candidate)) {
    return candidate;
  }

  return commandExists(fallbackCommand) ? fallbackCommand : '';
}

function compareVersions(a, b) {
  const left = a.split('.').map((part) => Number(part) || 0);
  const right = b.split('.').map((part) => Number(part) || 0);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    if ((left[index] || 0) !== (right[index] || 0)) {
      return (left[index] || 0) - (right[index] || 0);
    }
  }
  return 0;
}

function findToolInBuildTools(toolName) {
  const sdkDir = findAndroidSdkDir();
  if (!sdkDir) {
    return '';
  }

  const buildToolsDir = path.join(sdkDir, 'build-tools');
  if (!fs.existsSync(buildToolsDir)) {
    return '';
  }

  const versions = fs
    .readdirSync(buildToolsDir)
    .filter((name) => fs.statSync(path.join(buildToolsDir, name)).isDirectory())
    .sort(compareVersions)
    .reverse();

  for (const version of versions) {
    const batCandidate = path.join(buildToolsDir, version, `${toolName}.bat`);
    const exeCandidate = path.join(buildToolsDir, version, `${toolName}.exe`);
    const unixCandidate = path.join(buildToolsDir, version, toolName);

    if (process.platform === 'win32' && fs.existsSync(batCandidate)) {
      return batCandidate;
    }
    if (process.platform === 'win32' && fs.existsSync(exeCandidate)) {
      return exeCandidate;
    }
    if (process.platform !== 'win32' && fs.existsSync(unixCandidate)) {
      return unixCandidate;
    }
  }

  return '';
}

function verifySignature(apkPath, expectedMd5) {
  const apksigner = findToolInBuildTools('apksigner');
  if (!apksigner) {
    log('apksigner not found; skipping signature verification.');
    return;
  }

  const result = run(apksigner, ['verify', '--print-certs', apkPath], { capture: true, env: createToolEnv() });
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;

  if (expectedMd5 && !output.toLowerCase().includes(expectedMd5.toLowerCase())) {
    throw new Error(`APK signature MD5 did not match expected value: ${expectedMd5}`);
  }

  log(expectedMd5 ? `APK signature MD5 matched: ${expectedMd5}` : 'APK signature verified.');
}

function adbArgs(options, args) {
  return options.serial ? ['-s', options.serial, ...args] : args;
}

function installApk(apkPath, options) {
  const adb = findAndroidSdkTool(path.join('platform-tools', 'adb'), 'adb');
  if (!adb) {
    throw new Error('adb was not found in PATH.');
  }

  run(adb, adbArgs(options, ['devices']));
  run(adb, adbArgs(options, ['install', '-r', apkPath]));
}

function launchApp(packageName, options) {
  if (!packageName) {
    log('Package name was not detected; skipping launch.');
    return;
  }

  const adb = findAndroidSdkTool(path.join('platform-tools', 'adb'), 'adb');
  run(adb, adbArgs(options, ['shell', 'am', 'force-stop', packageName]));
  run(adb, adbArgs(options, ['shell', 'monkey', '-p', packageName, '-c', 'android.intent.category.LAUNCHER', '1']));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const packageName = options.packageName || readPackageName();

  log(`Profile: ${options.profile}`);
  log(`Install: ${options.install ? 'yes' : 'no'}`);
  log(`Package: ${packageName || '(auto-detect failed)'}`);

  applyNativePatches();

  const buildId = startBuild(options);
  log(`Build created: ${buildId}`);

  const build = await waitForBuild(buildId, options);
  if (build.status !== 'FINISHED') {
    throw new Error(`Build ended with status: ${build.status}`);
  }

  const artifactUrl = getArtifactUrl(build);
  if (!artifactUrl) {
    throw new Error('Finished build did not include an APK artifact URL.');
  }

  const buildVersion = build.appBuildVersion || build.id;
  const apkPath = path.join(options.outputDir, `keaiji-${options.profile}-vc${buildVersion}-${build.id}.apk`);
  log(`Downloading APK: ${artifactUrl}`);
  downloadApk(artifactUrl, apkPath);
  log(`Downloaded: ${apkPath}`);

  if (options.verifySignature) {
    verifySignature(apkPath, options.expectedMd5);
  }

  if (options.install) {
    installApk(apkPath, options);
  }

  if (options.install && options.launch) {
    launchApp(packageName, options);
  }

  log('Done.');
  log(`Build ID: ${build.id}`);
  log(`APK: ${apkPath}`);
}

main().catch((error) => {
  console.error(`[cloud-android] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
