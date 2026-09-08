import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Asset } from 'expo-asset';
import { useIsFocused } from '@react-navigation/native';
import type { ViewStyle } from 'react-native';
import { ActivityIndicator, AppState, Platform, Pressable, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api';
import {
  getModelCacheReadAccessUri,
  refreshCachedModelUri,
  resolveCachedDeviceAssetUri,
  resolveCachedModelUri,
} from '@/features/app-cache/model-cache';
import { resolveBoundedPreviewTextureDataUri } from '@/features/phone-case/preview-texture';
import { useDesignScale } from '@/hooks/use-design-scale';
import { readFileBase64, readFileText } from '@/utils/file-system';
import { withTimeoutFallback } from '@/utils/promise-timeout';

type PhoneCaseModelViewerProps = {
  modelUrl: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  foregroundTextureUnderRing?: boolean;
  ringTextureUri?: string;
  renderModelAsAuthored?: boolean;
  allowZRotation?: boolean;
  autoRotateOnReady?: boolean;
  cameraFitScale?: number;
  modelViewportOffsetX?: number;
  resetSignal?: number;
  backgroundColor?: string;
  presentationMode?: 'default' | 'black' | 'blackGrid' | 'transparent';
  renderQuality?: 'high' | 'balanced' | 'performance' | 'low';
  modelCacheStrategy?: 'fast' | 'cache-first' | 'smart';
  usingDefaultModel?: boolean;
  onDoublePress?: () => void;
  style?: ViewStyle;
  onModelStateChange?: (state: 'loading' | 'loaded' | 'failed') => void;
};

// Metro assets are still loaded through require in React Native.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const VIEWER_BUNDLE_ASSET = require('@/assets/phone-case-viewer/phone-case-viewer.bundle');
let viewerBundleSourcePromise: Promise<string> | null = null;
const textureDataUriCache = new Map<string, Promise<string | undefined>>();
const loadedViewerSignatures = new Set<string>();
// module 级纹理缓存会随"每次预览新导出的 tmpfile uri"持续累积,设上限按插入序淘汰最旧,
// 避免长会话内存缓慢增长。条目数为约定期,超限仅淘汰最旧项,不阻塞任何流程。
const MAX_TEXTURE_DATA_URI_CACHE_ENTRIES = 60;

function cacheTextureDataUri(uri: string, promise: Promise<string | undefined>) {
  if (textureDataUriCache.has(uri)) {
    textureDataUriCache.delete(uri);
  }
  if (textureDataUriCache.size >= MAX_TEXTURE_DATA_URI_CACHE_ENTRIES) {
    const oldestKey = textureDataUriCache.keys().next().value;
    if (oldestKey !== undefined) {
      textureDataUriCache.delete(oldestKey);
    }
  }
  textureDataUriCache.set(uri, promise);
}

const VIEWER_LOAD_WATCHDOG_MS = 45000;
// cache-first 首次下载窗口:太小会让正常首下载反复放弃本地缓存改由 WebView 直连远端
// (同文件下载两遍);过大又回到"弱网下载挂住无限 loading"。10s 兼顾两者,真正确保
// downloadAsync 有界的根治在 model-cache 层(断点/超时),属于后续 P1。
const MODEL_URL_RESOLVE_TIMEOUT_MS = 10000;
const TEXTURE_FETCH_TIMEOUT_MS = 15000;

function buildViewerSignature({
  modelUrl,
  baseTextureUri,
  caseMaterialTextureUri,
  backgroundTextureUri,
  backgroundLayerOpacity,
  foregroundTextureUri,
  foregroundTextureUnderRing,
  ringTextureUri,
  renderModelAsAuthored,
}: Pick<
  PhoneCaseModelViewerProps,
  | 'modelUrl'
  | 'baseTextureUri'
  | 'caseMaterialTextureUri'
  | 'backgroundTextureUri'
  | 'backgroundLayerOpacity'
  | 'foregroundTextureUri'
  | 'foregroundTextureUnderRing'
  | 'ringTextureUri'
  | 'renderModelAsAuthored'
>) {
  return [
    modelUrl,
    baseTextureUri ?? '',
    caseMaterialTextureUri ?? '',
    backgroundTextureUri ?? '',
    backgroundLayerOpacity ?? '',
    foregroundTextureUri ?? '',
    foregroundTextureUnderRing ? 'under-ring' : 'over-ring',
    ringTextureUri ?? '',
    renderModelAsAuthored ? 'authored' : 'mapped',
  ].join('|');
}

export function hasLoadedPhoneCaseViewerPreview(
  options: Pick<
    PhoneCaseModelViewerProps,
    | 'modelUrl'
    | 'baseTextureUri'
    | 'caseMaterialTextureUri'
    | 'backgroundTextureUri'
    | 'backgroundLayerOpacity'
    | 'foregroundTextureUri'
    | 'foregroundTextureUnderRing'
    | 'ringTextureUri'
    | 'renderModelAsAuthored'
  >
) {
  return loadedViewerSignatures.has(buildViewerSignature(options));
}

export async function loadPhoneCaseViewerBundleSource() {
  if (!viewerBundleSourcePromise) {
    viewerBundleSourcePromise = (async () => {
      const asset = Asset.fromModule(VIEWER_BUNDLE_ASSET);
      await asset.downloadAsync();
      return readFileText(asset.localUri ?? asset.uri);
    })();
  }

  return viewerBundleSourcePromise;
}

/** Warms the bundled Three.js runtime before a 3D WebView mounts. */
export function preloadPhoneCaseViewerBundle() {
  return loadPhoneCaseViewerBundleSource().then(() => undefined).catch(() => undefined);
}

function serialize(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function resolveTextureMimeType(uri: string) {
  const normalized = uri.split('?')[0]?.split('#')[0]?.toLowerCase() ?? '';

  if (normalized.endsWith('.jpg') || normalized.endsWith('.jpeg')) {
    return 'image/jpeg';
  }

  if (normalized.endsWith('.webp')) {
    return 'image/webp';
  }

  return 'image/png';
}

async function fetchTextureAsDataUri(uri: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEXTURE_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(uri, { signal: controller.signal });

    if (!response.ok) {
      throw new Error(`texture request failed: ${response.status}`);
    }

    const blob = await response.blob();

    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
          return;
        }

        reject(new Error('texture blob read failed'));
      };
      reader.onerror = () => {
        reject(new Error('texture blob read failed'));
      };
      reader.readAsDataURL(blob);
    });
  } finally {
    clearTimeout(timer);
  }
}

function isTransparentBackgroundColor(color: string) {
  const normalized = color.replace(/\s+/g, '').toLowerCase();

  return normalized === 'transparent' || normalized === 'rgba(0,0,0,0)';
}

function buildModelHtml(params: {
  modelUrl: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  foregroundTextureUnderRing?: boolean;
  ringTextureUri?: string;
  renderModelAsAuthored?: boolean;
  allowZRotation: boolean;
  cameraFitScale?: number;
  modelViewportOffsetX?: number;
  backgroundColor: string;
  presentationMode?: 'default' | 'black' | 'blackGrid' | 'transparent';
  renderQuality?: 'high' | 'balanced' | 'performance' | 'low';
  progressiveStartup?: boolean;
  modelFallbackUrl?: string;
  usingDefaultModel?: boolean;
  viewerBundleSource: string;
}) {
  const { viewerBundleSource, ...viewerConfig } = params;
  const payload = serialize(viewerConfig);
  const isBlackPresentation = params.presentationMode === 'black' || params.presentationMode === 'blackGrid';
  const isTransparentPresentation = params.presentationMode === 'transparent';
  const htmlBackgroundColor = isTransparentPresentation
    ? 'transparent'
    : isBlackPresentation
      ? '#000000'
      : params.backgroundColor;

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <style>
    html, body, #root {
      width: 100%;
      height: 100%;
      margin: 0;
      overflow: hidden;
      background: ${htmlBackgroundColor};
      touch-action: none;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    #status {
      position: absolute;
      inset: 0;
      display: none;
      align-items: center;
      justify-content: center;
      color: rgba(34,34,34,0.72);
      font-size: 13px;
      text-align: center;
      pointer-events: none;
    }
    canvas {
      display: block;
    }
  </style>
</head>
<body>
  <div id="root"></div>
  <div id="status"></div>
  <script>
