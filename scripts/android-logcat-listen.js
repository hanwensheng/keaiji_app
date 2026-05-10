#!/usr/bin/env node

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = process.cwd();
const LOG_DIR = path.join(ROOT, 'tmp', 'logs');
const PID_FILE = path.join(LOG_DIR, 'android-logcat-listener.pid.json');
const DEFAULT_SERIAL = process.env.ANDROID_SERIAL || '';
const DEFAULT_PACKAGE = process.env.ANDROID_PACKAGE || 'com.jianxi.keaiji';
const API_LOG_PATTERN = /\[API\]\[(REQ|RES|ERR)\]/;
const APP_PID_WAIT_MS = 10000;
const APP_PID_POLL_MS = 500;

function parseArgs(argv) {
  const options = {
    action: 'start',
    serial: DEFAULT_SERIAL,
    packageName: DEFAULT_PACKAGE,
    scope: 'app',
    clear: true,
    launch: true,
    follow: false,
    apiOnly: false,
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
    } else if (arg === '--follow' || arg === '-f') {
      options.follow = true;
    } else if (arg === '--api-only') {
      options.apiOnly = true;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!['start', 'stop', 'restart', 'tail', 'tail-api'].includes(options.action)) {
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
  node scripts/android-logcat-listen.js --action restart --follow

Options:
  --serial <adb-serial>   Device serial (default: ${DEFAULT_SERIAL})
  --package <id>          App package (default: ${DEFAULT_PACKAGE})
  --scope <app|js|all>    Log scope (default: app)
  --no-clear              Do not clear logcat before start
  --no-launch             Do not relaunch app before start
  --follow, -f            Stream the active log file in this terminal
  --api-only              With --follow, print only [API] request/response/error lines

API logs:
  node scripts/android-logcat-listen.js --action tail-api
  node scripts/android-logcat-listen.js --action restart --scope js --follow --api-only
`);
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

function findAndroidSdkDir() {
  return getAndroidSdkCandidates().find((candidate) => fs.existsSync(candidate)) || '';
}

function commandExists(command) {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  const result = childProcess.spawnSync(checker, [command], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return result.status === 0;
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

function getAdb() {
  return findAndroidSdkTool(path.join('platform-tools', 'adb'), 'adb');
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

  if (process.platform !== 'win32') {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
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

  if (process.platform !== 'win32') {
    try {
      process.kill(-pid, 'SIGTERM');
      return true;
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
        return true;
      } catch {
        return false;
      }
    }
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
  if (info?.controllerPid && info.controllerPid !== process.pid) {
    killed = killPid(info.controllerPid) || killed;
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
  const adb = getAdb();
  if (!adb) {
    throw new Error('adb is not ready.');
  }

  const result = childProcess.spawnSync(adb, ['devices'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });

  if (result.status !== 0) {
    throw new Error('adb is not ready.');
  }

  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  const deviceLines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /\bdevice\b/.test(line) && !line.startsWith('List of devices'));

  if (!serial) {
    if (deviceLines.length === 0) {
      throw new Error('No Android device is ready.');
    }
    if (deviceLines.length > 1) {
      throw new Error('Multiple Android devices are ready. Pass --serial <adb-serial>.');
    }
    return;
  }

  const deviceLine = deviceLines.find((line) => line.startsWith(serial));
  if (!deviceLine) {
    throw new Error(`Device not ready: ${serial}`);
  }
}

function getAppPid(serial, packageName) {
  const adb = getAdb();
  const direct = childProcess.spawnSync(adb, adbArgs(serial, ['shell', 'pidof', '-s', packageName]), {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });

  const directPid = (direct.stdout || '').trim();
  if (direct.status === 0 && /^\d+$/.test(directPid)) {
    return directPid;
  }

  const fallback = childProcess.spawnSync(
    adb,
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

async function waitForAppPid(serial, packageName, timeoutMs = APP_PID_WAIT_MS) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() <= deadline) {
    const pid = getAppPid(serial, packageName);
    if (pid) {
      return pid;
    }

    await sleep(APP_PID_POLL_MS);
  }

  return '';
}

async function resolveLogcatArgs(serial, packageName, scope) {
  if (scope === 'all') {
    return adbArgs(serial, ['logcat', '-v', 'time']);
  }

  if (scope === 'js') {
    return adbArgs(serial, ['logcat', '-v', 'time', 'ReactNativeJS:I', 'ReactNative:W', '*:S']);
  }

  const pid = await waitForAppPid(serial, packageName);
  if (!pid) {
    throw new Error(`Could not resolve app pid for package: ${packageName}`);
  }

  return adbArgs(serial, ['logcat', '--pid', pid, '-v', 'time']);
}

async function startListener(options) {
  ensureLogDir();
  stopListener();
  assertDeviceReady(options.serial);
  const adb = getAdb();

  if (options.clear) {
    run(adb, adbArgs(options.serial, ['logcat', '-c']));
  }

  if (options.launch) {
    run(adb, adbArgs(options.serial, ['shell', 'am', 'force-stop', options.packageName]));
    run(
      adb,
      adbArgs(options.serial, ['shell', 'monkey', '-p', options.packageName, '-c', 'android.intent.category.LAUNCHER', '1'])
    );
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const logPath = path.join(LOG_DIR, `device-live-${stamp}.log`);
  const errPath = path.join(LOG_DIR, `device-live-${stamp}.err.log`);
  const logcatArgs = await resolveLogcatArgs(options.serial, options.packageName, options.scope);
  const logFd = fs.openSync(logPath, 'a');
  const errFd = fs.openSync(errPath, 'a');
  const child = childProcess.spawn(adb, logcatArgs, {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', logFd, errFd],
    shell: process.platform === 'win32',
  });

  child.unref();
  fs.closeSync(logFd);
  fs.closeSync(errFd);

  await sleep(500);
  if (!isProcessAlive(child.pid)) {
    const errorText = fs.existsSync(errPath) ? fs.readFileSync(errPath, 'utf8').trim() : '';
    throw new Error(`logcat exited immediately.${errorText ? ` ${errorText}` : ''}`);
  }

  const pidInfo = {
    pid: child.pid,
    controllerPid: process.pid,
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

function tailActiveLog({ apiOnly = false, fromStart = false, stopListenerOnExit = false } = {}) {
  const info = readPidInfo();
  const logPath = info?.logPath;
  if (!logPath || !fs.existsSync(logPath)) {
    throw new Error('No active log file found. Start the listener first.');
  }

  let offset = fromStart ? 0 : fs.statSync(logPath).size;
  let remainder = '';
  console.log(`[android-logcat] tail=${logPath}${apiOnly ? ' apiOnly=yes' : ''}`);

  const readNewContent = () => {
    if (stopListenerOnExit && !fs.existsSync(PID_FILE)) {
      clearInterval(timer);
      process.exit(0);
    }

    if (!fs.existsSync(logPath)) {
      return;
    }

    const stat = fs.statSync(logPath);
    if (stat.size < offset) {
      offset = 0;
    }
    if (stat.size === offset) {
      return;
    }

    const stream = fs.createReadStream(logPath, { start: offset, end: stat.size - 1, encoding: 'utf8' });
    offset = stat.size;
    stream.on('data', (chunk) => {
      const lines = `${remainder}${chunk}`.split(/\r?\n/);
      remainder = lines.pop() || '';
      for (const line of lines) {
        if (!apiOnly || API_LOG_PATTERN.test(line)) {
          console.log(line);
        }
      }
    });
  };

  const timer = setInterval(readNewContent, 500);
  const stop = () => {
    clearInterval(timer);
    if (stopListenerOnExit) {
      stopListener();
    }
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  readNewContent();
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.action === 'tail' || options.action === 'tail-api') {
    tailActiveLog({ apiOnly: options.action === 'tail-api' || options.apiOnly });
    return;
  }

  if (options.action === 'stop') {
    const result = stopListener();
    console.log(`[android-logcat] stop done, killed=${result.killed}, pid=${result.previousPid ?? '-'}`);
    return;
  }

  if (options.action === 'restart') {
    stopListener();
  }

  const started = await startListener(options);
  console.log(`[android-logcat] listening pid=${started.pid} serial=${started.serial} scope=${started.scope}`);
  console.log(`[android-logcat] log=${started.logPath}`);
  console.log(`[android-logcat] err=${started.errPath}`);

  if (options.follow) {
    tailActiveLog({
      apiOnly: options.apiOnly,
      fromStart: true,
      stopListenerOnExit: true,
    });
  }
}

main().catch((error) => {
  console.error(`[android-logcat] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
