#!/usr/bin/env node

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_CERT_MD5 = '348be95fd171ecf545b29b52c241827f';
const DEFAULT_ANDROID_KEY_ALIAS = 'keaiji';
const DEFAULT_ANDROID_KEYSTORE_PATH = path.join(process.cwd(), 'keystore', 'keaiji.keystore');
const APK_OUTPUT = path.join('android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');

function parseArgs(argv) {
  const options = {
    envFile: process.env.LOCAL_ANDROID_ENV_FILE || '.env.production',
    outputDir: process.env.LOCAL_ANDROID_APK_DIR || path.join(process.cwd(), 'tmp', 'local-builds'),
    gradleHome: process.env.LOCAL_GRADLE_HOME || path.join(process.cwd(), 'tmp', 'gradle-home'),
    tempDir: process.env.LOCAL_ANDROID_TEMP || path.join(process.cwd(), 'tmp', 'gradle-temp'),
    serial: process.env.ANDROID_SERIAL || '',
    packageName: process.env.ANDROID_PACKAGE || '',
    expectedMd5: process.env.APK_CERT_MD5 || '',
    versionCode: process.env.LOCAL_ANDROID_VERSION_CODE || '',
    install: true,
    launch: true,
    verifySignature: true,
    skipLint: true,
    prebuild: true,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];

    if (arg === '--env-file' && next) {
      options.envFile = next;
      index += 1;
    } else if (arg === '--output-dir' && next) {
      options.outputDir = path.resolve(next);
      index += 1;
    } else if (arg === '--gradle-home' && next) {
      options.gradleHome = path.resolve(next);
      index += 1;
    } else if (arg === '--temp-dir' && next) {
      options.tempDir = path.resolve(next);
      index += 1;
    } else if (arg === '--serial' && next) {
      options.serial = next;
      index += 1;
    } else if (arg === '--package' && next) {
      options.packageName = next;
      index += 1;
    } else if (arg === '--version-code' && next) {
      options.versionCode = next;
      index += 1;
    } else if (arg === '--no-install') {
      options.install = false;
      options.launch = false;
    } else if (arg === '--no-launch') {
      options.launch = false;
    } else if (arg === '--no-verify-signature') {
      options.verifySignature = false;
    } else if (arg === '--run-lint') {
      options.skipLint = false;
    } else if (arg === '--no-prebuild') {
      options.prebuild = false;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function printHelp() {
  console.log(`
Build a signed Android release APK locally with Gradle, optionally install it, and launch it.

Usage:
  npm run android:local:build
  npm run android:local:install
  npm run android:local:install -- --serial <adb-serial>

Environment:
  LOCAL_ANDROID_ENV_FILE      Env file to load, default: .env.production
                                  Also loads <env-file>.local when present
  LOCAL_ANDROID_APK_DIR       APK copy output directory, default: tmp/local-builds
  LOCAL_GRADLE_HOME           ASCII Gradle cache dir, default: tmp/gradle-home
  LOCAL_ANDROID_TEMP          ASCII temp dir, default: tmp/gradle-temp
  ANDROID_SERIAL              adb device serial
  ANDROID_PACKAGE             Android package id, auto-detected when omitted
  APK_CERT_MD5                Expected signing cert MD5
  LOCAL_ANDROID_ABIS          Gradle reactNativeArchitectures for the release APK.
                                  Default: arm64-v8a (真机测试包瘦身，去掉模拟器架构).
                                  Set to "all" (or comma list like "armeabi-v7a,arm64-v8a,x86,x86_64")
                                  to restore the previous full-ABI universal APK.
  ANDROID_KEYSTORE_PATH       Release keystore path, default: keystore/keaiji.keystore
  ANDROID_KEYSTORE_PASSWORD   Release keystore password
  ANDROID_KEY_ALIAS           Release key alias, default: keaiji
  ANDROID_KEY_PASSWORD        Release key password, defaults to ANDROID_KEYSTORE_PASSWORD
  LOCAL_ANDROID_VERSION_CODE  Override generated Android versionCode

Flags:
  --env-file <path>           Env file to load before bundling
  --output-dir <dir>          APK copy output directory
  --gradle-home <dir>         Gradle user home
  --temp-dir <dir>            Temp directory
  --serial <adb-serial>       adb device serial
  --package <id>              Android package id
  --version-code <number>     Override generated Android versionCode
  --no-install                Build and verify only
  --no-launch                 Install but do not launch
  --no-verify-signature       Skip apksigner check
  --run-lint                  Do not skip Android lintVital tasks
  --no-prebuild               Skip Expo prebuild and fail if android/ does not exist
`);
}

function log(message) {
  console.log(`[local-android] ${message}`);
}

function run(command, args, options = {}) {
  const printable = [command, ...args].join(' ');
  const useShell =
    process.platform === 'win32' && (!path.isAbsolute(command) || /\.(bat|cmd)$/i.test(command));
  log(`$ ${printable}`);
  const result = childProcess.spawnSync(command, args, {
    cwd: options.cwd || process.cwd(),
    env: options.env || process.env,
    encoding: 'utf8',
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    shell: useShell,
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

function getEnvFiles(envFile) {
  const envPath = path.resolve(envFile);
  return envPath.endsWith('.local') ? [envPath] : [envPath, `${envPath}.local`];
}

function loadEnvFile(envFile, options = {}) {
  const envPath = path.resolve(envFile);
  if (!fs.existsSync(envPath)) {
    if (!options.optional) {
      log(`Env file not found; skipping: ${envPath}`);
    }
    return {};
  }

  const env = {};
  const text = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const index = line.indexOf('=');
    if (index === -1) {
      continue;
    }

    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }

  log(`Loaded env file: ${envPath}`);
  return env;
}

function loadEnvFiles(envFiles) {
  return envFiles.reduce(
    (mergedEnv, envFile, index) => ({
      ...mergedEnv,
      ...loadEnvFile(envFile, { optional: index > 0 }),
    }),
    {},
  );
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

function findBuildTool(toolName) {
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

function ensureAndroidProject(options, env) {
  const gradleWrapper = getGradleWrapper();
  if (!options.prebuild) {
    if (fs.existsSync(gradleWrapper)) {
      return;
    }
    throw new Error('android/gradlew was not found. Run without --no-prebuild or generate android/ first.');
  }

  log('Regenerating android/ with Expo prebuild --clean.');
  run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean'], { env });
}

function getGradleWrapper() {
  return path.join(process.cwd(), 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
}

function copyExistingGradleWrapperCache(gradleHome) {
  const source = path.join(os.homedir(), '.gradle', 'wrapper');
  const target = path.join(gradleHome, 'wrapper');

  if (!fs.existsSync(source) || fs.existsSync(target)) {
    return;
  }

  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(source, target, { recursive: true });
    log(`Copied Gradle wrapper cache to: ${target}`);
  } catch (error) {
    log(`Could not copy Gradle wrapper cache: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function createBuildEnv(options) {
  const fileEnv = loadEnvFiles(getEnvFiles(options.envFile));
  const sdkDir = findAndroidSdkDir();
  const javaHome = findJavaHome();
  const env = {
    ...process.env,
    ...fileEnv,
    NODE_ENV: process.env.NODE_ENV || fileEnv.NODE_ENV || 'production',
    GRADLE_USER_HOME: options.gradleHome,
    TEMP: options.tempDir,
    TMP: options.tempDir,
  };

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

  // Prefer direct JVM/Gradle access for SDK downloads during native builds.
  delete env.HTTP_PROXY;
  delete env.HTTPS_PROXY;
  delete env.http_proxy;
  delete env.https_proxy;
  delete env.ALL_PROXY;
  delete env.all_proxy;

  return env;
}

function buildApk(options, env) {
  const args = [
    '--init-script',
    path.join('..', 'scripts', 'android-local-mirrors.init.gradle'),
    ':app:assembleRelease',
    '--no-daemon',
  ];

  if (options.abis) {
    // 命令行项目属性优先级高于 gradle.properties 的 reactNativeArchitectures，
    // 无需改 prebuild 生成的 android/ 文件即可限定本包只打指定 ABI。
    args.push(`-PreactNativeArchitectures=${options.abis}`);
  }

  if (options.skipLint) {
    args.push('-x', 'lintVitalAnalyzeRelease', '-x', 'lintVitalReportRelease', '-x', 'lintVitalRelease');
  }

  run(getGradleWrapper(), args, { cwd: path.join(process.cwd(), 'android'), env });
}

function applyNativePatches(env) {
  run(process.execPath, [path.join('scripts', 'patch-native-dependencies.js'), '--strict'], { env });
}

function parsePositiveInteger(value, label) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(`${label} must be a positive integer: ${value}`);
  }

  return number;
}

function getGradleBuildFile() {
  return path.join(process.cwd(), 'android', 'app', 'build.gradle');
}

function prepareReleaseSigningEnv(env) {
  env.ANDROID_KEYSTORE_PATH = path.resolve(env.ANDROID_KEYSTORE_PATH || DEFAULT_ANDROID_KEYSTORE_PATH);
  env.ANDROID_KEY_ALIAS = env.ANDROID_KEY_ALIAS || DEFAULT_ANDROID_KEY_ALIAS;
  env.ANDROID_KEY_PASSWORD = env.ANDROID_KEY_PASSWORD || env.ANDROID_KEYSTORE_PASSWORD || '';

  const missingKeys = [
    'ANDROID_KEYSTORE_PASSWORD',
    'ANDROID_KEY_ALIAS',
    'ANDROID_KEY_PASSWORD',
  ].filter((key) => !env[key]);

  if (!fs.existsSync(env.ANDROID_KEYSTORE_PATH)) {
    throw new Error(`Android release keystore was not found: ${env.ANDROID_KEYSTORE_PATH}`);
  }

  if (missingKeys.length > 0) {
    throw new Error(
      `Android release signing is missing: ${missingKeys.join(', ')}. ` +
        'Put the real values in .env.production.local or export them before building.',
    );
  }
}

function configureReleaseSigning(env) {
  prepareReleaseSigningEnv(env);

  const gradlePath = getGradleBuildFile();
  if (!fs.existsSync(gradlePath)) {
    throw new Error(`Gradle build file was not found: ${gradlePath}`);
  }

  const releaseSigningConfig = `        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH") ?: "../../keystore/keaiji.keystore")
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS") ?: "${DEFAULT_ANDROID_KEY_ALIAS}"
            keyPassword System.getenv("ANDROID_KEY_PASSWORD") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
        }
`;

  let text = fs.readFileSync(gradlePath, 'utf8');
  if (!/^\s{8}release\s*\{/m.test(text.match(/    signingConfigs \{[\s\S]*?\n    \}/)?.[0] || '')) {
    const signingConfigsPattern = /(    signingConfigs \{\r?\n        debug \{[\s\S]*?\r?\n        \}\r?\n)(    \})/;
    if (!signingConfigsPattern.test(text)) {
      throw new Error(`Could not patch Android signingConfigs in: ${gradlePath}`);
    }
    text = text.replace(signingConfigsPattern, `$1${releaseSigningConfig}$2`);
  }

  const releaseBuildTypePattern = /(    buildTypes \{[\s\S]*?        release \{[\s\S]*?)signingConfig\s+signingConfigs\.\w+/;
  if (!releaseBuildTypePattern.test(text)) {
    throw new Error(`Could not patch Android release buildType signingConfig in: ${gradlePath}`);
  }

  text = text.replace(releaseBuildTypePattern, '$1signingConfig signingConfigs.release');
  fs.writeFileSync(gradlePath, text);
  log(`Configured Android release signing: ${path.relative(process.cwd(), env.ANDROID_KEYSTORE_PATH)} / ${env.ANDROID_KEY_ALIAS}`);
}

function readGradleVersionCode() {
  const gradlePath = getGradleBuildFile();
  if (!fs.existsSync(gradlePath)) {
    return null;
  }

  const text = fs.readFileSync(gradlePath, 'utf8');
  const match = text.match(/(^\s*versionCode\s+)(\d+)(\s*$)/m);
  return match ? Number(match[2]) : null;
}

function writeGradleVersionCode(versionCode) {
  const gradlePath = getGradleBuildFile();
  if (!fs.existsSync(gradlePath)) {
    throw new Error(`Gradle build file was not found: ${gradlePath}`);
  }

  const text = fs.readFileSync(gradlePath, 'utf8');
  const nextText = text.replace(/(^\s*versionCode\s+)(\d+)(\s*$)/m, `$1${versionCode}$3`);

  if (nextText === text) {
    throw new Error(`versionCode was not found in: ${gradlePath}`);
  }

  fs.writeFileSync(gradlePath, nextText);
}

function getInstalledVersionCode(packageName, options) {
  const adb = findAndroidSdkTool(path.join('platform-tools', 'adb'), 'adb');
  if (!options.install || !packageName || !adb) {
    return null;
  }

  const result = childProcess.spawnSync(adb, adbArgs(options, ['shell', 'dumpsys', 'package', packageName]), {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });

  if (result.status !== 0) {
    return null;
  }

  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  const match = output.match(/versionCode=(\d+)/);
  return match ? Number(match[1]) : null;
}

function prepareVersionCode(options, packageName) {
  const requestedVersionCode = parsePositiveInteger(options.versionCode, 'versionCode');
  const installedVersionCode = getInstalledVersionCode(packageName, options);

  let targetVersionCode = requestedVersionCode;
  if (installedVersionCode !== null) {
    targetVersionCode = Math.max(targetVersionCode || 0, installedVersionCode + 1);
    log(`Installed versionCode: ${installedVersionCode}`);
  }

  if (targetVersionCode === null) {
    return;
  }

  const currentVersionCode = readGradleVersionCode();
  if (currentVersionCode === null) {
    throw new Error('Could not read versionCode from android/app/build.gradle.');
  }

  if (currentVersionCode >= targetVersionCode) {
    log(`versionCode: ${currentVersionCode}`);
    return;
  }

  writeGradleVersionCode(targetVersionCode);
  log(`Updated versionCode: ${currentVersionCode} -> ${targetVersionCode}`);
}

function verifySignature(apkPath, expectedMd5, env = process.env) {
  const apksigner = findBuildTool('apksigner');
  if (!apksigner) {
    log('apksigner not found; skipping signature verification.');
    return;
  }

  const result = run(apksigner, ['verify', '--print-certs', apkPath], { capture: true, env });
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;

  if (expectedMd5 && !output.toLowerCase().includes(expectedMd5.toLowerCase())) {
    const actualMd5 = output.match(/certificate MD5 digest:\s*([a-f0-9]+)/i)?.[1] || 'unknown';
    throw new Error(`APK signature MD5 did not match expected value: ${expectedMd5}; actual: ${actualMd5}`);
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

function copyApk(apkPath, options) {
  fs.mkdirSync(options.outputDir, { recursive: true });

  const timestamp = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date()).replace(' ', 'T');
  const target = path.join(options.outputDir, `keaiji-local-release-${timestamp}.apk`);
  fs.copyFileSync(apkPath, target);
  return target;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  fs.mkdirSync(options.gradleHome, { recursive: true });
  fs.mkdirSync(options.tempDir, { recursive: true });
  copyExistingGradleWrapperCache(options.gradleHome);

  const env = createBuildEnv(options);
  options.expectedMd5 = options.expectedMd5 || env.APK_CERT_MD5 || DEFAULT_CERT_MD5;
  ensureAndroidProject(options, env);
  applyNativePatches(env);
  configureReleaseSigning(env);

  const requestedAbis = String(env.LOCAL_ANDROID_ABIS || process.env.LOCAL_ANDROID_ABIS || 'arm64-v8a').trim();
  options.abis =
    requestedAbis.toLowerCase() === 'all' ? null : requestedAbis;
  log(
    options.abis
      ? `Android ABI(s): ${options.abis}`
      : 'Android ABI(s): all (full universal APK, gradle.properties default)',
  );

  const packageName = options.packageName || readPackageName();
  log(`Package: ${packageName || '(auto-detect failed)'}`);
  log(`Install: ${options.install ? 'yes' : 'no'}`);
  log(`Gradle home: ${options.gradleHome}`);
  log(`Temp dir: ${options.tempDir}`);

  prepareVersionCode(options, packageName);
  buildApk(options, env);

  const apkPath = path.join(process.cwd(), APK_OUTPUT);
  if (!fs.existsSync(apkPath)) {
    throw new Error(`APK was not created: ${apkPath}`);
  }

  const copiedApk = copyApk(apkPath, options);
  log(`APK: ${copiedApk}`);

  if (options.verifySignature) {
    verifySignature(copiedApk, options.expectedMd5, env);
  }

  if (options.install) {
    installApk(copiedApk, options);
  }

  if (options.install && options.launch) {
    launchApp(packageName, options);
  }

  log('Done.');
}

main();
