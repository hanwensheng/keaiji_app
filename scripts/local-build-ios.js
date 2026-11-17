#!/usr/bin/env node

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Keep preflight and local build on the same release; the npm mirror may lag behind latest dependencies.
const EAS_CLI_PACKAGE = 'eas-cli@27.9.0';

function parseArgs(argv) {
  const options = {
    profile: process.env.LOCAL_IOS_PROFILE || 'preview-ipa',
    outputDir: process.env.LOCAL_IOS_OUTPUT_DIR || path.join(process.cwd(), 'tmp', 'local-ios-builds'),
    artifactPath: process.env.LOCAL_IOS_ARTIFACT || '',
    runPrebuild: true,
    cleanPrebuild: process.env.LOCAL_IOS_CLEAN_PREBUILD === '1' || process.env.LOCAL_IOS_CLEAN_PREBUILD === 'true',
    prebuildOnly: false,
    skipPreflight: false,
    clearCache: process.env.LOCAL_IOS_CLEAR_CACHE === '1' || process.env.LOCAL_IOS_CLEAR_CACHE === 'true',
    refreshAdHocProvisioningProfile:
      process.env.LOCAL_IOS_REFRESH_ADHOC_PROFILE === '1' || process.env.LOCAL_IOS_REFRESH_ADHOC_PROFILE === 'true',
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];

    if (arg === '--profile' && next) {
      options.profile = next;
      index += 1;
    } else if (arg === '--output-dir' && next) {
      options.outputDir = path.resolve(next);
      index += 1;
    } else if (arg === '--artifact-path' && next) {
      options.artifactPath = path.resolve(next);
      index += 1;
    } else if (arg === '--no-prebuild') {
      options.runPrebuild = false;
    } else if (arg === '--clean-prebuild') {
      options.cleanPrebuild = true;
    } else if (arg === '--no-clean-prebuild') {
      options.cleanPrebuild = false;
    } else if (arg === '--prebuild-only') {
      options.prebuildOnly = true;
    } else if (arg === '--skip-preflight') {
      options.skipPreflight = true;
    } else if (arg === '--clear-cache') {
      options.clearCache = true;
    } else if (arg === '--no-clear-cache') {
      options.clearCache = false;
    } else if (arg === '--refresh-ad-hoc-provisioning-profile') {
      options.refreshAdHocProvisioningProfile = true;
    } else if (arg === '--simulator') {
      options.profile = 'ios-simulator';
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!options.artifactPath) {
    const extension = options.profile === 'ios-simulator' ? 'tar.gz' : 'ipa';
    options.artifactPath = path.join(options.outputDir, `keaiji-${options.profile}.${extension}`);
  }

  return options;
}

function printHelp() {
  console.log(`
Build the iOS app locally on macOS with Expo/EAS.

Usage:
  npm run ios:local:build
  npm run ios:local:build -- --profile production
  npm run ios:local:simulator
  npm run ios:local:prebuild

Environment:
  LOCAL_IOS_PROFILE       EAS profile, default: preview-ipa
  LOCAL_IOS_OUTPUT_DIR    Build artifact directory, default: tmp/local-ios-builds
  LOCAL_IOS_ARTIFACT      Exact output artifact path

Flags:
  --profile <name>        EAS profile, e.g. preview-ipa, production, ios-simulator
  --simulator             Shortcut for --profile ios-simulator
  --output-dir <dir>      Build artifact directory
  --artifact-path <path>  Exact output artifact path
  --no-prebuild           Skip expo prebuild
  --clean-prebuild        Pass --clean to expo prebuild. Use only after native config/dependency problems
  --no-clean-prebuild     Force expo prebuild to keep ios/ and CocoaPods cache
  --prebuild-only         Run native patch + expo prebuild, then stop
  --skip-preflight        Skip local tool checks
  --clear-cache           Pass --clear-cache to EAS local build
  --no-clear-cache        Force EAS local build to keep cache
  --refresh-ad-hoc-provisioning-profile
                         Refresh the managed Ad Hoc provisioning profile from Apple before gathering credentials
`);
}

function log(message) {
  console.log(`[local-ios] ${message}`);
}

