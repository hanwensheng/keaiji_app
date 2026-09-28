/** Viewer 协议与调试配置的零依赖回归测试。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  DEFAULT_RENDER_QUALITY,
  INTERACTION_QUALITY_REDUCTION_ENABLED,
  QUALITY_TUNING_LIMITS,
  RENDER_QUALITY_CONFIG,
} from './runtime-config.mjs';
import {
  CASE_3D_RUNTIME_PROTOCOL_VERSION,
  classifyCase3dRuntimeError,
  getCase3dModelSourceKind,
  isCase3dCommandForRequest,
} from './runtime-protocol.mjs';

const nativeConfigSource = readFileSync(
  new URL('../../features/case-3d/config.ts', import.meta.url),
  'utf8'
);
const runtimeSource = readFileSync(new URL('./viewer-entry.js', import.meta.url), 'utf8');
const hostSource = readFileSync(
  new URL('../../components/case-3d/case-3d-webview.tsx', import.meta.url),
  'utf8'
);
const effectStageSource = readFileSync(
  new URL('../../components/screens/craft/effect-media-stage.tsx', import.meta.url),
  'utf8'
);

test('keeps every quality preset inside the documented safety limits', () => {
  assert.equal(DEFAULT_RENDER_QUALITY, 'high');
  assert.ok(RENDER_QUALITY_CONFIG[DEFAULT_RENDER_QUALITY]);

  for (const quality of Object.values(RENDER_QUALITY_CONFIG)) {
    assert.ok(quality.pixelRatio >= QUALITY_TUNING_LIMITS.pixelRatio.hardMin);
    assert.ok(quality.pixelRatio <= QUALITY_TUNING_LIMITS.pixelRatio.hardMax);
    assert.ok(quality.textureMaxSidePx >= QUALITY_TUNING_LIMITS.textureMaxSidePx.hardMin);
    assert.ok(quality.textureMaxSidePx <= QUALITY_TUNING_LIMITS.textureMaxSidePx.hardMax);
    assert.ok(quality.textureAnisotropy >= QUALITY_TUNING_LIMITS.textureAnisotropy.hardMin);
    if (quality.interactionPixelRatio !== undefined) {
      assert.ok(quality.interactionPixelRatio <= QUALITY_TUNING_LIMITS.pixelRatio.hardMax);
    }
  }

  assert.ok(
    RENDER_QUALITY_CONFIG.high.textureMaxSidePx >=
      RENDER_QUALITY_CONFIG.balanced.textureMaxSidePx
  );
  assert.ok(
    RENDER_QUALITY_CONFIG.balanced.textureMaxSidePx >=
      RENDER_QUALITY_CONFIG.performance.textureMaxSidePx
  );
});

test('keeps custom aligned with the legacy high visual-quality settings', () => {
  assert.deepEqual(RENDER_QUALITY_CONFIG.custom, {
    pixelRatio: 2,
    textureMaxSidePx: 2048,
    textureAnisotropy: 1,
    antialias: true,
    interactionPixelRatio: 2,
  });
  assert.match(runtimeSource, /getQualityConfig\(\)\.interactionPixelRatio/);
});

test('keeps interaction quality reduction behind an explicit disabled-by-default switch', () => {
  assert.equal(INTERACTION_QUALITY_REDUCTION_ENABLED, false);
  assert.match(
    runtimeSource,
    /if \(INTERACTION_QUALITY_REDUCTION_ENABLED\) \{\s*applyQuality\(getQualityConfig\(\)\.interactionPixelRatio/
  );
  assert.match(runtimeSource, /if \(INTERACTION_QUALITY_REDUCTION_ENABLED\) applyQuality\(\);/);
});

test('keeps the visible effect model on the explicit or global quality', () => {
  assert.match(
    effectStageSource,
    /activeRenderQuality \?\? CASE_3D_DEFAULT_RENDER_QUALITY/
  );
  assert.doesNotMatch(
    effectStageSource,
    /isConservativeModelDevice \? 'performance' : CASE_3D_DEFAULT_RENDER_QUALITY/
  );
});

test('keeps the ready hint at target quality without resizing the canvas', () => {
  const renderStart = runtimeSource.indexOf('function render(timestamp)');
  const renderEnd = runtimeSource.indexOf('function invalidate()', renderStart);
  const stopStart = runtimeSource.indexOf('function stopReadyHint()');
  const hintEnd = runtimeSource.indexOf('function frameObject(object)', stopStart);

  assert.ok(renderStart >= 0 && renderEnd > renderStart);
  assert.ok(stopStart >= 0 && hintEnd > stopStart);
  assert.doesNotMatch(runtimeSource.slice(renderStart, renderEnd), /applyQuality\(/);
  assert.doesNotMatch(runtimeSource.slice(stopStart, hintEnd), /applyQuality\(/);
});

test('applies the configured pixel ratio without a platform device-pixel-ratio cap', () => {
  assert.match(runtimeSource, /renderer\.setPixelRatio\(pixelRatio\)/);
  assert.doesNotMatch(
    runtimeSource,
    /renderer\.setPixelRatio\(Math\.min\(window\.devicePixelRatio/
  );
});

test('reports the requested, default, and actually applied render quality', () => {
  assert.match(runtimeSource, /send\('case3d:quality-profile'/);
  assert.match(runtimeSource, /defaultQuality: DEFAULT_RENDER_QUALITY/);
  assert.match(runtimeSource, /const appliedPixelRatio = renderer\.getPixelRatio\(\)/);
  assert.match(runtimeSource, /appliedPixelRatio,/);
  assert.match(runtimeSource, /cssViewportWidth,/);
  assert.match(runtimeSource, /drawingBufferWidth,/);
  assert.match(runtimeSource, /interactionQualityReductionEnabled:/);
  assert.match(runtimeSource, /temporaryPixelRatioReduction:/);
  assert.match(nativeConfigSource, /import \{ DEFAULT_RENDER_QUALITY \} from '@\/assets\/case-3d-viewer\/runtime-config\.mjs'/);
  assert.match(
    nativeConfigSource,
    /CASE_3D_DEFAULT_RENDER_QUALITY: Case3dRenderQuality = DEFAULT_RENDER_QUALITY/
  );
});

test('keeps native texture preprocessing aligned with runtime quality presets', () => {
  for (const [name, quality] of Object.entries(RENDER_QUALITY_CONFIG)) {
    assert.match(
      nativeConfigSource,
      new RegExp(`\\b${name}:\\s*${quality.textureMaxSidePx}\\b`),
      `${name} textureMaxSidePx must match features/case-3d/config.ts`
    );
  }
});

test('accepts only case-3d messages for the active request', () => {
  assert.equal(CASE_3D_RUNTIME_PROTOCOL_VERSION, 1);
  assert.equal(
    isCase3dCommandForRequest({ type: 'case3d:command', requestId: 'active' }, 'active'),
    true
  );
  assert.equal(
    isCase3dCommandForRequest({ type: 'case3d:command', requestId: 'stale' }, 'active'),
    false
  );
  assert.equal(isCase3dCommandForRequest({ type: 'other', requestId: 'active' }, 'active'), false);
});

test('classifies runtime failures without exposing transport details', () => {
  assert.equal(classifyCase3dRuntimeError(new Error('texture decode failed')), 'texture');
  assert.equal(classifyCase3dRuntimeError(new Error('WebGL context lost')), 'webgl');
  assert.equal(classifyCase3dRuntimeError(new Error('load timeout')), 'timeout');
  assert.equal(classifyCase3dRuntimeError(new Error('invalid glb')), 'model');
});

test('routes local model files through the WebView-compatible reader', () => {
  assert.equal(getCase3dModelSourceKind('file:///data/user/0/app/model.glb'), 'file');
  assert.equal(getCase3dModelSourceKind('https://example.com/model.glb?signature=secret'), 'remote');
  assert.equal(getCase3dModelSourceKind('data:model/gltf-binary;base64,AA=='), 'data');
});

test('resolves external textures beside the original remote model when GLB is cached locally', () => {
  assert.ok(runtimeSource.includes('loader.parse(buffer, modelBasePath(resourceBaseUrl)'));
  assert.match(runtimeSource, /item.modelFallbackUrl || item.modelUrl/);
});

test('reads session textures through Blob URLs and reports their source details', () => {
  assert.match(runtimeSource, /request.responseType = 'arraybuffer'/);
  assert.ok(runtimeSource.includes('URL.createObjectURL(blob)'));
  assert.match(runtimeSource, /phase: 'decoded'/);
  assert.ok(runtimeSource.includes("texture decode failed: ' + label"));
});

test('hosts the native runtime from a file so iOS read access is effective', () => {
  assert.match(hostSource, /FileSystem\.writeAsStringAsync\(uri, html\)/);
  assert.match(hostSource, /Platform\.OS === 'web'/);
  assert.match(hostSource, /\? \{ uri: runtimeDocument\.uri \}/);
  assert.match(hostSource, /allowingReadAccessToURL=\{fileReadAccessUrl\}/);
});

test('reports single-model success only after stable WebGL frames', () => {
  const initializeStart = runtimeSource.indexOf('async function initializeSingle()');
  const stableFrame = runtimeSource.indexOf('await settleVisibleFrame()', initializeStart);
  const loadedEvent = runtimeSource.indexOf("send('case3d:model-loaded'", initializeStart);

  assert.ok(initializeStart >= 0);
  assert.ok(stableFrame > initializeStart);
  assert.ok(loadedEvent > stableFrame);
});

test('reveals progressive Android startup only after target quality stable frames', () => {
  const settleStart = runtimeSource.indexOf('async function settleVisibleFrame()');
  const applyTargetQuality = runtimeSource.indexOf('applyQuality();', settleStart);
  const targetStableFrame = runtimeSource.indexOf('await renderStableFrames();', applyTargetQuality);
  const revealCanvas = runtimeSource.indexOf("renderer.domElement.style.opacity = '1'", targetStableFrame);

  assert.ok(settleStart >= 0);
  assert.ok(applyTargetQuality > settleStart);
  assert.ok(targetStableFrame > applyTargetQuality);
  assert.ok(revealCanvas > targetStableFrame);
});

test('disposes a stage result that no longer owns its load token', () => {
  const ensureStart = runtimeSource.indexOf('function ensureStageModel(index)');
  const ownershipCheck = runtimeSource.indexOf('stageLoads.get(index)?.token === token', ensureStart);
  const staleDispose = runtimeSource.indexOf('disposeObject(model)', ownershipCheck);
  const sceneInsertion = runtimeSource.indexOf('scene.add(model)', staleDispose);

  assert.ok(ensureStart >= 0);
  assert.ok(ownershipCheck > ensureStart);
  assert.ok(staleDispose > ownershipCheck);
  assert.ok(sceneInsertion > staleDispose);
});

test('decodes business textures serially while the model loads in parallel', () => {
  const initializeStart = runtimeSource.indexOf('async function initializeSingle()');
  const textureTaskStart = runtimeSource.indexOf('const textureTask = (async () =>', initializeStart);
  const backgroundLoad = runtimeSource.indexOf("await loadTexture(config.backgroundTextureUri, 'background')", textureTaskStart);
  const foregroundLoad = runtimeSource.indexOf("await loadTexture(config.foregroundTextureUri, 'foreground')", backgroundLoad);
  const ringLoad = runtimeSource.indexOf("await loadTexture(config.ringTextureUri, 'ring')", foregroundLoad);
  const joinedTasks = runtimeSource.indexOf('await Promise.all([', ringLoad);
  const modelLoad = runtimeSource.indexOf('loadModel({ modelUrl:', joinedTasks);

  assert.ok(initializeStart >= 0);
  assert.ok(textureTaskStart > initializeStart);
  assert.ok(backgroundLoad > textureTaskStart);
  assert.ok(foregroundLoad > backgroundLoad);
  assert.ok(ringLoad > foregroundLoad);
  assert.ok(joinedTasks > ringLoad);
  assert.ok(modelLoad > joinedTasks);
});

test('uses the authored lighting profile for every stage scene', () => {
  assert.match(
    runtimeSource,
    /const usesAuthoredMaterials = config\.mode === 'stage' \|\| config\.renderModelAsAuthored;/
  );
});

test('keeps the grid as a camera-fixed horizontal floor independent from the model', () => {
  assert.match(runtimeSource, /box\.min\.y - maxDimension \* GRID_CONFIG\.floorGapRatio/);
  assert.match(runtimeSource, /scene\.attach\(grid\)/);
  assert.match(runtimeSource, /camera\.attach\(grid\)/);
  assert.match(runtimeSource, /scene\.add\(grid\)/);
  assert.doesNotMatch(runtimeSource, /grid\.rotation\.x/);
});

test('does not start a fallback model request after runtime disposal', () => {
  const loadStart = runtimeSource.indexOf('function loadModel(item)');
  const errorStart = runtimeSource.indexOf('const handleError = (error) =>', loadStart);
  const disposedGuard = runtimeSource.indexOf('if (disposed)', errorStart);
  const fallbackStart = runtimeSource.indexOf('if (item.modelFallbackUrl', errorStart);

  assert.ok(loadStart >= 0);
  assert.ok(errorStart > loadStart);
  assert.ok(disposedGuard > errorStart);
  assert.ok(fallbackStart > disposedGuard);
});