${viewerBundleSource}
  </script>
  <script>
    const config = ${payload};
    let targetRenderQuality = config.renderQuality || 'balanced';
    let progressiveStartupActive = Boolean(config.progressiveStartup);
    let qualityUpgradeTimer = null;
    if (progressiveStartupActive) {
      config.renderQuality = 'loading';
    }
    let isBlackGridMode = config.presentationMode === 'blackGrid';
    let isBlackMode = config.presentationMode === 'black' || isBlackGridMode;
    function isLowRenderQuality() {
      return config.renderQuality === 'low';
    }
    function isHighRenderQuality() {
      return config.renderQuality === 'high';
    }
    function isPerformanceRenderQuality() {
      return config.renderQuality === 'performance';
    }
    function isLoadingRenderQuality() {
      return config.renderQuality === 'loading';
    }
    function getMaxPixelRatio() {
      return isLoadingRenderQuality() || isLowRenderQuality()
        ? 1
        : isPerformanceRenderQuality()
          ? 1.15
          : isHighRenderQuality()
            ? 2
            : 1.5;
    }
    function getActiveFrameInterval() {
      return 1000 / (isLoadingRenderQuality() ? 20 : isLowRenderQuality() ? 12 : isPerformanceRenderQuality() ? 30 : isHighRenderQuality() ? 54 : 45);
    }
    function getIdleFrameInterval() {
      return 1000 / (isLoadingRenderQuality() ? 4 : isLowRenderQuality() ? 4 : isPerformanceRenderQuality() ? 12 : isHighRenderQuality() ? 22 : 18);
    }
    function postViewerMessage(type, payload) {
      try {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
      } catch (error) {}
    }
    function setStatus(text) {
      status.textContent = text;
      postViewerMessage('status', { text });
    }
    function getPresentationBackgroundColor() {
      if (config.presentationMode === 'transparent') {
        return 'transparent';
      }

      if (config.presentationMode === 'black' || config.presentationMode === 'blackGrid') {
        return '#000000';
      }

      return config.backgroundColor || '#FFFFFF';
    }
    function applyPresentationBackground() {
      const nextBackground = getPresentationBackgroundColor();
      document.documentElement.style.background = nextBackground;
      document.body.style.background = nextBackground;
      root.style.background = nextBackground;
      renderer.domElement.style.background = 'transparent';
    }
    let lastDoublePressNotifiedAt = 0;
    function notifyDoublePress() {
      const now = Date.now();

      if (now - lastDoublePressNotifiedAt < 450) {
        return;
      }

      lastDoublePressNotifiedAt = now;
      postViewerMessage('viewer:double-press', {});
    }
    const { THREE, FBXLoader, GLTFLoader, OBJLoader, OrbitControls, RoomEnvironment, STLLoader } = window.PhoneCaseViewerRuntime;
    const root = document.getElementById('root');
    const status = document.getElementById('status');
    const scene = new THREE.Scene();
    const gridScene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    const gridCamera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({
      antialias: !isLowRenderQuality(),
      alpha: true,
      powerPreference: isLowRenderQuality() ? 'low-power' : 'high-performance'
    });
    const textureLoader = new THREE.TextureLoader();
    let currentModel = null;
    let resizeObserver = null;
    let autoRotateTimer = null;
    let autoRotateEnabled = false;
    let autoRotateRunId = 0;
    let hasRunReadyAnimation = false;
    let isInteracting = false;
    let animationFrameId = 0;
    let lastRenderFrameAt = 0;
    let activeRenderUntil = performance.now() + 2200;
    let rendererPaused = false;
    let groundGrid = null;
    const GLTF_VIEWER_EXPOSURE = Math.pow(2, -0.39);
    const AUTHORED_MODEL_LIGHTING = {
      exposure: 0.72,
      environmentIntensity: 0.30,
      ambientLightIntensity: 0.25,
      keyLightIntensity: 0.35,
      fillLightIntensity: 0.06,
    };
    const DIY_TEXTURE_CONTENT_RATIO = 220 / 460;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, getMaxPixelRatio()));
    renderer.setClearColor(isBlackMode ? 0x000000 : 0xffffff, isBlackMode ? 1 : 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = config.renderModelAsAuthored
      ? THREE.NeutralToneMapping
      : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = config.renderModelAsAuthored
      ? AUTHORED_MODEL_LIGHTING.exposure
      : GLTF_VIEWER_EXPOSURE;
    renderer.physicallyCorrectLights = true;
    renderer.shadowMap.enabled = !isLowRenderQuality() && !isLoadingRenderQuality();
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.opacity = progressiveStartupActive ? '0' : '1';
    renderer.domElement.style.transition = 'opacity 120ms ease-out';
    root.appendChild(renderer.domElement);
    applyPresentationBackground();
    let lastTapAt = 0;
    function stopReadyAnimationForUserInput() {
      if (!autoRotateEnabled && !autoRotateTimer) {
        return;
      }

      autoRotateEnabled = false;
      clearReadyAnimation();
      hasRunReadyAnimation = true;
      isInteracting = true;
      boostRendering(1600);
    }
    renderer.domElement.addEventListener('dblclick', notifyDoublePress);
    renderer.domElement.addEventListener('pointerdown', stopReadyAnimationForUserInput);
    renderer.domElement.addEventListener('touchstart', stopReadyAnimationForUserInput, { passive: true });
    renderer.domElement.addEventListener('mousedown', stopReadyAnimationForUserInput);
    renderer.domElement.addEventListener('wheel', stopReadyAnimationForUserInput, { passive: true });
    renderer.domElement.addEventListener('touchend', () => {
      const now = Date.now();

      if (now - lastTapAt <= 320) {
        notifyDoublePress();
        lastTapAt = 0;
        return;
      }

      lastTapAt = now;
    });

    function boostRendering(durationMs) {
      activeRenderUntil = Math.max(activeRenderUntil, performance.now() + durationMs);
    }

    function applyRenderQualityOptions() {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, getMaxPixelRatio()));
      renderer.shadowMap.enabled = !isLowRenderQuality() && !isLoadingRenderQuality();
      controls.enabled = !isLowRenderQuality();
      controls.enableDamping = !isLowRenderQuality();
      controls.dampingFactor = isLowRenderQuality() ? 0 : 0.18;

      if (isLowRenderQuality()) {
        isInteracting = false;
      }

      boostRendering(700);
    }

    let environmentRenderTarget = null;
    function ensureEnvironmentReady() {
      if (environmentRenderTarget) {
        return;
      }

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnvironment = new RoomEnvironment();
      environmentRenderTarget = pmremGenerator.fromScene(roomEnvironment);
      scene.environment = environmentRenderTarget.texture;
      scene.environmentIntensity = config.renderModelAsAuthored
        ? AUTHORED_MODEL_LIGHTING.environmentIntensity
        : 1;
      roomEnvironment.dispose();
      pmremGenerator.dispose();
    }

    if (!progressiveStartupActive) {
      ensureEnvironmentReady();
    }

    scene.background = null;
    gridScene.background = isBlackMode ? new THREE.Color(0x000000) : null;
    scene.add(new THREE.AmbientLight(
      0xffffff,
      config.renderModelAsAuthored ? AUTHORED_MODEL_LIGHTING.ambientLightIntensity : 0.8
    ));
    const keyLight = new THREE.DirectionalLight(
      0xffffff,
      config.renderModelAsAuthored ? AUTHORED_MODEL_LIGHTING.keyLightIntensity : 0
    );
    keyLight.position.set(3.2, 4.6, 5.8);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(
      0xdceaff,
      config.renderModelAsAuthored ? AUTHORED_MODEL_LIGHTING.fillLightIntensity : 0
    );
    fillLight.position.set(-4.8, 2.2, 2.6);
    scene.add(fillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enabled = !isLowRenderQuality();
    controls.enableDamping = !isLowRenderQuality();
    controls.dampingFactor = isLowRenderQuality() ? 0 : 0.18;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.rotateSpeed = 1.45;
    controls.zoomSpeed = 1.65;
    controls.minDistance = 0.1;
    controls.maxDistance = 100;
    controls.minPolarAngle = Math.PI / 2 - Math.PI / 4;
    controls.maxPolarAngle = Math.PI / 2 + Math.PI / 4;
    controls.minAzimuthAngle = -Math.PI / 2;
    controls.maxAzimuthAngle = Math.PI / 2;
    lastAzimuthAngle = controls.getAzimuthalAngle();
    lastPolarAngle = controls.getPolarAngle();

    function resize() {
      const width = root.clientWidth || 1;
      const height = root.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      if (currentModel) {
        frameObject(currentModel);
      }
    }

    window.addEventListener('resize', resize);
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        resize();
      });
      resizeObserver.observe(root);
    }
    resize();

    function loadTexture(uri) {
      if (!uri) {
        return Promise.resolve(null);
      }

      return new Promise((resolve) => {
        postViewerMessage('texture:start', { uri });
        textureLoader.load(
          uri,
          (texture) => {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.flipY = false;
            texture.wrapS = THREE.ClampToEdgeWrapping;
            texture.wrapT = THREE.ClampToEdgeWrapping;
            postViewerMessage('texture:loaded', {
              uri,
              width: texture.image && texture.image.width,
              height: texture.image && texture.image.height
            });
            resolve(texture);
          },
          undefined,
          (error) => {
            postViewerMessage('texture:error', { uri, message: String(error && error.message ? error.message : error || 'load failed') });
            resolve(null);
          }
        );
      });
    }

    function getTextureImageSize(sourceTexture) {
      if (!sourceTexture || !sourceTexture.image) {
        return null;
      }

      const image = sourceTexture.image;
      const width = image.naturalWidth || image.videoWidth || image.width || 0;
      const height = image.naturalHeight || image.videoHeight || image.height || 0;

      if (!width || !height) {
        return null;
      }

      return { image, width, height };
    }

    function normalizeMeshUvBounds(boundsOrRatio) {
      if (Number.isFinite(boundsOrRatio) && boundsOrRatio > 0) {
        const width = Math.min(Math.max(boundsOrRatio, 0.05), 1);

        return {
          minU: 0,
          maxU: width,
          minV: 0,
          maxV: 1,
          width,
          height: 1,
        };
      }

      if (!boundsOrRatio || !Number.isFinite(boundsOrRatio.width) || !Number.isFinite(boundsOrRatio.height)) {
        return null;
      }

      return boundsOrRatio;
    }

    function drawTextureIntoAtlas(context, sourceTexture, size, modelUvBoundsOrRatio, coverageMode) {
      const source = getTextureImageSize(sourceTexture);
      const modelUvBounds = normalizeMeshUvBounds(modelUvBoundsOrRatio);

      if (!source || !modelUvBounds) {
        return null;
      }

      const { image, width, height } = source;
      const isSquareAtlas = Math.abs(width - height) <= 2;
      const sourceContentWidth = isSquareAtlas && coverageMode !== 'back' ? size * 0.5 : width;
      const edgeBleed = Math.min(3, Math.max(1, size * 0.0025));
      const contentX = modelUvBounds.minU * size;
      const contentY = modelUvBounds.minV * size;
      const contentWidth = modelUvBounds.width * size;
      const contentHeight = modelUvBounds.height * size;
      const destinationX = Math.max(0, contentX - edgeBleed);
      const destinationY = Math.max(0, contentY - edgeBleed);
      const destinationRight = Math.min(size, contentX + contentWidth + edgeBleed);
      const destinationBottom = Math.min(size, contentY + contentHeight + edgeBleed);

      context.save();
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      // clean.glb uses the editor's natural texture direction, so no legacy UV flip is applied.
      context.drawImage(
        image,
        0,
        0,
        sourceContentWidth,
        height,
        destinationX,
        destinationY,
        destinationRight - destinationX,
        destinationBottom - destinationY
      );
      context.restore();

      return {
        isSquareAtlas,
        sourceWidth: width,
        sourceHeight: height,
        sourceContentWidth,
        contentX,
        contentY,
        contentWidth,
        contentHeight,
        edgeBleed,
      };
    }

    function createCanvasTexture(canvas) {
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.needsUpdate = true;

      return texture;
    }

    function getMeshUvBounds(model, meshName) {
      const targetName = normalizeObjectName(meshName);
      let bounds = null;

      if (!model || !targetName) {
        return null;
      }

      model.traverse((node) => {
        if (bounds || !node.isMesh || normalizeObjectName(node.name) !== targetName) {
          return;
        }

        const uvAttribute = node.geometry && node.geometry.attributes && node.geometry.attributes.uv;
        if (!uvAttribute || typeof uvAttribute.count !== 'number') {
          return;
        }

        let minU = Infinity;
        let maxU = -Infinity;
        let minV = Infinity;
        let maxV = -Infinity;

        for (let index = 0; index < uvAttribute.count; index += 1) {
          const u = uvAttribute.getX(index);
          const v = uvAttribute.getY(index);

          if (Number.isFinite(u)) {
            minU = Math.min(minU, u);
            maxU = Math.max(maxU, u);
          }
          if (Number.isFinite(v)) {
            minV = Math.min(minV, v);
            maxV = Math.max(maxV, v);
          }
        }

        const width = maxU - minU;
        const height = maxV - minV;
        if (
          Number.isFinite(minU) &&
          Number.isFinite(maxU) &&
          Number.isFinite(minV) &&
          Number.isFinite(maxV) &&
          Number.isFinite(width) &&
          Number.isFinite(height) &&
          width > 0 &&
          height > 0 &&
          width <= 1.5 &&
          height <= 1.5
        ) {
          bounds = {
            minU,
            maxU,
            minV,
            maxV,
            width: Math.min(Math.max(width, 0.05), 1),
            height: Math.min(Math.max(height, 0.05), 1),
          };
        }
      });

      return bounds;
    }

    function createUvAtlasTexture(sourceTexture, type, modelUvBoundsOrRatio) {
      const source = getTextureImageSize(sourceTexture);

      if (!source) {
        return sourceTexture;
      }

      const { width, height } = source;
      const size = Math.max(width, height);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');

      if (!context) {
        return sourceTexture;
      }

      const isSquareAtlas = Math.abs(width - height) <= 2;
      const resolvedUvBounds =
        normalizeMeshUvBounds(modelUvBoundsOrRatio) || normalizeMeshUvBounds(DIY_TEXTURE_CONTENT_RATIO);
      context.clearRect(0, 0, size, size);
      const atlasInfo = drawTextureIntoAtlas(context, sourceTexture, size, resolvedUvBounds, 'editable');
      const texture = createCanvasTexture(canvas);

      postViewerMessage('texture:atlas', {
        type,
        isSquareAtlas,
        sourceWidth: width,
        sourceHeight: height,
        atlasWidth: size,
        atlasHeight: size,
        contentX: atlasInfo && atlasInfo.contentX,
        contentY: atlasInfo && atlasInfo.contentY,
        contentWidth: atlasInfo && atlasInfo.contentWidth,
        contentHeight: atlasInfo && atlasInfo.contentHeight,
        contentRatio: resolvedUvBounds.width,
        minU: resolvedUvBounds.minU,
        maxU: resolvedUvBounds.maxU,
        minV: resolvedUvBounds.minV,
        maxV: resolvedUvBounds.maxV,
        sourceContentWidth: atlasInfo && atlasInfo.sourceContentWidth,
        edgeBleed: atlasInfo && atlasInfo.edgeBleed,
        coverageMode: 'editable'
      });

      return texture;
    }

    function createLayerCompositeTexture(backgroundLayerTexture, foregroundLayerTexture, backgroundOpacity) {
      const backgroundSource = getTextureImageSize(backgroundLayerTexture);
      const foregroundSource = getTextureImageSize(foregroundLayerTexture);

      if (!backgroundSource && !foregroundSource) {
        return null;
      }

      if (!backgroundSource) {
        return foregroundLayerTexture;
      }

      if (!foregroundSource) {
        return backgroundLayerTexture;
      }

      const size = Math.max(
        backgroundSource.width,
        backgroundSource.height,
        foregroundSource.width,
        foregroundSource.height
      );
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');

      if (!context) {
        return foregroundLayerTexture || backgroundLayerTexture;
      }

      context.clearRect(0, 0, size, size);
      context.globalAlpha = Math.min(Math.max(Number(backgroundOpacity ?? 1), 0), 1);
      context.drawImage(
        backgroundSource.image,
        0,
        0,
        backgroundSource.width,
        backgroundSource.height,
        0,
        0,
        size,
        size
      );
      context.globalAlpha = 1;
      context.drawImage(
        foregroundSource.image,
        0,
        0,
        foregroundSource.width,
        foregroundSource.height,
        0,
        0,
        size,
        size
      );

      postViewerMessage('texture:composite', {
        width: size,
        height: size,
        hasBackground: Boolean(backgroundSource),
        hasForeground: Boolean(foregroundSource)
      });

      return createCanvasTexture(canvas);
    }

    function applyTexture(node, texture, transparent, renderOrder, side, opacity) {
      if (!node.isMesh || !texture || !node.material) {
        return;
      }

      const resolvedOpacity = Math.min(Math.max(Number(opacity ?? 1), 0), 1);
      // Keep DIY pixels identical to the editor; only the case body participates in scene lighting.
      const nextMaterial = new THREE.MeshBasicMaterial({
        map: texture,
        color: 0xffffff,
        transparent: transparent || resolvedOpacity < 1,
        opacity: resolvedOpacity,
        alphaTest: transparent ? 0.01 : 0,
        depthWrite: !transparent && resolvedOpacity >= 1,
        depthTest: true,
        side,
        polygonOffset: transparent,
        polygonOffsetFactor: transparent ? -2 : 0,
        polygonOffsetUnits: transparent ? -2 : 0,
        toneMapped: false,
        premultipliedAlpha: false,
      });
      nextMaterial.needsUpdate = true;

      if (transparent || resolvedOpacity < 1) {
        nextMaterial.transparent = true;
        nextMaterial.alphaTest = 0.01;
        nextMaterial.depthWrite = false;
        nextMaterial.depthTest = true;
      }

      node.renderOrder = renderOrder;
      node.material = nextMaterial;
    }

    function getAverageLocalNormal(node) {
      const normalAttribute = node && node.geometry && node.geometry.attributes && node.geometry.attributes.normal;

      if (!normalAttribute || !normalAttribute.count) {
        return null;
      }

      const normal = new THREE.Vector3();
      for (let index = 0; index < normalAttribute.count; index += 1) {
        normal.x += normalAttribute.getX(index);
        normal.y += normalAttribute.getY(index);
        normal.z += normalAttribute.getZ(index);
      }

      return normal.lengthSq() > 0.000001 ? normal.normalize() : null;
    }

    function separateForegroundLayer(node, modelSize, texture) {
      if (isLowRenderQuality() || !node || !node.isMesh || !texture) {
        return 0;
      }

      const normal = getAverageLocalNormal(node);
      if (!normal) {
        return 0;
      }

      const maxDimension = getSafeMaxDimension(modelSize);
      const worldLift = Math.min(Math.max(maxDimension * 0.008, 0.0007), 0.00125);
      const worldScale = node.getWorldScale(new THREE.Vector3());
      const localScale = Math.max(worldScale.x, worldScale.y, worldScale.z, 0.000001);
      node.position.addScaledVector(normal, worldLift / localScale);

      // The texture alpha cuts the foreground shadow so only the printed foreground creates depth on the background.
      node.castShadow = true;
      node.customDepthMaterial = new THREE.MeshDepthMaterial({
        map: texture,
        alphaTest: 0.12,
        depthPacking: THREE.RGBADepthPacking,
        side: THREE.FrontSide,
      });
      node.customDepthMaterial.needsUpdate = true;

      return worldLift;
    }

    function stabilizeAuthoredMesh(node, normalizedName, transparentIndex) {
      if (!node || !node.isMesh || !node.material) {
        return transparentIndex;
      }

      const sourceMaterials = Array.isArray(node.material) ? node.material : [node.material];
      let hasTransparentMaterial = false;
      const nextMaterials = sourceMaterials.map((sourceMaterial) => {
        const nextMaterial = sourceMaterial.clone();

        if (nextMaterial.transparent) {
          hasTransparentMaterial = true;
          // glTF BLEND surfaces must stay non-writing, but their object order
          // cannot be allowed to change with the camera angle.
          nextMaterial.depthTest = true;
          nextMaterial.depthWrite = false;
          nextMaterial.needsUpdate = true;
        }

        return nextMaterial;
      });

      node.material = Array.isArray(node.material) ? nextMaterials : nextMaterials[0];

      if (!hasTransparentMaterial) {
        return transparentIndex;
      }

      if (normalizedName === 'base') {
        node.renderOrder = 10;
      } else if (normalizedName === 'background') {
        node.renderOrder = 20;
      } else if (normalizedName === 'foreground') {
        node.renderOrder = 30;
      } else {
        node.renderOrder = 1 + transparentIndex;
      }

      return transparentIndex + 1;
    }

    function getSafeDimension(value, fallback) {
      return Number.isFinite(value) && value > 0 ? value : fallback;
    }

    function getSafeMaxDimension(size) {
      const maxDimension = Math.max(size.x || 0, size.y || 0, size.z || 0);
      return getSafeDimension(maxDimension, 1);
    }

    function getSafeFitDistance() {
      const values = Array.prototype.slice.call(arguments).filter((value) => Number.isFinite(value) && value > 0);
      return values.length ? Math.max.apply(Math, values) : 1;
    }

    function syncFixedGridCamera() {
      gridCamera.copy(camera);
      gridCamera.updateProjectionMatrix();
      gridCamera.updateMatrixWorld(true);
    }

    function disposeGroundGrid() {
      if (!groundGrid) {
        return;
      }

      gridScene.remove(groundGrid);
      if (groundGrid.geometry) {
        groundGrid.geometry.dispose();
      }

      const materials = Array.isArray(groundGrid.material) ? groundGrid.material : [groundGrid.material];
      for (const material of materials) {
        material.dispose();
      }

      groundGrid = null;
    }

    function createGroundGridForObject(object) {
      disposeGroundGrid();

      if (!isBlackGridMode || !object) {
        return;
      }

      const box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      const maxDimension = getSafeMaxDimension(size);
      const gridY = box.min.y - Math.max(size.y * 0.14, maxDimension * 0.055);
      const gridSize = maxDimension * 5.2;
      const divisions = Math.max(28, Math.min(isLowRenderQuality() ? 36 : 64, Math.round(maxDimension * 24)));
      groundGrid = new THREE.GridHelper(gridSize, divisions, 0xffffff, 0xffffff);
      groundGrid.name = 'phone-case-ground-grid';
      groundGrid.position.set(0, gridY, -Math.max(size.z * 0.42, maxDimension * 0.12));
      groundGrid.renderOrder = -20;

      const materials = Array.isArray(groundGrid.material) ? groundGrid.material : [groundGrid.material];
      for (const material of materials) {
        material.transparent = true;
        material.opacity = isLowRenderQuality() ? 0.34 : 0.42;
        material.depthWrite = false;
        material.depthTest = true;
        material.toneMapped = false;
      }

      gridScene.add(groundGrid);
    }

    function frameObject(object) {
      const box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      const verticalFov = (camera.fov * Math.PI) / 180;
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
      const fitHeightDistance = size.y / (2 * Math.tan(verticalFov / 2));
      const fitWidthDistance = size.x / (2 * Math.tan(horizontalFov / 2));
      const fitDepthDistance = size.z * 1.8;
      const fitScale = config.cameraFitScale || (isBlackMode ? 1.18 : 1.04);
      const distance = getSafeFitDistance(fitHeightDistance, fitWidthDistance, fitDepthDistance) * fitScale;

      camera.position.set(0, 0, distance * ((config.cameraFitScale || isBlackMode) ? 1 : 1.08));
      camera.near = Math.max(distance / 100, 0.01);
      camera.far = distance * 100;
      camera.updateProjectionMatrix();
      const viewportOffsetX = Number(config.modelViewportOffsetX || 0);
      controls.target.set(viewportOffsetX, 0, 0);
      camera.position.x = viewportOffsetX;
      controls.minDistance = Math.max(distance * 0.36, 0.01);
      controls.maxDistance = distance * 4;
      controls.update();
      controls.saveState();
      syncFixedGridCamera();

      return {
        size: { x: size.x, y: size.y, z: size.z },
        distance,
      };
    }

    function rotateCamera(delta) {
      boostRendering(900);
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), delta);
      camera.position.copy(controls.target).add(offset);
      camera.updateProjectionMatrix();
      controls.update();
    }

    function zoomCamera(scale) {
      boostRendering(900);
      const offset = camera.position.clone().sub(controls.target);
      const nextDistance = Math.min(
        Math.max(offset.length() * scale, controls.minDistance),
        controls.maxDistance
      );
      offset.setLength(nextDistance);
      camera.position.copy(controls.target).add(offset);
      camera.updateProjectionMatrix();
      controls.update();
    }

    controls.addEventListener('start', () => {
      stopReadyAnimationForUserInput();
      isInteracting = true;
      boostRendering(1600);
    });
    controls.addEventListener('change', () => {
      boostRendering(800);
    });
    controls.addEventListener('end', () => {
      isInteracting = false;
      boostRendering(500);
    });

    function animateCameraRotation(delta, duration, runId, done) {
      boostRendering(duration + 240);
      const startTime = performance.now();
      let previousAngle = 0;

      function step(now) {
        if (runId !== autoRotateRunId || !autoRotateEnabled) {
          autoRotateTimer = null;
          return;
        }

        const progress = Math.min((now - startTime) / duration, 1);
        const easedProgress = 1 - Math.pow(1 - progress, 3);
        const nextAngle = delta * easedProgress;
        rotateCamera(nextAngle - previousAngle);
        previousAngle = nextAngle;

        if (progress < 1) {
          requestAnimationFrame(step);
          return;
        }

        if (done) {
          done();
        }
      }

      requestAnimationFrame(step);
    }

    function clearReadyAnimation() {
      if (autoRotateTimer) {
        clearTimeout(autoRotateTimer);
        autoRotateTimer = null;
      }
      autoRotateRunId += 1;
    }

    function runReadyAnimation() {
      if (!autoRotateEnabled || !currentModel || hasRunReadyAnimation || isLoadingRenderQuality()) {
        return;
      }

      clearReadyAnimation();
      hasRunReadyAnimation = true;
      const runId = autoRotateRunId;

      autoRotateTimer = setTimeout(() => {
        animateCameraRotation(-Math.PI / 16, 720, runId, () => {
          if (runId !== autoRotateRunId || !autoRotateEnabled) {
            return;
          }

          autoRotateTimer = setTimeout(() => {
            animateCameraRotation(Math.PI / 8, 820, runId, () => {
              if (runId !== autoRotateRunId || !autoRotateEnabled) {
                return;
              }

              autoRotateTimer = setTimeout(() => {
                animateCameraRotation(-Math.PI / 16, 460, runId, () => {
                  if (runId !== autoRotateRunId || !autoRotateEnabled) {
                    return;
                  }

                  autoRotateTimer = null;
                });
              }, 60);
            });
          }, 40);
        });
      }, 120);
    }

    function setAutoRotateEnabled(enabled) {
      const nextEnabled = Boolean(enabled);

      if (autoRotateEnabled === nextEnabled) {
        runReadyAnimation();
        return;
      }

      autoRotateEnabled = nextEnabled;

      if (!autoRotateEnabled) {
        clearReadyAnimation();
        hasRunReadyAnimation = false;
        return;
      }

      runReadyAnimation();
    }

    function setRendererPaused(paused) {
      rendererPaused = Boolean(paused);

      if (rendererPaused) {
        clearReadyAnimation();
        return;
      }

      boostRendering(900);
      runReadyAnimation();
    }

    function runViewerCommand(command) {
      if (!currentModel) {
        return;
      }

      if (command === 'reset') {
        controls.reset();
        return;
      }

      if (command === 'rotate-left') {
        rotateCamera(-Math.PI / 8);
        return;
      }

      if (command === 'rotate-right') {
        rotateCamera(Math.PI / 8);
        return;
      }

      if (command === 'zoom-in') {
        zoomCamera(0.82);
        return;
      }

      if (command === 'zoom-out') {
        zoomCamera(1.18);
      }
    }

    function handleNativeMessage(event) {
      try {
        const message = JSON.parse(event.data || '{}');
        if (message.type === 'viewer:auto-rotate') {
          setAutoRotateEnabled(message.enabled);
          return;
        }

        if (message.type === 'viewer:command') {
          runViewerCommand(message.command);
          return;
        }

        if (message.type === 'viewer:pause') {
          setRendererPaused(message.paused);
          return;
        }

        if (message.type === 'viewer:update-options') {
          if (typeof message.cameraFitScale === 'number') {
            config.cameraFitScale = message.cameraFitScale;
          }

          if (typeof message.modelViewportOffsetX === 'number') {
            config.modelViewportOffsetX = message.modelViewportOffsetX;
          }

          if (typeof message.renderQuality === 'string') {
            targetRenderQuality = message.renderQuality;
            if (!progressiveStartupActive) {
              config.renderQuality = targetRenderQuality;
              applyRenderQualityOptions();
            }
          }

          if (typeof message.presentationMode === 'string') {
            config.presentationMode = message.presentationMode;
            isBlackGridMode = config.presentationMode === 'blackGrid';
            isBlackMode = config.presentationMode === 'black' || isBlackGridMode;
            gridScene.background = isBlackMode ? new THREE.Color(0x000000) : null;
            renderer.setClearColor(isBlackMode ? 0x000000 : 0xffffff, isBlackMode ? 1 : 0);
            applyPresentationBackground();
            if (!isBlackGridMode) {
              disposeGroundGrid();
            }
          }

          if (currentModel) {
            frameObject(currentModel);
            createGroundGridForObject(currentModel);
            boostRendering(700);
          }
        }
      } catch (error) {}
    }

    document.addEventListener('message', handleNativeMessage);
    window.addEventListener('message', handleNativeMessage);

    function normalizeModelUrlExtension(url) {
      const urlText = String(url || '');
      const dataExtensionMatch = urlText.match(/^data:[^,]*(?:;model-ext=(glb|gltf|fbx|obj|stl))[^,]*,/i);

      if (dataExtensionMatch && dataExtensionMatch[1]) {
        return dataExtensionMatch[1].toLowerCase();
      }

      const normalized = urlText
        .split('?')[0]
        .split('#')[0]
        .toLowerCase();

      if (normalized.endsWith('.glb')) {
        return 'glb';
      }

      if (normalized.endsWith('.gltf')) {
        return 'gltf';
      }

      if (normalized.endsWith('.fbx')) {
        return 'fbx';
      }

      if (normalized.endsWith('.obj')) {
        return 'obj';
      }

      if (normalized.endsWith('.stl')) {
        return 'stl';
      }

      return 'gltf';
    }

    function normalizeLoadedModel(extension, loaded) {
      if (!loaded) {
        return null;
      }

      if (extension === 'glb' || extension === 'gltf') {
        return loaded.scene || loaded;
      }

      if (extension === 'fbx' || extension === 'obj') {
        return loaded;
      }

      if (extension === 'stl') {
        const material = new THREE.MeshStandardMaterial({
          color: 0xf3f3f3,
          metalness: 0.08,
          roughness: 0.78,
        });
        return new THREE.Mesh(loaded, material);
      }

      return loaded.scene || loaded;
    }

    function normalizeObjectName(value) {
      return String(value || '').trim().toLowerCase();
    }

    function createModelLoader(extension) {
      if (extension === 'fbx') {
        return new FBXLoader();
      }

      if (extension === 'obj') {
        return new OBJLoader();
      }

      if (extension === 'stl') {
        return new STLLoader();
      }

      return new GLTFLoader();
    }

    function isDataModelUrl(url) {
      return String(url || '').startsWith('data:');
    }

    function dataUrlToArrayBuffer(url) {
      const commaIndex = String(url || '').indexOf(',');

      if (commaIndex < 0) {
        throw new Error('invalid data model url');
      }

      const metadata = url.slice(0, commaIndex);
      const payload = url.slice(commaIndex + 1);

      if (!metadata.includes(';base64')) {
        const decoded = decodeURIComponent(payload);
        const buffer = new ArrayBuffer(decoded.length);
        const view = new Uint8Array(buffer);

        for (let index = 0; index < decoded.length; index += 1) {
          view[index] = decoded.charCodeAt(index) & 0xff;
        }

        return buffer;
      }

      const binary = atob(payload);
      const buffer = new ArrayBuffer(binary.length);
      const view = new Uint8Array(buffer);

      for (let index = 0; index < binary.length; index += 1) {
        view[index] = binary.charCodeAt(index);
      }

      return buffer;
    }

    function dataUrlToText(url) {
      const commaIndex = String(url || '').indexOf(',');

      if (commaIndex < 0) {
        throw new Error('invalid data model url');
      }

      const metadata = url.slice(0, commaIndex);
      const payload = url.slice(commaIndex + 1);

      if (!metadata.includes(';base64')) {
        return decodeURIComponent(payload);
      }

      return atob(payload);
    }

    function parseModelFromArrayBuffer(loader, extension, url, buffer, onLoad, onError) {
      try {
        if (extension === 'gltf' || extension === 'glb') {
          loader.parse(buffer, '', onLoad, onError);
          return;
        }

        if (extension === 'obj') {
          onLoad(loader.parse(dataUrlToText(url)));
          return;
        }

        onLoad(loader.parse(buffer, ''));
      } catch (error) {
        onError(error);
      }
    }

    function loadModelAsset(url, fallbackUrl, extension, onLoad, onError) {
      const loader = createModelLoader(extension);
      let didFallback = false;

      function fail(error) {
        if (!didFallback && fallbackUrl && fallbackUrl !== url) {
          didFallback = true;
          const fallbackExtension = normalizeModelUrlExtension(fallbackUrl);
          loadModelAsset(fallbackUrl, '', fallbackExtension, onLoad, onError);
          return;
        }

        onError(error);
      }

      if (isDataModelUrl(url)) {
        try {
          parseModelFromArrayBuffer(loader, extension, url, dataUrlToArrayBuffer(url), onLoad, fail);
        } catch (error) {
          fail(error);
        }
        return;
      }

      loader.load(url, onLoad, undefined, fail);
    }

    function renderFrame() {
      renderer.autoClear = true;
      renderer.render(gridScene, gridCamera);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
    }

    function notifyModelReady(payload) {
      setStatus('模型渲染中...');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          renderFrame();
          if (progressiveStartupActive && !qualityUpgradeTimer) {
            qualityUpgradeTimer = setTimeout(() => {
              qualityUpgradeTimer = null;
              ensureEnvironmentReady();
              config.renderQuality = targetRenderQuality;
              progressiveStartupActive = false;
              applyRenderQualityOptions();
              renderFrame();
              // Android WebView can submit one or two incomplete GL frames after
              // texture/material compilation. Reveal only after those frames settle.
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  renderer.domElement.style.opacity = '1';
                  status.style.display = 'none';
                  postViewerMessage('model:loaded', payload);
                  runReadyAnimation();
                });
              });
            }, 120);
            return;
          }

          status.style.display = 'none';
          postViewerMessage('model:loaded', payload);
        });
      });
    }

