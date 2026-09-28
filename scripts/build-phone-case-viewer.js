const esbuild = require('esbuild');
const path = require('path');

async function main() {
  const projectRoot = path.resolve(__dirname, '..');

  await esbuild.build({
    entryPoints: [path.join(projectRoot, 'assets/case-3d-viewer/viewer-entry.js')],
    bundle: true,
    format: 'iife',
    globalName: 'Case3dViewerBundle',
    minify: true,
    sourcemap: false,
    target: ['es2020'],
    outfile: path.join(projectRoot, 'assets/case-3d-viewer/case-3d-viewer.bundle'),
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
