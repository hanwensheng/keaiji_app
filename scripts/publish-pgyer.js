#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const PGYER_API_BASE = 'https://www.pgyer.com/apiv2/app';
const DEFAULT_ANDROID_DIR = path.join(process.cwd(), 'tmp', 'local-builds');
const DEFAULT_IOS_ARTIFACT = path.join(process.cwd(), 'tmp', 'local-ios-builds', 'keaiji-preview-ipa.ipa');
const DEFAULT_POLL_INTERVAL_MS = 4000;
const DEFAULT_POLL_TIMEOUT_MS = 5 * 60 * 1000;

function loadEnvFile(filePath, optional = false) {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    if (!optional) {
      log(`Env file not found; skipping: ${resolvedPath}`);
    }
    return;
  }

  for (const rawLine of fs.readFileSync(resolvedPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const separatorIndex = line.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function loadPublishEnv() {
  loadEnvFile('.env.production', true);
  loadEnvFile('.env.production.local', true);
}

function printHelp() {
  console.log(`
Upload locally built Android/iOS packages to PGYER and wait until each release is published.

Usage:
  npm run pgyer:publish
  npm run pgyer:publish:android
  npm run pgyer:publish:ios
  npm run pgyer:publish -- --notes "修复若干问题"

Required environment:
  PGYER_API_KEY                 API Key from the PGYER account. Keep it in .env.production.local.

Optional environment:
  PGYER_UPDATE_DESCRIPTION      Release notes. Command line --notes takes precedence.
  PGYER_INSTALL_TYPE            1 public (default), 2 password, 3 invite-only.
  PGYER_PASSWORD                Required when PGYER_INSTALL_TYPE=2.
  PGYER_DESCRIPTION             App description.
  PGYER_INSTALL_DATE            1 time-limited, 2 permanent. Omit to retain PGYER setting.
  PGYER_INSTALL_START_DATE      Start date for a time-limited release, YYYY-MM-DD.
  PGYER_INSTALL_END_DATE        End date for a time-limited release, YYYY-MM-DD.
  PGYER_CHANNEL_SHORTCUT        Existing PGYER channel short link to update.
  PGYER_ANDROID_APK_DIR         Android APK directory, default: tmp/local-builds.
  PGYER_IOS_ARTIFACT            iOS IPA path, default: tmp/local-ios-builds/keaiji-preview-ipa.ipa.
  PGYER_POLL_INTERVAL_MS        Release polling interval, default: 4000.
  PGYER_POLL_TIMEOUT_MS         Maximum release wait, default: 300000.

Flags:
  --platform <all|android|ios>  Package(s) to publish. Default: all.
  --notes <text>                Release notes for this upload.
  --android-file <path>         Exact Android APK path; skips newest-file selection.
  --ios-file <path>             Exact iOS IPA path; skips default IPA path.
  --dry-run                     Validate and print selected package(s); no network request.
  --help, -h                    Show this help.
`);
}

function parseArgs(argv) {
  const options = {
    platform: 'all',
    notes: process.env.PGYER_UPDATE_DESCRIPTION || '',
    androidFile: '',
    iosFile: '',
    dryRun: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];

    if (arg === '--platform' && next) {
      options.platform = next;
      index += 1;
    } else if (arg === '--notes' && next !== undefined) {
      options.notes = next;
      index += 1;
    } else if (arg === '--android-file' && next) {
      options.androidFile = path.resolve(next);
      index += 1;
    } else if (arg === '--ios-file' && next) {
      options.iosFile = path.resolve(next);
      index += 1;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!['all', 'android', 'ios'].includes(options.platform)) {
    throw new Error(`--platform must be all, android, or ios: ${options.platform}`);
  }

  return options;
}

function log(message) {
  console.log(`[pgyer] ${message}`);
}

function requirePositiveInteger(value, label, fallback) {
  const rawValue = value || fallback;
  const number = Number(rawValue);
  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(`${label} must be a positive integer: ${rawValue}`);
  }
  return number;
}

function ensureFile(filePath, label) {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`${label} was not found: ${resolvedPath}`);
  }
  if (!fs.statSync(resolvedPath).isFile()) {
    throw new Error(`${label} is not a file: ${resolvedPath}`);
  }
  return resolvedPath;
}

function findNewestApk(directory) {
  const resolvedDirectory = path.resolve(directory);
  if (!fs.existsSync(resolvedDirectory)) {
    throw new Error(`Android APK directory was not found: ${resolvedDirectory}`);
  }

  const candidates = fs
    .readdirSync(resolvedDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.apk'))
    .map((entry) => {
      const filePath = path.join(resolvedDirectory, entry.name);
      return { filePath, modifiedAt: fs.statSync(filePath).mtimeMs };
    })
    .sort((left, right) => right.modifiedAt - left.modifiedAt);

  if (candidates.length === 0) {
    throw new Error(`No .apk file was found in: ${resolvedDirectory}`);
  }

  return candidates[0].filePath;
}

function resolveArtifacts(options) {
  const artifacts = [];

  if (options.platform === 'all' || options.platform === 'android') {
    const androidPath = options.androidFile || findNewestApk(process.env.PGYER_ANDROID_APK_DIR || DEFAULT_ANDROID_DIR);
    artifacts.push({ platform: 'android', filePath: ensureFile(androidPath, 'Android APK') });
  }

  if (options.platform === 'all' || options.platform === 'ios') {
    const iosPath = options.iosFile || process.env.PGYER_IOS_ARTIFACT || DEFAULT_IOS_ARTIFACT;
    artifacts.push({ platform: 'ios', filePath: ensureFile(iosPath, 'iOS IPA') });
  }

  return artifacts;
}

function requireApiKey(dryRun) {
  const apiKey = process.env.PGYER_API_KEY || '';
  if (!apiKey && !dryRun) {
    throw new Error('PGYER_API_KEY is required. Put it in .env.production.local or export it before publishing.');
  }
  return apiKey;
}

function createUploadOptions(apiKey, notes) {
  const installType = process.env.PGYER_INSTALL_TYPE || '1';
  if (!['1', '2', '3'].includes(installType)) {
    throw new Error(`PGYER_INSTALL_TYPE must be 1, 2, or 3: ${installType}`);
  }
  if (installType === '2' && !process.env.PGYER_PASSWORD) {
    throw new Error('PGYER_PASSWORD is required when PGYER_INSTALL_TYPE=2.');
  }

  const fields = {
    _api_key: apiKey,
    buildInstallType: installType,
    buildPassword: process.env.PGYER_PASSWORD || '',
    buildDescription: process.env.PGYER_DESCRIPTION || '',
    buildUpdateDescription: notes,
    buildInstallDate: process.env.PGYER_INSTALL_DATE || '',
    buildInstallStartDate: process.env.PGYER_INSTALL_START_DATE || '',
    buildInstallEndDate: process.env.PGYER_INSTALL_END_DATE || '',
    buildChannelShortcut: process.env.PGYER_CHANNEL_SHORTCUT || '',
  };

  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ''));
}

