const esbuild = require('esbuild');
const path = require('path');

async function main() {
  const projectRoot = path.resolve(__dirname, '..');

  await esbuild.build({
    entryPoints: [path.join(projectRoot, 'assets/phone-case-viewer/viewer-entry.js')],
    bundle: true,
    format: 'iife',
    globalName: 'PhoneCaseViewerBundle',
    minify: true,
    sourcemap: false,
    target: ['es2020'],
    outfile: path.join(projectRoot, 'assets/phone-case-viewer/phone-case-viewer.bundle'),
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