function buildEnv(env = {}) {
  return {
    ...process.env,
    LANG: 'en_US.UTF-8',
    LC_ALL: 'en_US.UTF-8',
    LC_CTYPE: 'en_US.UTF-8',
    CI: process.env.CI || '1',
    FASTLANE_DISABLE_COLORS: '1',
    FASTLANE_OPT_OUT_USAGE: '1',
    FASTLANE_SKIP_UPDATE_CHECK: '1',
    FASTLANE_HIDE_CHANGELOG: '1',
    COCOAPODS_DISABLE_STATS: 'true',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.version',
    GIT_CONFIG_VALUE_0: 'HTTP/1.1',
    ...env,
  };
}

function hasAscApiKeyInEnv(env = process.env) {
  return Boolean(env.EXPO_ASC_API_KEY_PATH && env.EXPO_ASC_KEY_ID && env.EXPO_ASC_ISSUER_ID);
}

function isManagedAdHocProfile(profile) {
  return profile === 'preview-ipa' || profile === 'preview-ipa-debug';
}

function run(command, args, options = {}) {
  const printable = [command, ...args].join(' ');
  log(`$ ${printable}`);
  const result = childProcess.spawnSync(command, args, {
    cwd: options.cwd || process.cwd(),
    env: buildEnv(options.env),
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

function commandExists(command) {
  const result = childProcess.spawnSync('which', [command], {
    env: buildEnv(),
    encoding: 'utf8',
  });
  return result.status === 0;
}

function capture(command, args) {
  const result = childProcess.spawnSync(command, args, {
    cwd: process.cwd(),
    env: buildEnv(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });

  return {
    ok: result.status === 0,
    output: `${result.stdout || ''}${result.stderr || ''}`.trim(),
  };
}

function addPreflightError(errors, label, detail, fix) {
  errors.push({ label, detail, fix });
}

function getXcodeVersion(output) {
  const match = output.match(/Xcode\s+(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

function preflight(options = {}) {
  const errors = [];
  const needsNativeBuildTools = !options.prebuildOnly;

  if (process.platform !== 'darwin') {
    addPreflightError(errors, 'macOS', `Current platform is ${process.platform}.`, 'Use a Mac to build iOS locally.');
  }

  if (needsNativeBuildTools) {
    const xcodeVersion = capture('xcodebuild', ['-version']);
    if (!xcodeVersion.ok) {
      addPreflightError(errors, 'Xcode', xcodeVersion.output || 'xcodebuild not found.', 'Install Xcode from the App Store and open it once.');
    } else {
      log(`Xcode: ${xcodeVersion.output.replace(/\n/g, ' / ')}`);
      const parsedXcodeVersion = getXcodeVersion(xcodeVersion.output);

      if (parsedXcodeVersion !== null && parsedXcodeVersion < 16.1) {
        addPreflightError(
          errors,
          'Xcode version',
          `Found Xcode ${parsedXcodeVersion}. React Native 0.81 requires Xcode >= 16.1.`,
          'Install Xcode 16.1 or newer, then select it with: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer'
        );
      }
    }

    const xcodePath = capture('xcode-select', ['-p']);
    if (!xcodePath.ok) {
      addPreflightError(errors, 'xcode-select', xcodePath.output || 'No active developer directory.', 'Run: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer');
    } else {
      log(`Developer dir: ${xcodePath.output}`);
    }

    const firstLaunch = capture('xcodebuild', ['-checkFirstLaunchStatus']);
    if (!firstLaunch.ok) {
      addPreflightError(errors, 'Xcode first launch', firstLaunch.output || 'Xcode first launch tasks are incomplete.', 'Open Xcode once or run: sudo xcodebuild -runFirstLaunch');
    }
  }

  const nodeVersion = capture('node', ['-v']);
  if (!nodeVersion.ok) {
    addPreflightError(errors, 'Node.js', nodeVersion.output || 'node not found.', 'Install Node.js before building.');
  } else {
    log(`Node: ${nodeVersion.output}`);
  }

  if (needsNativeBuildTools) {
    if (!commandExists('pod')) {
      addPreflightError(errors, 'CocoaPods', 'pod command not found.', 'Install it with Homebrew: brew install cocoapods');
    } else {
      const podVersion = capture('pod', ['--version']);
      log(`CocoaPods: ${podVersion.output || 'installed'}`);
    }

    if (!commandExists('fastlane')) {
      addPreflightError(errors, 'fastlane', 'fastlane command not found.', 'Install it with Homebrew: brew install fastlane');
    } else {
      const fastlaneVersion = capture('fastlane', ['--version']);
      log(`fastlane: ${(fastlaneVersion.output || 'installed').split('\n')[0]}`);
    }

    const easVersion = capture('npx', [EAS_CLI_PACKAGE, '--version']);
    if (!easVersion.ok) {
      addPreflightError(errors, 'EAS CLI', easVersion.output || 'eas-cli failed.', `Check npm/network, then run: npx ${EAS_CLI_PACKAGE} --version`);
    } else {
      log(`EAS CLI: ${easVersion.output}`);
    }

    const identities = capture('security', ['find-identity', '-v', '-p', 'codesigning']);
    if (identities.ok) {
      log(identities.output.includes('0 valid identities') ? 'Code signing identities: none' : 'Code signing identities: found');
    }
  }

  if (errors.length > 0) {
    console.error('\n[local-ios] Preflight failed:\n');
    errors.forEach((error) => {
      console.error(`- ${error.label}: ${error.detail}`);
      console.error(`  Fix: ${error.fix}`);
    });
    console.error('');
    process.exit(1);
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function patchIosPodfile() {
  const podfilePath = path.join(process.cwd(), 'ios', 'Podfile');
  const sdWebImageVendorPath = path.join(process.cwd(), 'ios', 'vendor', 'SDWebImage-5.21.7');
  if (!fs.existsSync(podfilePath)) {
    return;
  }

  let podfile = fs.readFileSync(podfilePath, 'utf8');
  const podDeclaration = "  pod 'SDWebImage', :path => './vendor/SDWebImage-5.21.7'";

  const hasVendoredPod = fs.existsSync(path.join(sdWebImageVendorPath, 'SDWebImage.podspec'));
  if (!hasVendoredPod) {
    podfile = podfile.replace(/\n\s+pod 'SDWebImage'.*\n/, '\n');
    log('未找到 SDWebImage vendor，使用 Expo/CocoaPods 默认依赖。');
  } else if (!podfile.includes(podDeclaration)) {
    if (!podfile.includes('  use_expo_modules!')) {
      throw new Error('Unable to patch ios/Podfile: use_expo_modules! marker not found.');
    }
    const withoutOldOverride = podfile.replace(/\n\s+pod 'SDWebImage'.*\n/, '\n');
    podfile = withoutOldOverride.replace('  use_expo_modules!', `  use_expo_modules!\n\n${podDeclaration}`);
    log('Patched ios/Podfile to use vendored SDWebImage.');
  }

  podfile = patchPodfileExcludedArchs(podfile, podfilePath);
}

// WechatOpenSDK-XCFramework 的 podspec 会向 aggregate xcconfig 注入
// EXCLUDED_ARCHS[sdk=iphonesimulator*]=arm64（2020 年 Apple Silicon 早期的
// 过时兼容配置），但其 xcframework 实际包含 arm64-simulator slice，属误判。
// Xcode 26 会在 destination 枚举阶段过滤掉无法构建 arm64 模拟器包的工程，
// 导致模拟器列表为空、xcodebuild/expo run:ios 报
// "Unable to find a destination" error 70。
// expo prebuild 会重写 Podfile 洗掉这段 post_install，故在此幂等补回。
const EXCLUDED_ARCHS_PODFILE_SNIPPET = `
    # Xcode 26 在 destination 枚举阶段会过滤掉无 arm64 可构建架构的模拟器。
    # WechatOpenSDK-XCFramework 的 podspec 向 aggregate xcconfig 注入
    # EXCLUDED_ARCHS[sdk=iphonesimulator*]=arm64，但其 xcframework 实际包含
    # arm64-simulator slice（ios-arm64_x86_64-simulator），属误判；
    # 这里清空该排除项，恢复模拟器 destination 解析（否则 xcodebuild/
    # expo run:ios 报 "Unable to find a destination" error 70）。
    installer.aggregate_targets.each do |aggregate_target|
      aggregate_target.xcconfigs.each do |config_name, xcconfig|
        next unless xcconfig.attributes['EXCLUDED_ARCHS[sdk=iphonesimulator*]'] == 'arm64'
        xcconfig.attributes['EXCLUDED_ARCHS[sdk=iphonesimulator*]'] = ''
        xcconfig.save_as(aggregate_target.xcconfig_path(config_name))
      end
    end
`;

function patchPodfileExcludedArchs(podfile, podfilePath) {
  const anchor = 'react_native_post_install(';
  if (podfile.includes("xcconfig.attributes['EXCLUDED_ARCHS[sdk=iphonesimulator*]']")) {
    return podfile;
  }

  const anchorIndex = podfile.indexOf(anchor);
  if (anchorIndex === -1) {
    throw new Error('Unable to patch ios/Podfile: react_native_post_install anchor not found.');
  }

  // 注入到 post_install 块内、react_native_post_install(...) 调用之后。
  // 从 anchor 起找到 react_native_post_install( 的闭合右括号，插在其后。
  let depth = 0;
  let insertIndex = -1;
  for (let i = anchorIndex + anchor.length - 1; i < podfile.length; i += 1) {
    const ch = podfile[i];
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        insertIndex = i + 1;
        break;
      }
    }
  }
  if (insertIndex === -1) {
    throw new Error('Unable to patch ios/Podfile: react_native_post_install call not closed.');
  }

  const patched = `${podfile.slice(0, insertIndex)}\n${EXCLUDED_ARCHS_PODFILE_SNIPPET}${podfile.slice(insertIndex)}`;
  fs.writeFileSync(podfilePath, patched);
  log('Patched ios/Podfile to clear WechatOpenSDK EXCLUDED_ARCHS arm64 injection.');
  return patched;
}

function runWithRetry(command, args, options = {}) {
  const retries = options.retries || 0;
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      if (attempt > 0) {
        log(`Retrying failed command (${attempt}/${retries})...`);
      }
      return run(command, args, options);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

function main() {
  const options = parseArgs(process.argv.slice(2));

  if (!options.skipPreflight) {
    preflight(options);
  }

  ensureDir(path.dirname(options.artifactPath));

  run('npm', ['run', 'native:patch']);

  if (options.runPrebuild || options.prebuildOnly) {
    const prebuildArgs = ['expo', 'prebuild', '--platform', 'ios'];
    if (options.cleanPrebuild) {
      prebuildArgs.push('--clean');
      log('Clean prebuild enabled: ios/ will be regenerated.');
    } else {
      log('Clean prebuild disabled: keeping ios/ and CocoaPods cache.');
    }
    run('npx', prebuildArgs);
  } else if (!fs.existsSync(path.join(process.cwd(), 'ios'))) {
    throw new Error('ios/ does not exist. Run without --no-prebuild first.');
  }

  patchIosPodfile();

  if (options.prebuildOnly) {
    log('Prebuild completed.');
    return;
  }

  const easArgs = [
    EAS_CLI_PACKAGE,
    'build',
    '-p',
    'ios',
    '--profile',
    options.profile,
    '--local',
    '--output',
    options.artifactPath,
  ];

  if (options.clearCache) {
    easArgs.push('--clear-cache');
    log('EAS local build clear-cache enabled.');
  } else {
    log('EAS local build clear-cache disabled.');
  }

  const isAdHocProfile = isManagedAdHocProfile(options.profile);
  const shouldRefreshAdHocProvisioningProfile = options.refreshAdHocProvisioningProfile && isAdHocProfile;

  if (shouldRefreshAdHocProvisioningProfile) {
    if (!hasAscApiKeyInEnv()) {
      throw new Error(
        'Refreshing the Ad Hoc provisioning profile requires App Store Connect API key env vars: EXPO_ASC_API_KEY_PATH, EXPO_ASC_KEY_ID, EXPO_ASC_ISSUER_ID.'
      );
    }
    log('Refreshing managed Ad Hoc provisioning profile before build.');
    easArgs.push('--refresh-ad-hoc-provisioning-profile');
  } else if (options.refreshAdHocProvisioningProfile && !isAdHocProfile) {
    log(`Skipping Ad Hoc provisioning refresh for non-Ad-Hoc profile: ${options.profile}`);
  }

  easArgs.push('--non-interactive');

  runWithRetry('npx', easArgs, {
    retries: 1,
  });
  log(`Artifact: ${options.artifactPath}`);
}

try {
  main();
} catch (error) {
  console.error(`[local-ios] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