async function init() {
      setStatus('贴图加载中...');
      const [rawBackgroundTexture, rawForegroundTexture, rawRingTexture] = await Promise.all([
        loadTexture(config.backgroundTextureUri),
        loadTexture(config.foregroundTextureUri),
        loadTexture(config.ringTextureUri),
      ]);

      setStatus('模型渲染中...');
      const modelExtension = normalizeModelUrlExtension(config.modelUrl);
      loadModelAsset(
        config.modelUrl,
        config.modelFallbackUrl,
        modelExtension,
        (loadedModel) => {
          try {
            const model = normalizeLoadedModel(modelExtension, loadedModel);

            if (!model) {
              throw new Error('model normalize failed');
            }

            currentModel = model;
            const modelBox = new THREE.Box3().setFromObject(model);
            const modelCenter = modelBox.getCenter(new THREE.Vector3());
            const modelSize = modelBox.getSize(new THREE.Vector3());
            model.position.sub(modelCenter);
            model.updateMatrixWorld(true);
            const backgroundUvBounds = getMeshUvBounds(model, 'background');
            const foregroundUvBounds = getMeshUvBounds(model, 'foreground');
            const resolvedBackgroundUvBounds = normalizeMeshUvBounds(
              backgroundUvBounds || DIY_TEXTURE_CONTENT_RATIO
            );
            const resolvedForegroundUvBounds = normalizeMeshUvBounds(
              foregroundUvBounds || backgroundUvBounds || DIY_TEXTURE_CONTENT_RATIO
            );
            const backgroundTexture = createUvAtlasTexture(rawBackgroundTexture, 'background', resolvedBackgroundUvBounds);
            const editableBackgroundTexture = createUvAtlasTexture(rawBackgroundTexture, 'background-editable', resolvedForegroundUvBounds);
            // 先分别按前景 mesh 的 UV 生成图集，再叠加。双层仅有背景时，
            // 仍通过可见的 foreground 面按“背景 -> 磁环”兜底展示。
            const ringTexture = createUvAtlasTexture(
              rawRingTexture,
              'ring',
              resolvedForegroundUvBounds
            );
            const userForegroundTexture = createUvAtlasTexture(
              rawForegroundTexture,
              'foreground',
              resolvedForegroundUvBounds
            );
            const foregroundTexture = config.foregroundTextureUnderRing
              ? createLayerCompositeTexture(userForegroundTexture, ringTexture, 1)
              : createLayerCompositeTexture(ringTexture, userForegroundTexture, 1);
            const meshNames = [];
            let appliedBackground = false;
            let appliedForeground = false;
            let hasBackgroundMesh = false;
            let foregroundLayerLift = 0;
            let authoredTransparentMeshIndex = 0;

            model.traverse((node) => {
              const name = String(node.name || '').trim().toLowerCase();

              if (name === 'background') {
                hasBackgroundMesh = true;
              }
            });

            const compositeEditableTexture =
              !hasBackgroundMesh && editableBackgroundTexture && foregroundTexture
                ? createLayerCompositeTexture(
                    editableBackgroundTexture,
                    foregroundTexture,
                    config.backgroundLayerOpacity
                  )
                : null;

            model.traverse((node) => {
              const name = String(node.name || '').trim().toLowerCase();
              if (node.isMesh) {
                meshNames.push(node.name || '');

                if (config.renderModelAsAuthored) {
                  authoredTransparentMeshIndex = stabilizeAuthoredMesh(
                    node,
                    name,
                    authoredTransparentMeshIndex
                  );
                  return;
                }

                node.castShadow = !isLowRenderQuality() && name !== 'background' && name !== 'foreground';
                node.receiveShadow = true;
              }

              if (config.renderModelAsAuthored) {
                return;
              }

              // Preserve the GLB author's PBR materials. Only printable meshes below are
              // replaced with unlit source-color textures for DIY fidelity.
              if (name === 'background') {
                node.visible = Boolean(backgroundTexture);
                applyTexture(
                  node,
                  backgroundTexture,
                  true,
                  20,
                  THREE.FrontSide,
                  config.backgroundLayerOpacity
                );
                appliedBackground = Boolean(backgroundTexture);
                return;
              }

              if (name === 'foreground') {
                const foregroundLayerTexture =
                  compositeEditableTexture ||
                  foregroundTexture ||
                  (!hasBackgroundMesh || !backgroundTexture ? editableBackgroundTexture : null);
                applyTexture(node, foregroundLayerTexture, true, 30, THREE.FrontSide);
                if (hasBackgroundMesh && backgroundTexture && foregroundTexture) {
                  foregroundLayerLift = separateForegroundLayer(node, modelSize, foregroundLayerTexture);
                }
                appliedForeground = Boolean(foregroundLayerTexture);
                return;
              }
            });

            scene.add(model);
            const frameMetrics = frameObject(model);
            createGroundGridForObject(model);
            boostRendering(2600);
            runReadyAnimation();
            notifyModelReady({
              extension: modelExtension,
              usingDefaultModel: Boolean(config.usingDefaultModel),
              modelSize: frameMetrics && frameMetrics.size,
              cameraDistance: frameMetrics && frameMetrics.distance,
              backgroundContentRatio: resolvedBackgroundUvBounds && resolvedBackgroundUvBounds.width,
              foregroundContentRatio: resolvedForegroundUvBounds && resolvedForegroundUvBounds.width,
              meshNames,
              appliedBackground,
              appliedForeground,
              hasBackgroundMesh,
              foregroundLayerLift,
              hasBackgroundTexture: Boolean(backgroundTexture),
              hasForegroundTexture: Boolean(foregroundTexture),
              backgroundTextureSize: backgroundTexture && backgroundTexture.image
                ? { width: backgroundTexture.image.width, height: backgroundTexture.image.height }
                : null,
              foregroundTextureSize: foregroundTexture && foregroundTexture.image
                ? { width: foregroundTexture.image.width, height: foregroundTexture.image.height }
                : null
            });
          } catch (error) {
            setStatus('模型加载失败');
            postViewerMessage('model:error', {
              message: String(error && error.message ? error.message : error || 'model normalize failed'),
            });
          }
        },
        (error) => {
          setStatus('模型加载失败');
          postViewerMessage('model:error', { message: String(error && error.message ? error.message : error || 'load failed') });
        }
      );
    }

    function animate(now) {
      animationFrameId = requestAnimationFrame(animate);

      if (rendererPaused) {
        return;
      }

      const frameTime = typeof now === 'number' ? now : performance.now();
      const isActiveRender = isInteracting || frameTime < activeRenderUntil || autoRotateTimer !== null;
      const targetFrameInterval = isActiveRender ? getActiveFrameInterval() : getIdleFrameInterval();

      if (frameTime - lastRenderFrameAt < targetFrameInterval) {
        return;
      }

      lastRenderFrameAt = frameTime;
      controls.update();
      renderFrame();
    }

    init();
    animationFrameId = requestAnimationFrame(animate);
    window.addEventListener('beforeunload', () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
      if (autoRotateTimer) {
        clearTimeout(autoRotateTimer);
      }
      if (qualityUpgradeTimer) {
        clearTimeout(qualityUpgradeTimer);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      disposeGroundGrid();
      if (environmentRenderTarget) {
        environmentRenderTarget.dispose();
      }
      document.removeEventListener('message', handleNativeMessage);
      window.removeEventListener('message', handleNativeMessage);
    });
  </script>