async function requestJson(url, options, description) {
  const response = await fetch(url, options);
  const text = await response.text();
  let payload;

  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${description} returned invalid JSON (HTTP ${response.status}).`);
  }

  if (!response.ok || payload.code !== 0) {
    throw new Error(`${description} failed: ${payload.message || `HTTP ${response.status}`}`);
  }

  return payload.data;
}

async function getUploadToken(artifact, uploadOptions) {
  const body = new URLSearchParams({ ...uploadOptions, buildType: artifact.platform });
  const data = await requestJson(
    `${PGYER_API_BASE}/getCOSToken`,
    { method: 'POST', body },
    `${artifact.platform} upload credential request`,
  );

  if (!data?.key || !data?.endpoint || !data?.params || typeof data.params !== 'object') {
    throw new Error(`${artifact.platform} upload credential response is missing key, endpoint, or params.`);
  }

  return data;
}

async function uploadArtifact(artifact, token) {
  const form = new FormData();
  for (const [key, value] of Object.entries(token.params)) {
    if (value !== undefined && value !== null) {
      form.append(key, String(value));
    }
  }
  form.set('key', String(token.params.key || token.key));
  form.set('x-cos-meta-file-name', path.basename(artifact.filePath));
  form.set('file', new Blob([fs.readFileSync(artifact.filePath)]), path.basename(artifact.filePath));

  log(`Uploading ${artifact.platform}: ${path.basename(artifact.filePath)}`);
  const response = await fetch(token.endpoint, { method: 'POST', body: form });
  if (response.status !== 204) {
    const detail = (await response.text()).trim();
    throw new Error(`${artifact.platform} file upload failed (HTTP ${response.status})${detail ? `: ${detail}` : ''}`);
  }
}

async function waitForPublish(artifact, apiKey, buildKey, intervalMs, timeoutMs) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const query = new URLSearchParams({ _api_key: apiKey, buildKey });
    const response = await fetch(`${PGYER_API_BASE}/buildInfo?${query.toString()}`);
    const payload = await response.json().catch(() => ({}));

    if (response.ok && payload.code === 0) {
      const build = payload.data || {};
      log(`${artifact.platform} published: ${build.buildShortcutUrl ? `https://www.pgyer.com/${build.buildShortcutUrl}` : build.buildKey || buildKey}`);
      if (build.buildQRCodeURL) {
        log(`${artifact.platform} QR code: ${build.buildQRCodeURL}`);
      }
      return build;
    }

    if (payload.code !== 1247) {
      throw new Error(`${artifact.platform} publish failed: ${payload.message || `HTTP ${response.status}`}`);
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(`${artifact.platform} publish timed out after ${Math.round(timeoutMs / 1000)} seconds. The file may still be processing on PGYER.`);
}

async function publishArtifact(artifact, apiKey, uploadOptions, intervalMs, timeoutMs) {
  const token = await getUploadToken(artifact, uploadOptions);
  await uploadArtifact(artifact, token);
  return waitForPublish(artifact, apiKey, token.key, intervalMs, timeoutMs);
}

async function main() {
  loadPublishEnv();
  const options = parseArgs(process.argv.slice(2));
  const artifacts = resolveArtifacts(options);
  const apiKey = requireApiKey(options.dryRun);
  const uploadOptions = createUploadOptions(apiKey, options.notes);
  const intervalMs = requirePositiveInteger(process.env.PGYER_POLL_INTERVAL_MS, 'PGYER_POLL_INTERVAL_MS', DEFAULT_POLL_INTERVAL_MS);
  const timeoutMs = requirePositiveInteger(process.env.PGYER_POLL_TIMEOUT_MS, 'PGYER_POLL_TIMEOUT_MS', DEFAULT_POLL_TIMEOUT_MS);

  artifacts.forEach((artifact) => {
    const sizeMiB = (fs.statSync(artifact.filePath).size / 1024 / 1024).toFixed(1);
    log(`Selected ${artifact.platform}: ${artifact.filePath} (${sizeMiB} MiB)`);
  });

  if (options.dryRun) {
    log('Dry run complete. No package was uploaded.');
    return;
  }

  for (const artifact of artifacts) {
    await publishArtifact(artifact, apiKey, uploadOptions, intervalMs, timeoutMs);
  }
}

main().catch((error) => {
  console.error(`[pgyer] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
