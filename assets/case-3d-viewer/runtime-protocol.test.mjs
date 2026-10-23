/** Viewer 协议与调试配置的零依赖回归测试。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';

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
const modelCacheSource = readFileSync(
  new URL('../../features/app-cache/model-cache.ts', import.meta.url),
  'utf8'
);
const textureSessionSource = readFileSync(
  new URL('../../features/case-3d/texture-session.ts', import.meta.url),
  'utf8'
);

test('keeps the DIY background visible over the phone body without moving either printable layer', () => {
  const start = runtimeSource.indexOf('  function replacePrintableMaterial(');
  const end = runtimeSource.indexOf('\n  /**', start);
  const replaceMaterial = new Function('THREE', 'normalizeName', 'retainDetachedMaterial',
    runtimeSource.slice(start, end) + '; return replacePrintableMaterial;')(
    THREE, (name) => name.trim().toLowerCase(), () => {}
  );
  const texture = new THREE.Texture();
  for (const [name, order, depthTest] of [[' Background ', 20, false], ['foreground', 30, true]]) {
    const node = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshBasicMaterial());
    node.name = name;
    node.position.set(1, 2, 3);
    const geometry = node.geometry;
    const sourceMaterial = node.material;
    assert.equal(replaceMaterial({}, node, texture, 1, order), true);
    assert.equal(node.material.depthTest, depthTest);
    assert.equal(node.material.depthWrite, false);
    assert.equal(node.material.side, THREE.FrontSide);
    assert.equal(node.material.map, texture);
    assert.equal(node.renderOrder, order);
    assert.deepEqual(node.position.toArray(), [1, 2, 3]);
    assert.equal(node.geometry, geometry);
    node.material.dispose();
    sourceMaterial.dispose();
    geometry.dispose();
  }
  texture.dispose();
});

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

test('keeps custom as the legacy high-fidelity preset above the current default', () => {
  assert.deepEqual(RENDER_QUALITY_CONFIG.custom, {
    pixelRatio: 2,
    textureMaxSidePx: 2048,
    textureAnisotropy: 8,
    antialias: true,
    interactionPixelRatio: 2,
  });
  // custom 是旧查看器高保真兼容档：纹理上限与各向异性都高于当前默认档 high。
  assert.ok(RENDER_QUALITY_CONFIG.custom.textureMaxSidePx > RENDER_QUALITY_CONFIG.high.textureMaxSidePx);
  assert.ok(RENDER_QUALITY_CONFIG.custom.textureAnisotropy > RENDER_QUALITY_CONFIG.high.textureAnisotropy);
  assert.match(runtimeSource, /getQualityConfig\(\)\.interactionPixelRatio/);
  // 画质等级映射必须让 custom 高于默认档，否则 custom 会被误报为「已降级」。
  const rankStart = runtimeSource.indexOf('const qualityRank = {');
  const rankEnd = runtimeSource.indexOf('};', rankStart);
  const rankSource = runtimeSource.slice(rankStart, rankEnd);
  const rankOf = (name) => Number(rankSource.match(new RegExp(`${name}: (\\d+)`))?.[1]);
  assert.ok(rankOf('custom') > rankOf('high'), 'custom must rank above the default quality');
  assert.ok(rankOf('high') > rankOf('balanced'));
  assert.ok(rankOf('balanced') > rankOf('performance'));
  assert.ok(rankOf('performance') > rankOf('low'));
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
  // 读权限根必须覆盖模型缓存与运行时宿主目录两层（app-cache/），不能收窄到宿主子目录，
  // 否则 iOS 会按前缀判定拒绝读取 app-cache/model-assets/ 下的会话纹理（status 0）。
  assert.match(hostSource, /const fileReadAccessUrl = getAppCacheRootUri\(\)/);
  // 写入目标仍是宿主子目录，且两个用途不得退化回同一个变量。
  assert.match(hostSource, /const runtimeHostUri = getCase3dRuntimeHostUri\(\)/);
  assert.match(hostSource, /createRuntimeDocument\(runtimeHostUri, fileName, runtimeHtml\)/);
  assert.doesNotMatch(hostSource, /const fileReadAccessUrl = getCase3dRuntimeHostUri\(\)/);
  assert.match(modelCacheSource, /export function getAppCacheRootUri\(\)/);
});

test('writes the large viewer bundle once and keeps only a light entry document per preview', () => {
  // Bundle 文本按内容哈希命名，命中时只登记不重写；入口文档只引用脚本文件与轻量配置。
  assert.match(hostSource, /async function ensureBundleScriptFile\(/);
  assert.match(hostSource, /RUNTIME_BUNDLE_PREFIX\}\$\{hashString\(bundleSource\)\}\.js/);
  assert.match(hostSource, /function buildRuntimeEntryDocument\(/);
  assert.match(hostSource, /window\.__case3dConfig = \$\{serialize\(config\)\}/);
  assert.match(hostSource, /<script src="\.\/\$\{bundleScriptName\}"><\/script>/);
  // 文档键保留原有失效语义（配置 + Bundle 版本），但文件入口下改复用脚本文件名。
  assert.match(hostSource, /const runtimeDocumentKey = useMemo\(/);
  assert.match(hostSource, /const bundleVersionKey = prefersFileHost/);
  assert.match(hostSource, /\? bundleScriptName \?\? ''/);
  assert.match(hostSource, /\$\{hashString\(serialize\(config\)\)\}:\$\{bundleVersionKey\}/);
  // 文件入口在限定时间内没有收到 Runtime 事件时回退内联文档。
  assert.match(hostSource, /setRuntimeFileUnavailable\(true\)/);
  assert.match(hostSource, /RUNTIME_FILE_FALLBACK_MS/);
  assert.match(runtimeSource, /function bootstrap\(\)/);
  assert.match(runtimeSource, /window\.Case3dViewerRuntime = \{ createRuntime, bootstrap \}/);
});

test('settles the bundle script before the inline fallback document', () => {
  // 脚本文件必须与 bundleSource 在同一批状态更新中落地，否则本次挂载会先写一版内联文档
  // （整份 Bundle 写入）再被文件入口替换，等于把 S2 要消掉的写入开销做两遍。
  const loadStart = hostSource.indexOf('loadCase3dViewerBundleSource()');
  const scriptReady = hostSource.indexOf('await ensureBundleScriptFile(hostRoot, source)', loadStart);
  const setSource = hostSource.indexOf('setBundleSource(source)', scriptReady);

  assert.ok(loadStart >= 0 && scriptReady > loadStart && setSource > scriptReady);
  assert.match(hostSource, /if \(scriptName\) setBundleScriptName\(scriptName\);/);
});

test('keeps the runtime host directory separate from the trimmable model cache', () => {
  // 模型缓存裁剪与 3D 运行时宿主目录必须分目录，否则裁剪可能删掉正在使用的入口文档。
  assert.match(modelCacheSource, /const MODEL_CACHE_DIR = 'model-assets'/);
  assert.match(modelCacheSource, /return root \? `\$\{root\}\$\{MODEL_CACHE_DIR\}\/` : ''/);
  assert.match(hostSource, /const RUNTIME_HOST_DIR = 'case3d-runtime\/'/);
  assert.match(hostSource, /cleanupOrphanRuntimeDocuments\(hostRoot\)/);
  // 孤儿清理由「每进程一次」改为有节流的有界重复执行。
  assert.match(hostSource, /ORPHAN_CLEANUP_INTERVAL_MS/);
});

test('does not bundle unused non-GLB loaders', () => {
  assert.doesNotMatch(runtimeSource, /FBXLoader/);
  assert.doesNotMatch(runtimeSource, /OBJLoader/);
  assert.doesNotMatch(runtimeSource, /STLLoader/);
  assert.match(runtimeSource, /function createLoader\(\) \{\s*return new GLTFLoader\(\);/);
});

test('keeps update-options away from runtime quality changes', () => {
  const updateStart = runtimeSource.indexOf("if (message.type === 'case3d:update-options')");
  const commandBranch = runtimeSource.indexOf("if (message.type !== 'case3d:command')", updateStart);
  const updateSource = runtimeSource.slice(updateStart, commandBranch);

  assert.ok(updateStart >= 0 && commandBranch > updateStart);
  // R4：画质不支持运行期变更，载荷里的 renderQuality 不得生效。
  assert.doesNotMatch(updateSource, /config\.renderQuality = message\.renderQuality/);
  assert.doesNotMatch(updateSource, /applyQuality\(/);
  // R3：取景参数变化必须重新取景。
  assert.match(updateSource, /frameObject\(activeModel\)/);
});

test('bounds every stable-frame wait so a paused runtime cannot hang the load', () => {
  const initializeStart = runtimeSource.indexOf('function waitForAnimationFrame()');
  const timeoutStart = runtimeSource.indexOf('STARTUP_CONFIG.stableFrameTimeoutMs', initializeStart);
  const waiterRegistration = runtimeSource.indexOf('frameWaiters.add(settle)', timeoutStart);

  assert.ok(initializeStart >= 0);
  assert.ok(timeoutStart > initializeStart, 'stable frame waits need a timeout budget');
  assert.ok(waiterRegistration > timeoutStart);
  // pause 必须显式中断在途等待，而不是等到 rAF 被节流后无限挂起。
  assert.match(runtimeSource, /for \(const settle of \[\.\.\.frameWaiters\]\) settle\(\);/);
  assert.match(runtimeSource, /if \(animationFrame !== null\) cancelAnimationFrame\(animationFrame\)/);
});

test('drops duplicated and unreferenced model cache helpers', () => {
  assert.doesNotMatch(modelCacheSource, /getCachedModelUriSnapshot/);
  assert.doesNotMatch(modelCacheSource, /resolveCachedModelUriFast/);
  // 未命中与查询失败合并到同一出口，不再各写一份重复实现。
  const resolveCachedStart = modelCacheSource.indexOf('export function resolveCachedModelUri(');
  const resolveCachedEnd = modelCacheSource.indexOf('export async function prefetchModelUris(', resolveCachedStart);
  assert.ok(resolveCachedStart >= 0 && resolveCachedEnd > resolveCachedStart);
  assert.equal(
    (modelCacheSource
      .slice(resolveCachedStart, resolveCachedEnd)
      .match(/resolveCachedModelFileUri\(normalizedUri, priority, resourceKind\)/g) || []).length,
    1,
    'resolveCachedModelUri must keep a single miss path'
  );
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
  const modelTaskStart = runtimeSource.indexOf('const modelTask = loadModel(', initializeStart);
  const backgroundLoad = runtimeSource.indexOf("await loadTexture(config.backgroundTextureUri, 'background')", modelTaskStart);
  const foregroundLoad = runtimeSource.indexOf("await loadTexture(config.foregroundTextureUri, 'foreground')", backgroundLoad);
  const modelWait = runtimeSource.indexOf('await modelTask', foregroundLoad);
  const ringLoad = runtimeSource.indexOf("await loadTexture(config.ringTextureUri, 'ring')", modelWait);

  assert.ok(initializeStart >= 0);
  assert.ok(modelTaskStart > initializeStart);
  assert.ok(backgroundLoad > modelTaskStart);
  assert.ok(foregroundLoad > backgroundLoad);
  assert.ok(modelWait > foregroundLoad);
  assert.ok(ringLoad > modelWait);
});

test('releases the background ImageBitmap before decoding the magnetic-ring texture', () => {
  const initializeStart = runtimeSource.indexOf('async function initializeSingle()');
  const backgroundTextureBuild = runtimeSource.indexOf('const backgroundTexture = hasBackgroundMesh', initializeStart);
  const earlyRelease = runtimeSource.indexOf('releaseDecodedTexture(backgroundRaw)', backgroundTextureBuild);
  const ringLoad = runtimeSource.indexOf("await loadTexture(config.ringTextureUri, 'ring')", backgroundTextureBuild);

  assert.ok(backgroundTextureBuild >= 0);
  assert.ok(earlyRelease > backgroundTextureBuild);
  assert.ok(ringLoad > earlyRelease);
  // 只有单 Mesh 模型或前景/圆环都缺失时才需要继续持有背景原图。
  assert.match(runtimeSource, /backgroundRawNeededLater/);
  // 圆环图层必须在 ringRaw 解码之后才组装，避免读取未初始化的变量。
  const layers = runtimeSource.indexOf('const foregroundLayers = config.foregroundTextureUnderRing', initializeStart);
  assert.ok(layers > ringLoad, 'foregroundLayers must be built after ringRaw is decoded');
});

test('keeps Android on a direct file decode with an automatic Blob fallback', () => {
  const loadStart = runtimeSource.indexOf('function loadTexture(uri, label');
  const directBranch = runtimeSource.indexOf("path: 'direct'", loadStart);
  const fallback = runtimeSource.indexOf('return loadTextureViaBlob(uri, label)', directBranch);

  assert.ok(loadStart >= 0);
  assert.ok(directBranch > loadStart);
  assert.ok(fallback > directBranch);
  assert.match(runtimeSource, /DIRECT_TEXTURE_DECODE_ENABLED = \/Android\/i\.test/);
  assert.match(runtimeSource, /phase: 'direct-fallback'/);
});

test('uses the authored lighting profile for every stage scene', () => {
  assert.match(
    runtimeSource,
    /const usesAuthoredMaterials = config\.mode === 'stage' \|\| config\.renderModelAsAuthored;/
  );
});

test('runs model and image downloads on separate queues with concurrency above one', () => {
  const [, modelConcurrency, imageConcurrency] = modelCacheSource.match(
    /MAX_CONCURRENT_DOWNLOADS_BY_KIND: Record<ModelCacheResourceKind, number> = \{\s*model: (\d+),\s*image: (\d+),\s*\};/
  );
  assert.ok(Number(modelConcurrency) >= 2, 'model downloads must not be limited to a single slot');
  assert.ok(Number(imageConcurrency) >= 1, 'image queue must have at least one slot');
  assert.match(modelCacheSource, /const downloadQueues: Record<ModelCacheResourceKind, ModelDownloadQueueState> = \{/);
  assert.match(modelCacheSource, /for \(const queue of Object\.values\(downloadQueues\)\)/);
});

test('lets a high-priority download preempt the pending normal delay', () => {
  const enqueueStart = modelCacheSource.indexOf('function enqueueModelDownload(');
  const highBranch = modelCacheSource.indexOf("if (priority === 'high') {", enqueueStart);
  const unshift = modelCacheSource.indexOf('queue.pending.unshift(runTask)', highBranch);
  const immediateRun = modelCacheSource.indexOf('runNextModelDownload(resourceKind)', unshift);

  assert.ok(enqueueStart >= 0);
  assert.ok(highBranch > enqueueStart);
  assert.ok(unshift > highBranch);
  assert.ok(immediateRun > unshift);
  assert.match(modelCacheSource, /const NORMAL_MODEL_DOWNLOAD_DELAY_MS = 1200;/);
  assert.match(modelCacheSource, /function clearNormalDownloadTimer\(queue: ModelDownloadQueueState\)/);
});

test('fills every free download slot instead of releasing one task per completion', () => {
  const runStart = modelCacheSource.indexOf('function runNextModelDownload(');
  const whileLoop = modelCacheSource.indexOf('while (queue.active < maxConcurrent) {', runStart);
  const shiftTask = modelCacheSource.indexOf('const nextTask = queue.pending.shift();', whileLoop);
  const increment = modelCacheSource.indexOf('queue.active += 1;', shiftTask);

  assert.ok(runStart >= 0);
  assert.ok(whileLoop > runStart);
  assert.ok(shiftTask > whileLoop);
  assert.ok(increment > shiftTask);
});

test('downsamples textures at decode time and keeps the resize path as a fallback', () => {
  assert.match(textureSessionSource, /Image\.loadAsync\(sourceUri, \{ maxWidth: maxSidePx, maxHeight: maxSidePx \}\)/);
  assert.match(textureSessionSource, /if \(!outputImage && !usedDownsampledDecode\) \{/);
  assert.match(textureSessionSource, /resizedContext\.resize\(/);
  assert.match(textureSessionSource, /decodePath: usedDownsampledDecode \? 'downsampled' : 'fallback'/);
});

test('renames the encoded texture into the session directory instead of copying it', () => {
  assert.match(textureSessionSource, /await FileSystem\.moveAsync\(\{ from: result\.uri, to: targetUri \}\)/);
  assert.ok(
    textureSessionSource.indexOf('moveAsync') < textureSessionSource.indexOf('FileSystem.copyAsync({ from: result.uri, to: targetUri })'),
    'moveAsync must be attempted before the copy fallback'
  );
});

test('keeps 3D trace logging behind the dedicated runtime trace switch', () => {
  assert.match(hostSource, /import \{ case3dTrace, debugLog \} from '@\/api'/);
  assert.match(hostSource, /case3dTrace\('3D运行时', '分段耗时', \{/);
  assert.match(hostSource, /timing\.reportedSegment = true;/);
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