</body>
</html>`;
}

function PhoneCaseModelViewerBase({
  modelUrl,
  baseTextureUri,
  caseMaterialTextureUri,
  backgroundTextureUri,
  backgroundLayerOpacity = 1,
  foregroundTextureUri,
  foregroundTextureUnderRing = false,
  ringTextureUri,
  renderModelAsAuthored = false,
  allowZRotation = false,
  autoRotateOnReady = false,
  cameraFitScale,
  modelViewportOffsetX = 0,
  resetSignal = 0,
  backgroundColor = '#FFFFFF',
  presentationMode = 'default',
  renderQuality = 'balanced',
  modelCacheStrategy = 'fast',
  usingDefaultModel = false,
  onDoublePress,
  style,
  onModelStateChange,
}: PhoneCaseModelViewerProps) {
  const { scaleSize } = useDesignScale();
  const isFocused = useIsFocused();
  const webViewRef = useRef<WebView>(null);
  const cameraFitScaleRef = useRef(cameraFitScale);
  const modelViewportOffsetXRef = useRef(modelViewportOffsetX);
  const presentationModeRef = useRef(presentationMode);
  const renderQualityRef = useRef(renderQuality);
  const wasViewerActiveRef = useRef(isFocused && AppState.currentState === 'active');
  const modelLoadStartedAtRef = useRef(Date.now());
  const viewerSignature = useMemo(
    () =>
      buildViewerSignature({
        modelUrl,
        baseTextureUri,
        caseMaterialTextureUri,
        backgroundTextureUri,
        backgroundLayerOpacity,
        foregroundTextureUri,
        foregroundTextureUnderRing,
        ringTextureUri,
        renderModelAsAuthored,
      }),
    [
      backgroundLayerOpacity,
      backgroundTextureUri,
      baseTextureUri,
      caseMaterialTextureUri,
      foregroundTextureUri,
      foregroundTextureUnderRing,
      ringTextureUri,
      renderModelAsAuthored,
      modelUrl,
    ]
  );
  const [viewerBundleSource, setViewerBundleSource] = useState<string>();
  const [modelReady, setModelReady] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  const [webViewRevision, setWebViewRevision] = useState(0);
  const [texturesReady, setTexturesReady] = useState(false);
  const [modelUrlReady, setModelUrlReady] = useState(false);
  const [resolvedModelUrl, setResolvedModelUrl] = useState(modelUrl);
  const [retryingModel, setRetryingModel] = useState(false);
  const [resolvedTextures, setResolvedTextures] = useState<{
    baseTextureUri?: string;
    caseMaterialTextureUri?: string;
    backgroundTextureUri?: string;
    backgroundLayerOpacity?: number;
    foregroundTextureUri?: string;
    ringTextureUri?: string;
  }>({});
  const resolvedBackgroundColor = backgroundColor || '#FFFFFF';
  const isBlackPresentation = presentationMode === 'black' || presentationMode === 'blackGrid';
  const isTransparentPresentation = presentationMode === 'transparent';
  const viewerBackgroundColor = isTransparentPresentation
    ? 'transparent'
    : isBlackPresentation
      ? '#000000'
      : resolvedBackgroundColor;
  const isTransparentBackground = isTransparentPresentation || (!isBlackPresentation && isTransparentBackgroundColor(resolvedBackgroundColor));
  const overlayBackgroundColor = isBlackPresentation
    ? '#000000'
    : isTransparentBackground
      ? 'transparent'
      : resolvedBackgroundColor;
  const indicatorColor = isTransparentBackground || isBlackPresentation ? '#FFFFFF' : '#222222';
  const messageColor = isTransparentBackground || isBlackPresentation ? 'rgba(255,255,255,0.76)' : '#222222';
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  cameraFitScaleRef.current = cameraFitScale;
  modelViewportOffsetXRef.current = modelViewportOffsetX;
  presentationModeRef.current = presentationMode;
  renderQualityRef.current = renderQuality;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setIsAppActive(nextState === 'active');
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const isViewerActive = isFocused && isAppActive;

    if (isViewerActive && !wasViewerActiveRef.current && viewerBundleSource && texturesReady && modelUrlReady) {
      debugLog('phone-case-viewer', 'remount after viewer became active', {
        modelUrl,
        webViewRevision,
      });
      setModelReady(false);
      setModelFailed(false);
      onModelStateChange?.('loading');
      setWebViewRevision((current) => current + 1);
    }

    wasViewerActiveRef.current = isViewerActive;
  }, [isAppActive, isFocused, modelUrl, modelUrlReady, onModelStateChange, texturesReady, viewerBundleSource, webViewRevision]);

  const resolveTextureForWebView = (uri?: string) => {
    if (!uri || uri.startsWith('data:')) {
      return uri;
    }

    if (!textureDataUriCache.has(uri)) {
      const resolutionPromise = (async () => {
        // 主路径:先落地本地并压缩到 WebGL 安全尺寸,再读 base64(治慢/治吃性能/治贴不上)。
        const boundedDataUri = await resolveBoundedPreviewTextureDataUri(uri, resolveTextureMimeType(uri)).catch(
          () => null
        );
        if (boundedDataUri) {
          return boundedDataUri;
        }

        // 兜底路径:Web 端 / 远程下载超时 / 处理失败,沿用原 fast 语义(本地读 base64,远程直连 fetch)。
        const resolvedUri = await resolveCachedDeviceAssetUri(uri, {
          strategy: 'fast',
          priority: 'high',
        });
        const textureUri = resolvedUri || uri;

        if (/^https?:\/\//i.test(textureUri)) {
          const remoteDataUri = await withTimeoutFallback(
            fetchTextureAsDataUri(textureUri),
            TEXTURE_FETCH_TIMEOUT_MS,
            ''
          );
          if (remoteDataUri) {
            return remoteDataUri;
          }
          throw new Error(`texture fetch timeout: ${textureUri}`);
        }

        const base64 = await readFileBase64(textureUri);

        return `data:${resolveTextureMimeType(uri)};base64,${base64}`;
      })();

      cacheTextureDataUri(uri, resolutionPromise);
      void resolutionPromise.catch(() => {
        if (textureDataUriCache.get(uri) === resolutionPromise) {
          textureDataUriCache.delete(uri);
        }
      });
    }

    return textureDataUriCache.get(uri);
  };

  useEffect(() => {
    let cancelled = false;
    const startedAt = Date.now();
    modelLoadStartedAtRef.current = startedAt;
    setModelUrlReady(false);

    void withTimeoutFallback(
      resolveCachedModelUri(modelUrl, {
        strategy: modelCacheStrategy === 'smart' ? 'cache-first' : modelCacheStrategy,
        priority: modelCacheStrategy === 'fast' ? 'normal' : 'high',
      }),
      // 首次渲染不等缓存下载:超时后让 WebView 直连远端,缓存继续在后台落地。
      MODEL_URL_RESOLVE_TIMEOUT_MS,
      modelUrl
    ).then((nextModelUrl) => {
      if (!cancelled) {
        const resolved = nextModelUrl || modelUrl;
        setResolvedModelUrl(resolved);
        debugLog('phone-case-viewer', 'resolved model url', {
          sourceUrl: modelUrl,
          resolvedUrl: resolved,
          cached: resolved.startsWith('file://'),
          remote: !resolved.startsWith('file://'),
          strategy: modelCacheStrategy,
          durationMs: Date.now() - startedAt,
        });
        setModelUrlReady(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [modelCacheStrategy, modelUrl]);

  useEffect(() => {
    debugLog('phone-case-viewer', 'props', {
      modelUrl,
      baseTextureUri,
      caseMaterialTextureUri,
      backgroundTextureUri,
      backgroundLayerOpacity,
      foregroundTextureUri,
      foregroundTextureUnderRing,
      ringTextureUri,
      renderModelAsAuthored,
      allowZRotation,
      autoRotateOnReady,
      modelViewportOffsetX,
      presentationMode,
    });
  }, [
    allowZRotation,
    autoRotateOnReady,
    backgroundTextureUri,
    backgroundLayerOpacity,
    baseTextureUri,
    caseMaterialTextureUri,
    foregroundTextureUri,
    foregroundTextureUnderRing,
    ringTextureUri,
    renderModelAsAuthored,
    modelUrl,
    modelViewportOffsetX,
    presentationMode,
  ]);

  useEffect(() => {
    let cancelled = false;
    setTexturesReady(false);

    const resolveTextureSafely = async (textureType: string, uri?: string) => {
      try {
        return await resolveTextureForWebView(uri);
      } catch (error) {
        debugLog(
          'phone-case-viewer',
          'texture uri resolve failed',
          {
            textureType,
            message: error instanceof Error ? error.message : String(error),
          },
          'warn'
        );
        return uri;
      }
    };

    Promise.all([
      resolveTextureSafely('base', baseTextureUri),
      resolveTextureSafely('material', caseMaterialTextureUri),
      resolveTextureSafely('background', backgroundTextureUri),
      resolveTextureSafely('foreground', foregroundTextureUri),
      resolveTextureSafely('ring', ringTextureUri),
    ])
      .then(([nextBaseTextureUri, nextCaseMaterialTextureUri, nextBackgroundTextureUri, nextForegroundTextureUri, nextRingTextureUri]) => {
        if (cancelled) {
          return;
        }

        setResolvedTextures({
          baseTextureUri: nextBaseTextureUri,
          caseMaterialTextureUri: nextCaseMaterialTextureUri,
          backgroundTextureUri: nextBackgroundTextureUri,
          backgroundLayerOpacity,
          foregroundTextureUri: nextForegroundTextureUri,
          ringTextureUri: nextRingTextureUri,
        });
        setTexturesReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [
    baseTextureUri,
    caseMaterialTextureUri,
    backgroundTextureUri,
    backgroundLayerOpacity,
    foregroundTextureUri,
    ringTextureUri,
  ]);

  useEffect(() => {
    setModelReady(false);
    setModelFailed(false);
    onModelStateChange?.('loading');
  }, [
    allowZRotation,
    backgroundTextureUri,
    baseTextureUri,
    caseMaterialTextureUri,
    foregroundTextureUri,
    foregroundTextureUnderRing,
    ringTextureUri,
    resolvedModelUrl,
    onModelStateChange,
  ]);

  // WebView 挂载后须在窗口期内收到 model:loaded / model:error,否则判定失败并给出重试,
  // 避免任何下载/解析/渲染进程异常导致“一直 loading”。
  useEffect(() => {
    if (
      !viewerBundleSource ||
      !texturesReady ||
      !modelUrlReady ||
      modelReady ||
      modelFailed
    ) {
      return;
    }

    const watchdog = setTimeout(() => {
      debugLog(
        'phone-case-viewer',
        'model load watchdog timeout',
        { modelUrl, webViewRevision },
        'error'
      );
      setModelReady(false);
      setModelFailed(true);
      onModelStateChange?.('failed');
    }, VIEWER_LOAD_WATCHDOG_MS);

    return () => {
      clearTimeout(watchdog);
    };
  }, [
    modelFailed,
    modelReady,
    modelUrl,
    modelUrlReady,
    onModelStateChange,
    texturesReady,
    viewerBundleSource,
    webViewRevision,
  ]);

  useEffect(() => {
    let mounted = true;

    loadPhoneCaseViewerBundleSource()
      .then((sourceText) => {
        if (!mounted) {
          return;
        }
        setViewerBundleSource(sourceText);
        debugLog('phone-case-viewer', 'viewer runtime loaded', { bundleLength: sourceText.length });
      })
      .catch((error) => {
        if (mounted) {
          setViewerBundleSource('');
          debugLog(
            'phone-case-viewer',
            'bundle load failed',
            { message: error instanceof Error ? error.message : String(error) },
            'error'
          );
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const source = useMemo(
    () => ({
      html: buildModelHtml({
        modelUrl: resolvedModelUrl || modelUrl,
        baseTextureUri: resolvedTextures.baseTextureUri,
        caseMaterialTextureUri: resolvedTextures.caseMaterialTextureUri,
        backgroundTextureUri: resolvedTextures.backgroundTextureUri,
        backgroundLayerOpacity: resolvedTextures.backgroundLayerOpacity,
        foregroundTextureUri: resolvedTextures.foregroundTextureUri,
        foregroundTextureUnderRing,
        ringTextureUri: resolvedTextures.ringTextureUri,
        renderModelAsAuthored,
        allowZRotation,
        cameraFitScale: cameraFitScaleRef.current,
        modelViewportOffsetX: modelViewportOffsetXRef.current,
        backgroundColor: resolvedBackgroundColor,
        presentationMode: presentationModeRef.current,
        renderQuality: renderQualityRef.current,
        progressiveStartup: Platform.OS === 'android' && renderQualityRef.current !== 'low',
        modelFallbackUrl: modelUrl,
        usingDefaultModel,
        viewerBundleSource: viewerBundleSource ?? '',
      }),
      baseUrl: getModelCacheReadAccessUri(),
    }),
    [
      allowZRotation,
      modelUrl,
      resolvedModelUrl,
      resolvedBackgroundColor,
      resolvedTextures.backgroundTextureUri,
      resolvedTextures.backgroundLayerOpacity,
      resolvedTextures.baseTextureUri,
      resolvedTextures.caseMaterialTextureUri,
      resolvedTextures.foregroundTextureUri,
      resolvedTextures.ringTextureUri,
      foregroundTextureUnderRing,
      renderModelAsAuthored,
      usingDefaultModel,
      viewerBundleSource,
    ]
  );

  useEffect(() => {
    if (!viewerBundleSource || !texturesReady) {
      return;
    }

    const timer = setTimeout(() => {
      webViewRef.current?.postMessage(
        JSON.stringify({
          type: 'viewer:auto-rotate',
          enabled: autoRotateOnReady,
        })
      );
    }, 80);

    return () => {
      clearTimeout(timer);
    };
  }, [autoRotateOnReady, resolvedModelUrl, texturesReady, viewerBundleSource]);

  useEffect(() => {
    if (!viewerBundleSource || !texturesReady || resetSignal <= 0) {
      return;
    }

    webViewRef.current?.postMessage(
      JSON.stringify({
        type: 'viewer:command',
        command: 'reset',
      })
    );
  }, [resolvedModelUrl, resetSignal, texturesReady, viewerBundleSource]);

  useEffect(() => {
    if (!viewerBundleSource || !texturesReady || !modelUrlReady) {
      return;
    }

    webViewRef.current?.postMessage(
      JSON.stringify({
        type: 'viewer:update-options',
        cameraFitScale,
        modelViewportOffsetX,
        presentationMode,
        renderQuality,
      })
    );
  }, [
    cameraFitScale,
    modelUrlReady,
    modelViewportOffsetX,
    presentationMode,
    renderQuality,
    texturesReady,
    viewerBundleSource,
  ]);

  useEffect(() => {
    if (!viewerBundleSource || !texturesReady || !modelUrlReady) {
      return;
    }

    webViewRef.current?.postMessage(
      JSON.stringify({
        type: 'viewer:pause',
        paused: !isFocused || !isAppActive,
      })
    );
  }, [isAppActive, isFocused, modelUrlReady, texturesReady, viewerBundleSource]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        payload?: {
          text?: string;
          message?: string;
          appliedBackground?: boolean;
          appliedForeground?: boolean;
          hasBackgroundTexture?: boolean;
          hasForegroundTexture?: boolean;
          meshNames?: string[];
          usingDefaultModel?: boolean;
          modelSize?: { x: number; y: number; z: number };
          cameraDistance?: number;
          requestId?: string;
          chunkIndex?: number;
          chunkCount?: number;
          base64?: string;
        };
      };
      // debugLog('phone-case-viewer', 'webview message', payload);

      if (payload.type === 'model:loaded') {
        const expectedBackgroundApplied = Boolean(resolvedTextures.backgroundTextureUri);
        const expectedForegroundApplied = Boolean(
          resolvedTextures.foregroundTextureUri || resolvedTextures.ringTextureUri
        );
        const hasExpectedTextures = expectedBackgroundApplied || expectedForegroundApplied;
        const missingExpectedBackground =
          expectedBackgroundApplied && payload.payload?.appliedBackground === false;
        const missingExpectedForeground =
          expectedForegroundApplied && payload.payload?.appliedForeground === false;
        const missingTextureLayer =
          hasExpectedTextures && (missingExpectedBackground || missingExpectedForeground);

        debugLog('phone-case-viewer', 'model loaded texture state', {
          modelUrl,
          durationMs: Date.now() - modelLoadStartedAtRef.current,
          expectedBackgroundApplied,
          expectedForegroundApplied,
          expectedRingTexture: Boolean(resolvedTextures.ringTextureUri),
          appliedBackground: payload.payload?.appliedBackground,
          appliedForeground: payload.payload?.appliedForeground,
          hasBackgroundTexture: payload.payload?.hasBackgroundTexture,
          hasForegroundTexture: payload.payload?.hasForegroundTexture,
          missingTextureLayer,
          meshNames: payload.payload?.meshNames,
          modelSize: payload.payload?.modelSize,
          cameraDistance: payload.payload?.cameraDistance,
          usingDefaultModel: payload.payload?.usingDefaultModel,
        }, missingTextureLayer ? 'error' : 'log');

        // 期望贴图但某一层最终没贴到 mesh 上(mesh 命名契约不满足 / 纹理资源解码失败):
        // 判定为渲染失败,交给上层降级为平面合成预览(带提示),避免用户看到“裸壳/缺样式”
        // 还以为是正常设计效果。用户可点重试触发一次刷新后再次尝试。
        if (missingTextureLayer) {
          loadedViewerSignatures.delete(viewerSignature);
          setModelReady(false);
          setModelFailed(true);
          onModelStateChange?.('failed');
          return;
        }

        // 双层贴图只能应用到约定的 background/foreground mesh。
        // 无对应 mesh 的模型仍是有效模型,必须保留模型预览而不是误判为加载失败。

        loadedViewerSignatures.add(viewerSignature);
        setModelReady(true);
        setModelFailed(false);
        onModelStateChange?.('loaded');
        webViewRef.current?.postMessage(
          JSON.stringify({
            type: 'viewer:auto-rotate',
            enabled: autoRotateOnReady,
          })
        );
      }

      if (payload.type === 'model:error') {
        debugLog('phone-case-viewer', 'webview model load failed', {
          modelUrl,
          message: payload.payload?.message,
        }, 'error');
        setModelReady(false);
        setModelFailed(true);
        onModelStateChange?.('failed');
      }

      if (payload.type === 'viewer:double-press') {
        onDoublePress?.();
      }

    } catch {
      // debugLog('phone-case-viewer', 'webview message', event.nativeEvent.data);
    }
  };

  const handleRenderProcessGone = (event: { nativeEvent?: unknown }) => {
    debugLog('phone-case-viewer', 'webview render process gone', event.nativeEvent, 'error');
    setModelReady(false);
    setModelFailed(false);
    onModelStateChange?.('loading');
    setWebViewRevision((current) => current + 1);
  };

  const handleRetryModel = () => {
    if (retryingModel) {
      return;
    }

    setRetryingModel(true);
    setModelReady(false);
    setModelFailed(false);
    onModelStateChange?.('loading');

    void refreshCachedModelUri(modelUrl, 'high')
      .then((nextModelUrl) => {
        setResolvedModelUrl(nextModelUrl || modelUrl);
        setModelUrlReady(true);
        setWebViewRevision((current) => current + 1);
      })
      .catch((error) => {
        debugLog(
          'phone-case-viewer',
          'retry model failed',
          { message: error instanceof Error ? error.message : String(error) },
          'error'
        );
        setModelFailed(true);
        onModelStateChange?.('failed');
      })
      .finally(() => {
        setRetryingModel(false);
      });
  };

  if (!modelUrl) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: viewerBackgroundColor,
          },
          style,
        ]}>
        <Text style={{ color: messageColor, fontSize: scaleSize(13), textAlign: 'center' }}>暂无模型</Text>
      </View>
    );
  }

  if (viewerBundleSource === undefined || !texturesReady || !modelUrlReady) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: viewerBackgroundColor,
          },
          style,
        ]}>
        <ActivityIndicator size="small" color={indicatorColor} />
      </View>
    );
  }

  if (!viewerBundleSource) {
    return (
      <View
        style={[
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: viewerBackgroundColor,
          },
          style,
        ]}>
        <Text style={{ color: messageColor, fontSize: scaleSize(13), textAlign: 'center' }}>
          渲染器加载失败
        </Text>
      </View>
    );
  }

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: viewerBackgroundColor }, style]}>
      <WebView
        key={webViewRevision}
        ref={webViewRef}
        originWhitelist={['*']}
        source={source}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        allowingReadAccessToURL={getModelCacheReadAccessUri()}
        mixedContentMode="always"
        onMessage={handleMessage}
        onError={(event) => {
          setModelFailed(true);
          setModelReady(false);
          onModelStateChange?.('failed');
          debugLog('phone-case-viewer', 'webview error', event.nativeEvent, 'error');
        }}
        onHttpError={(event) => {
          debugLog('phone-case-viewer', 'webview http error', event.nativeEvent, 'error');
        }}
        onRenderProcessGone={handleRenderProcessGone}
        onContentProcessDidTerminate={handleRenderProcessGone}
        scrollEnabled={false}
        bounces={false}
        androidLayerType="hardware"
        containerStyle={{ backgroundColor: viewerBackgroundColor }}
        style={{ flex: 1, backgroundColor: viewerBackgroundColor }}
      />
      {!modelReady ? (
        <View
          pointerEvents={modelFailed ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: overlayBackgroundColor,
            paddingHorizontal: scaleSize(20),
          }}>
          {!modelFailed ? (
            <ActivityIndicator size="small" color={indicatorColor} />
          ) : (
            <Pressable
              accessibilityRole="button"
              disabled={retryingModel}
              onPress={handleRetryModel}
              style={{
                minWidth: scaleSize(112),
                height: scaleSize(38),
                borderRadius: scaleSize(19),
                backgroundColor: isBlackPresentation ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)',
                borderWidth: 1,
                borderColor: isBlackPresentation ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.12)',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: scaleSize(14),
              }}>
              <Text
                style={{
                  color: messageColor,
                  fontSize: scaleSize(13),
                  textAlign: 'center',
                }}>
                {retryingModel ? '重试中...' : '↻ 重试模型'}
              </Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </View>
  );
}

export const PhoneCaseModelViewer = memo(PhoneCaseModelViewerBase);
