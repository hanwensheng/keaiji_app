#!/usr/bin/env node

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = process.cwd();
const LOG_DIR = path.join(ROOT, 'tmp', 'logs');
const PID_FILE = path.join(LOG_DIR, 'android-logcat-listener.pid.json');
const DEFAULT_SERIAL = process.env.ANDROID_SERIAL || 'E6EDU20519032287';
const DEFAULT_PACKAGE = process.env.ANDROID_PACKAGE || 'com.jianxi.keaiji';

function parseArgs(argv) {
  const options = {
    action: 'start',
    serial: DEFAULT_SERIAL,
    packageName: DEFAULT_PACKAGE,
    scope: 'app',
    clear: true,
    launch: true,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];

    if ((arg === '--action' || arg === '-a') && next) {
      options.action = next;
      index += 1;
    } else if ((arg === '--serial' || arg === '-s') && next) {
      options.serial = next;
      index += 1;
    } else if ((arg === '--package' || arg === '-p') && next) {
      options.packageName = next;
      index += 1;
    } else if ((arg === '--scope' || arg === '-m') && next) {
      options.scope = next;
      index += 1;
    } else if (arg === '--no-clear') {
      options.clear = false;
    } else if (arg === '--no-launch') {
      options.launch = false;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!['start', 'stop', 'restart'].includes(options.action)) {
    throw new Error(`Unsupported action: ${options.action}`);
  }
  if (!['app', 'js', 'all'].includes(options.scope)) {
    throw new Error(`Unsupported scope: ${options.scope}`);
  }

  return options;
}

function printHelp() {
  console.log(`
Android real-device log listener helper.

Usage:
  node scripts/android-logcat-listen.js --action start
  node scripts/android-logcat-listen.js --action stop
  node scripts/android-logcat-listen.js --action restart

Options:
  --serial <adb-serial>   Device serial (default: ${DEFAULT_SERIAL})
  --package <id>          App package (default: ${DEFAULT_PACKAGE})
  --scope <app|js|all>    Log scope (default: app)
  --no-clear              Do not clear logcat before start
  --no-launch             Do not relaunch app before start
`);
}

function run(command, args, options = {}) {
  const result = childProcess.spawnSync(command, args, {
    cwd: options.cwd || ROOT,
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
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(' ')}`);
  }

  return result;
}

function adbArgs(serial, args) {
  return serial ? ['-s', serial, ...args] : args;
}

function ensureLogDir() {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

function readPidInfo() {
  if (!fs.existsSync(PID_FILE)) {
    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }

  const result = childProcess.spawnSync(
    'powershell',
    ['-NoProfile', '-Command', `if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }`],
    { shell: true }
  );

  return result.status === 0;
}

function killPid(pid) {
  if (!isProcessAlive(pid)) {
    return false;
  }

  childProcess.spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
    shell: true,
    stdio: 'ignore',
  });
  return true;
}

function stopListener() {
  const info = readPidInfo();
  let killed = false;

  if (info?.pid) {
    killed = killPid(info.pid);
  }

  if (fs.existsSync(PID_FILE)) {
    fs.unlinkSync(PID_FILE);
  }

  return {
    killed,
    previousPid: info?.pid ?? null,
    previousLogPath: info?.logPath ?? null,
  };
}

function assertDeviceReady(serial) {
  const result = childProcess.spawnSync('adb', ['devices'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });

  if (result.status !== 0) {
    throw new Error('adb is not ready.');
  }

  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  const deviceLine = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith(serial));

  if (!deviceLine || !/\bdevice\b/.test(deviceLine)) {
    throw new Error(`Device not ready: ${serial}`);
  }
}

function getAppPid(serial, packageName) {
  const direct = childProcess.spawnSync('adb', adbArgs(serial, ['shell', 'pidof', '-s', packageName]), {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });

  const directPid = (direct.stdout || '').trim();
  if (direct.status === 0 && /^\d+$/.test(directPid)) {
    return directPid;
  }

  const fallback = childProcess.spawnSync(
    'adb',
    adbArgs(serial, ['shell', `ps -A | grep ${packageName} | awk '{print $2}' | head -n 1`]),
    {
      encoding: 'utf8',
      shell: process.platform === 'win32',
    }
  );
  const fallbackPid = (fallback.stdout || '').trim();
  if (/^\d+$/.test(fallbackPid)) {
    return fallbackPid;
  }

  return '';
}

function resolveLogcatArgs(serial, packageName, scope) {
  if (scope === 'all') {
    return adbArgs(serial, ['logcat', '-v', 'time']);
  }

  if (scope === 'js') {
    return adbArgs(serial, ['logcat', '-v', 'time', 'ReactNativeJS:I', 'ReactNative:W', '*:S']);
  }

  const pid = getAppPid(serial, packageName);
  if (!pid) {
    throw new Error(`Could not resolve app pid for package: ${packageName}`);
  }

  return adbArgs(serial, ['logcat', '--pid', pid, '-v', 'time']);
}

function startListener(options) {
  ensureLogDir();
  stopListener();
  assertDeviceReady(options.serial);

  if (options.clear) {
    run('adb', adbArgs(options.serial, ['logcat', '-c']));
  }

  if (options.launch) {
    run('adb', adbArgs(options.serial, ['shell', 'am', 'force-stop', options.packageName]));
    run(
      'adb',
      adbArgs(options.serial, ['shell', 'monkey', '-p', options.packageName, '-c', 'android.intent.category.LAUNCHER', '1'])
    );
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const logPath = path.join(LOG_DIR, `device-live-${stamp}.log`);
  const errPath = path.join(LOG_DIR, `device-live-${stamp}.err.log`);
  const logcatArgs = resolveLogcatArgs(options.serial, options.packageName, options.scope);
  const child = childProcess.spawn('adb', logcatArgs, {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', fs.openSync(logPath, 'a'), fs.openSync(errPath, 'a')],
    shell: process.platform === 'win32',
  });

  child.unref();

  const pidInfo = {
    pid: child.pid,
    serial: options.serial,
    packageName: options.packageName,
    scope: options.scope,
    logPath,
    errPath,
    logcatArgs,
    startedAt: new Date().toISOString(),
  };
  fs.writeFileSync(PID_FILE, JSON.stringify(pidInfo, null, 2), 'utf8');
  return pidInfo;
}

function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.action === 'stop') {
    const result = stopListener();
    console.log(`[android-logcat] stop done, killed=${result.killed}, pid=${result.previousPid ?? '-'}`);
    return;
  }

  if (options.action === 'restart') {
    stopListener();
  }

  const started = startListener(options);
  console.log(`[android-logcat] listening pid=${started.pid} serial=${started.serial} scope=${started.scope}`);
  console.log(`[android-logcat] log=${started.logPath}`);
  console.log(`[android-logcat] err=${started.errPath}`);
}

main();
