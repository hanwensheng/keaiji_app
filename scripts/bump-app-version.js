#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const rootDirectory = process.cwd();
const packagePath = path.join(rootDirectory, 'package.json');
const appConfigPath = path.join(rootDirectory, 'app.json');
const packageLockPath = path.join(rootDirectory, 'package-lock.json');
const level = process.argv.includes('--minor') ? 'minor' : 'patch';
const dryRun = process.argv.includes('--dry-run');
const reuseLocalBuildWindow = process.argv.includes('--reuse-local-build-window');
const setVersionIndex = process.argv.indexOf('--set');
const requestedVersion = setVersionIndex === -1 ? null : process.argv[setVersionIndex + 1];
const localBuildWindowMs = 10 * 60 * 1000;
const localBuildWindowStatePath = path.join(rootDirectory, 'tmp', 'local-build-version-window.json');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function readLocalBuildWindowState() {
  try {
    return JSON.parse(fs.readFileSync(localBuildWindowStatePath, 'utf8'));
  } catch {
    return null;
  }
}

function isReusableLocalBuildVersion(state, currentVersion) {
  return Boolean(
    state &&
      state.version === currentVersion &&
      typeof state.bumpedAt === 'number' &&
      Date.now() - state.bumpedAt >= 0 &&
      Date.now() - state.bumpedAt < localBuildWindowMs
  );
}

function writeLocalBuildWindowState(version) {
  fs.mkdirSync(path.dirname(localBuildWindowStatePath), { recursive: true });
  writeJson(localBuildWindowStatePath, { version, bumpedAt: Date.now() });
}

function incrementVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);

  if (!match) {
    throw new Error(`Unsupported app version: ${version}. Expected x.y.z.`);
  }

  const [, major, minor, patch] = match.map(Number);

  if (level === 'minor') {
    return `${major}.${minor + 1}.0`;
  }

  return `${major}.${minor}.${patch + 1}`;
}

const packageJson = readJson(packagePath);
const appJson = readJson(appConfigPath);
const currentVersion = packageJson.version || appJson.expo?.version;

if (setVersionIndex !== -1 && !/^\d+\.\d+\.\d+$/.test(requestedVersion || '')) {
  throw new Error('Expected --set followed by a version in x.y.z format.');
}

if (requestedVersion === null && reuseLocalBuildWindow && isReusableLocalBuildVersion(readLocalBuildWindowState(), currentVersion)) {
  console.log(`[app-version] reuse ${currentVersion} within local build window`);
  process.exit(0);
}

const nextVersion = requestedVersion ?? incrementVersion(currentVersion);

if (dryRun) {
  console.log(`[app-version] ${currentVersion} -> ${nextVersion}`);
  process.exit(0);
}

packageJson.version = nextVersion;
appJson.expo = {
  ...appJson.expo,
  version: nextVersion,
};

writeJson(packagePath, packageJson);
writeJson(appConfigPath, appJson);

if (fs.existsSync(packageLockPath)) {
  const packageLock = readJson(packageLockPath);
  packageLock.version = nextVersion;

  if (packageLock.packages?.['']) {
    packageLock.packages[''].version = nextVersion;
  }

  writeJson(packageLockPath, packageLock);
}

if (reuseLocalBuildWindow) {
  writeLocalBuildWindowState(nextVersion);
}

console.log(`[app-version] ${currentVersion} -> ${nextVersion}`);
