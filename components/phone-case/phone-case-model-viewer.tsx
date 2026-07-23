import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Asset } from 'expo-asset';
import { useIsFocused } from '@react-navigation/native';
import type { ViewStyle } from 'react-native';
import { ActivityIndicator, AppState, Pressable, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api';
import {
  getModelCacheReadAccessUri,
  refreshCachedModelUri,
  resolveCachedDeviceAssetUri,
  resolveCachedModelUri,
} from '@/features/app-cache/model-cache';
import { useDesignScale } from '@/hooks/use-design-scale';
import { readFileBase64, readFileText } from '@/utils/file-system';

type PhoneCaseModelViewerProps = {
  modelUrl: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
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

function buildViewerSignature({
  modelUrl,
  baseTextureUri,
  caseMaterialTextureUri,
  backgroundTextureUri,
  backgroundLayerOpacity,
  foregroundTextureUri,
}: Pick<
  PhoneCaseModelViewerProps,
  | 'modelUrl'
  | 'baseTextureUri'
  | 'caseMaterialTextureUri'
  | 'backgroundTextureUri'
  | 'backgroundLayerOpacity'
  | 'foregroundTextureUri'
>) {
  return [
    modelUrl,
    baseTextureUri ?? '',
    caseMaterialTextureUri ?? '',
    backgroundTextureUri ?? '',
    backgroundLayerOpacity ?? '',
    foregroundTextureUri ?? '',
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
  return loadPhoneCaseViewerBundleSource().catch(() => undefined);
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
  const response = await fetch(uri);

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
  allowZRotation: boolean;
  cameraFitScale?: number;
  modelViewportOffsetX?: number;
  backgroundColor: string;
  presentationMode?: 'default' | 'black' | 'blackGrid' | 'transparent';
  renderQuality?: 'high' | 'balanced' | 'performance' | 'low';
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
    function getMaxPixelRatio() {
      return isLowRenderQuality() ? 1 : isPerformanceRenderQuality() ? 1.15 : isHighRenderQuality() ? 2 : 1.5;
    }
    function getActiveFrameInterval() {
      return 1000 / (isLowRenderQuality() ? 12 : isPerformanceRenderQuality() ? 30 : isHighRenderQuality() ? 54 : 45);
    }
    function getIdleFrameInterval() {
      return 1000 / (isLowRenderQuality() ? 4 : isPerformanceRenderQuality() ? 12 : isHighRenderQuality() ? 22 : 18);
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
    const { THREE, FBXLoader, GLTFLoader, OBJLoader, OrbitControls, STLLoader } = window.PhoneCaseViewerRuntime;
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
    const glowMaterials = [];
    let isInteracting = false;
    let glowBoost = 0;
    let glowBoostTarget = 0;
    let lastControlSampleTime = performance.now();
    let lastAzimuthAngle = 0;
    let lastPolarAngle = 0;
    let animationFrameId = 0;
    let lastRenderFrameAt = 0;
    let activeRenderUntil = performance.now() + 2200;
    let rendererPaused = false;
    let groundGrid = null;
    // Keep the printed artwork un-tonemapped, while giving the physical shell enough
    // exposure to read as a clear, well-lit product rather than a grey silhouette.
    const GLTF_VIEWER_EXPOSURE = 0.82;
    const DIY_TEXTURE_CONTENT_RATIO = 220 / 460;
    const environmentCanvas = document.createElement('canvas');
    const environmentContext = environmentCanvas.getContext('2d');

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, getMaxPixelRatio()));
    renderer.setClearColor(isBlackMode ? 0x000000 : 0xffffff, isBlackMode ? 1 : 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = GLTF_VIEWER_EXPOSURE;
    renderer.physicallyCorrectLights = true;
    renderer.shadowMap.enabled = !isLowRenderQuality();
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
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
      controls.enabled = !isLowRenderQuality();
      controls.enableDamping = !isLowRenderQuality();
      controls.dampingFactor = isLowRenderQuality() ? 0 : 0.18;

      if (isLowRenderQuality()) {
        isInteracting = false;
      }

      boostRendering(700);
    }

    function createStudioEnvironmentMap() {
      if (!environmentContext) {
        return null;
      }

      // Use broad, soft studio gradients. RoomEnvironment contains rectangular panels
      // that become hard white reflections on transparent and metallic case materials.
      environmentCanvas.width = 1024;
      environmentCanvas.height = 512;
      environmentContext.fillStyle = '#cbd2db';
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      const skyGradient = environmentContext.createLinearGradient(0, 0, 0, environmentCanvas.height * 0.48);
      skyGradient.addColorStop(0, '#f1f4f7');
      skyGradient.addColorStop(0.45, '#dde4eb');
      skyGradient.addColorStop(1, 'rgba(203,210,219,0)');
      environmentContext.fillStyle = skyGradient;
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      const floorGradient = environmentContext.createLinearGradient(0, environmentCanvas.height * 0.6, 0, environmentCanvas.height);
      floorGradient.addColorStop(0, 'rgba(105,117,132,0)');
      floorGradient.addColorStop(1, '#6e7988');
      environmentContext.fillStyle = floorGradient;
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      const keyLight = environmentContext.createRadialGradient(
        environmentCanvas.width * 0.22,
        environmentCanvas.height * 0.14,
        10,
        environmentCanvas.width * 0.22,
        environmentCanvas.height * 0.14,
        environmentCanvas.width * 0.3
      );
      keyLight.addColorStop(0, 'rgba(255,253,250,0.88)');
      keyLight.addColorStop(0.25, 'rgba(248,250,252,0.5)');
      keyLight.addColorStop(1, 'rgba(200,206,214,0)');
      environmentContext.fillStyle = keyLight;
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      const fillLight = environmentContext.createRadialGradient(
        environmentCanvas.width * 0.76,
        environmentCanvas.height * 0.2,
        6,
        environmentCanvas.width * 0.76,
        environmentCanvas.height * 0.2,
        environmentCanvas.width * 0.22
      );
      fillLight.addColorStop(0, 'rgba(238,243,250,0.58)');
      fillLight.addColorStop(1, 'rgba(200,206,214,0)');
      environmentContext.fillStyle = fillLight;
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      // Broad arc lights keep the case highlight rounded while avoiding the rectangular panel
      // reflections produced by the default room environment.
      environmentContext.save();
      environmentContext.lineCap = 'round';
      environmentContext.lineWidth = environmentCanvas.width * 0.082;
      environmentContext.shadowColor = 'rgba(255,252,246,0.5)';
      environmentContext.shadowBlur = environmentCanvas.width * 0.064;
      environmentContext.strokeStyle = 'rgba(255,252,246,0.4)';
      environmentContext.beginPath();
      environmentContext.arc(
        environmentCanvas.width * 0.26,
        environmentCanvas.height * 0.2,
        environmentCanvas.width * 0.23,
        Math.PI * 0.76,
        Math.PI * 1.58
      );
      environmentContext.stroke();
      environmentContext.lineWidth = environmentCanvas.width * 0.058;
      environmentContext.shadowColor = 'rgba(225,235,248,0.38)';
      environmentContext.shadowBlur = environmentCanvas.width * 0.048;
      environmentContext.strokeStyle = 'rgba(225,235,248,0.28)';
      environmentContext.beginPath();
      environmentContext.arc(
        environmentCanvas.width * 0.76,
        environmentCanvas.height * 0.24,
        environmentCanvas.width * 0.18,
        Math.PI * 1.16,
        Math.PI * 1.9
      );
      environmentContext.stroke();
      environmentContext.restore();

      const environmentTexture = new THREE.CanvasTexture(environmentCanvas);
      environmentTexture.colorSpace = THREE.SRGBColorSpace;
      environmentTexture.mapping = THREE.EquirectangularReflectionMapping;
      environmentTexture.needsUpdate = true;

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileEquirectangularShader();
      const renderTarget = pmremGenerator.fromEquirectangular(environmentTexture);
      environmentTexture.dispose();
      pmremGenerator.dispose();
      return renderTarget.texture;
    }

    const environmentMap = createStudioEnvironmentMap();
    if (environmentMap) {
      scene.environment = environmentMap;
      scene.environmentIntensity = 1.02;
    }
    scene.background = null;
    gridScene.background = isBlackMode ? new THREE.Color(0x000000) : null;

    scene.add(new THREE.AmbientLight(0xffffff, 0.06));
    scene.add(new THREE.HemisphereLight(0xf8fbff, 0x7d8998, 0.3));
    const keyLight = new THREE.DirectionalLight(0xfff8f0, 0.74);
    keyLight.position.set(3.2, 4.6, 5.8);
    keyLight.castShadow = !isLowRenderQuality();
    keyLight.shadow.mapSize.set(isHighRenderQuality() ? 1536 : 1024, isHighRenderQuality() ? 1536 : 1024);
    keyLight.shadow.camera.near = 0.1;
    keyLight.shadow.camera.far = 60;
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -8;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.018;
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xedf2f8, 0.22);
    fillLight.position.set(-3.8, 2.4, 3.1);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.28);
    rimLight.position.set(0.4, 3.8, -5.4);
    scene.add(rimLight);
    // External, heavily feathered spotlights make the studio arc reflections move naturally
    // over the shell as the user rotates it. They are lights in the scene, never emissive UI effects.
    const arcKeySpot = new THREE.SpotLight(0xfffaf4, 180, 0, Math.PI * 0.26, 0.92, 1.6);
    arcKeySpot.position.set(4.6, 5.8, 7.2);
    arcKeySpot.target.position.set(0, 0, 0);
    scene.add(arcKeySpot);
    scene.add(arcKeySpot.target);
    const arcFillSpot = new THREE.SpotLight(0xe3efff, 68, 0, Math.PI * 0.22, 0.94, 1.8);
    arcFillSpot.position.set(-4.4, 3.8, 4.8);
    arcFillSpot.target.position.set(0, -0.4, 0);
    scene.add(arcFillSpot);
    scene.add(arcFillSpot.target);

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

    function drawTextureIntoAtlas(context, sourceTexture, size, modelUvContentWidth, coverageMode) {
      const source = getTextureImageSize(sourceTexture);

      if (!source) {
        return null;
      }

      const { image, width, height } = source;
      const isSquareAtlas = Math.abs(width - height) <= 2;
      const sourceContentWidth = isSquareAtlas && coverageMode !== 'back' ? size * 0.5 : width;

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
        0,
        0,
        modelUvContentWidth,
        size
      );
      context.restore();

      return {
        isSquareAtlas,
        sourceWidth: width,
        sourceHeight: height,
        sourceContentWidth,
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

    function getMeshUvContentRatio(model, meshName) {
      const targetName = normalizeObjectName(meshName);
      let ratio = null;

      if (!model || !targetName) {
        return null;
      }

      model.traverse((node) => {
        if (ratio || !node.isMesh || normalizeObjectName(node.name) !== targetName) {
          return;
        }

        const uvAttribute = node.geometry && node.geometry.attributes && node.geometry.attributes.uv;
        if (!uvAttribute || typeof uvAttribute.count !== 'number') {
          return;
        }

        let minU = Infinity;
        let maxU = -Infinity;

        for (let index = 0; index < uvAttribute.count; index += 1) {
          const u = uvAttribute.getX(index);

          if (Number.isFinite(u)) {
            minU = Math.min(minU, u);
            maxU = Math.max(maxU, u);
          }
        }

        const width = maxU - minU;
        if (Number.isFinite(width) && width > 0 && width <= 1.5) {
          ratio = Math.min(Math.max(width, 0.05), 1);
        }
      });

      return ratio;
    }

    function createUvAtlasTexture(sourceTexture, type, contentRatio) {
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
      const resolvedContentRatio =
        Number.isFinite(contentRatio) && contentRatio > 0
          ? Math.min(Math.max(contentRatio, 0.05), 1)
          : DIY_TEXTURE_CONTENT_RATIO;
      const modelUvContentWidth = size * resolvedContentRatio;
      context.clearRect(0, 0, size, size);
      const atlasInfo = drawTextureIntoAtlas(context, sourceTexture, size, modelUvContentWidth, 'editable');
      const texture = createCanvasTexture(canvas);

      postViewerMessage('texture:atlas', {
        type,
        isSquareAtlas,
        sourceWidth: width,
        sourceHeight: height,
        atlasWidth: size,
        atlasHeight: size,
        contentWidth: modelUvContentWidth,
        contentRatio: resolvedContentRatio,
        sourceContentWidth: atlasInfo && atlasInfo.sourceContentWidth,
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

    function createGlowMaterial() {
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: {
          uTime: { value: 0 },
          uGlowBoost: { value: 0 },
          uGlowColor: { value: new THREE.Color(0xf6fbff) },
        },
        vertexShader:
          [
            'varying vec3 vWorldNormal;',
            'varying vec3 vWorldPosition;',
            '',
            'void main() {',
            '  vec4 worldPosition = modelMatrix * vec4(position, 1.0);',
            '  vWorldPosition = worldPosition.xyz;',
            '  vWorldNormal = normalize(mat3(modelMatrix) * normal);',
            '  gl_Position = projectionMatrix * viewMatrix * worldPosition;',
            '}',
          ].join('\\n'),
        fragmentShader:
          [
            'uniform float uTime;',
            'uniform float uGlowBoost;',
            'uniform vec3 uGlowColor;',
            'varying vec3 vWorldNormal;',
            'varying vec3 vWorldPosition;',
            '',
            'void main() {',
            '  vec3 viewDirection = normalize(cameraPosition - vWorldPosition);',
            '  float fresnel = pow(1.0 - max(dot(normalize(vWorldNormal), viewDirection), 0.0), 1.45);',
            '  float sweep = 0.5 + 0.5 * sin((vWorldPosition.y * 22.0) + (vWorldPosition.x * 12.0) + (uTime * 2.2));',
            '  float edgeMask = smoothstep(0.03, 0.72, fresnel);',
            '  float glow = edgeMask * (0.22 + (uGlowBoost * 0.48)) * (0.84 + sweep * 0.4);',
            '',
            '  if (glow <= 0.001) {',
            '    discard;',
            '  }',
            '',
            '  gl_FragColor = vec4(uGlowColor, glow);',
            '}',
          ].join('\\n'),
      });
      material.polygonOffset = true;
      material.polygonOffsetFactor = -4;
      material.polygonOffsetUnits = -4;

      return material;
    }

    function attachGlowOverlay(node, renderOrder) {
      if (!node.isMesh || !node.geometry) {
        return;
      }

      const glowMesh = new THREE.Mesh(node.geometry, createGlowMaterial());
      glowMesh.renderOrder = renderOrder + 2;
      glowMesh.position.copy(node.position);
      glowMesh.rotation.copy(node.rotation);
      glowMesh.scale.copy(node.scale);
      glowMesh.frustumCulled = node.frustumCulled;
      glowMesh.raycast = () => null;
      glowMesh.name = (node.name || 'mesh') + '__glow';
      node.add(glowMesh);
      glowMaterials.push(glowMesh.material);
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

    function updateGlowTargetFromControls() {
      const now = performance.now();
      const azimuth = controls.getAzimuthalAngle();
      const polar = controls.getPolarAngle();
      const deltaTime = Math.max(now - lastControlSampleTime, 16);
      const deltaAngle =
        Math.abs(azimuth - lastAzimuthAngle) +
        Math.abs(polar - lastPolarAngle);
      const normalizedVelocity = Math.min((deltaAngle / deltaTime) * 108, 1);
      const nextTarget = Math.max(0.2, normalizedVelocity);

      glowBoostTarget = Math.max(glowBoostTarget, nextTarget);
      lastControlSampleTime = now;
      lastAzimuthAngle = azimuth;
      lastPolarAngle = polar;
    }

    controls.addEventListener('start', () => {
      stopReadyAnimationForUserInput();
      isInteracting = true;
      boostRendering(1600);
      glowBoostTarget = Math.max(glowBoostTarget, 0.42);
      updateGlowTargetFromControls();
    });
    controls.addEventListener('change', () => {
      boostRendering(800);
      updateGlowTargetFromControls();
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
      if (!autoRotateEnabled || !currentModel || hasRunReadyAnimation) {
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
            config.renderQuality = message.renderQuality;
            applyRenderQualityOptions();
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

    function shouldNormalizeSideMaterial(material) {
      const materialName = normalizeObjectName(material && material.name);

      if (materialName.includes('logo')) {
        return false;
      }

      return materialName.includes('side dark lines') || materialName === 'matte metallic grey';
    }

    function normalizeSideMaterial(node) {
      if (!node.isMesh || !node.material) {
        return null;
      }

      const materials = Array.isArray(node.material) ? node.material : [node.material];
      const normalizedMaterials = [];

      for (const material of materials) {
        if (!shouldNormalizeSideMaterial(material)) {
          continue;
        }

        const materialName = normalizeObjectName(material && material.name);
        const targetColor = materialName === 'matte metallic grey' ? 0.62 : 0.58;

        if (material.color) {
          material.color.setRGB(targetColor, targetColor, targetColor);
        }

        if (typeof material.metalness === 'number') {
          material.metalness = Math.min(material.metalness, 0.02);
        }

        if (typeof material.roughness === 'number') {
          material.roughness = Math.max(material.roughness, 0.68);
        }

        material.needsUpdate = true;
        normalizedMaterials.push(material.name || '');
      }

      return normalizedMaterials.length > 0 ? normalizedMaterials : null;
    }

    function enhanceStudioReflectionMaterial(node) {
      const nodeName = normalizeObjectName(node && node.name);

      if (!node || !node.isMesh || nodeName === 'background' || nodeName === 'foreground' || !node.material) {
        return;
      }

      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!material || shouldNormalizeSideMaterial(material) || typeof material.roughness !== 'number') {
          continue;
        }

        // Let the rounded environment arcs read on the shell, without affecting print surfaces.
        // The bundled 17 Pro Max shell uses a nearly-white baked base texture. Tint only this
        // physical shell material so its contours remain readable under the black presentation.
        if (normalizeObjectName(material.name) === 'promax17_m' && material.color) {
          material.color.setRGB(0.88, 0.9, 0.93);
        }
        material.roughness = Math.min(material.roughness, 0.16);
        if (typeof material.envMapIntensity === 'number') {
          material.envMapIntensity = Math.max(material.envMapIntensity, 1.5);
        }
        if (typeof material.clearcoat === 'number') {
          material.clearcoat = Math.max(material.clearcoat, 0.82);
        }
        if (typeof material.clearcoatRoughness === 'number') {
          material.clearcoatRoughness = Math.min(material.clearcoatRoughness, 0.12);
        }
        if (material.isMeshPhysicalMaterial && typeof material.transmission === 'number' && material.transmission > 0) {
          material.transmission = Math.max(material.transmission, 0.88);
          material.thickness = Math.max(Number(material.thickness) || 0, 0.12);
          material.ior = 1.46;
        }
        material.needsUpdate = true;
      }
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
          status.style.display = 'none';
          postViewerMessage('model:loaded', payload);
        });
      });
    }

async function init() {
      setStatus('贴图加载中...');
      const [rawBackgroundTexture, rawForegroundTexture] = await Promise.all([
        loadTexture(config.backgroundTextureUri),
        loadTexture(config.foregroundTextureUri),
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
            const backgroundContentRatio = getMeshUvContentRatio(model, 'background') || DIY_TEXTURE_CONTENT_RATIO;
            const foregroundContentRatio = getMeshUvContentRatio(model, 'foreground') || backgroundContentRatio;
            const backgroundTexture = createUvAtlasTexture(rawBackgroundTexture, 'background', backgroundContentRatio);
            const editableBackgroundTexture = createUvAtlasTexture(rawBackgroundTexture, 'background-editable', foregroundContentRatio);
            const foregroundTexture = createUvAtlasTexture(rawForegroundTexture, 'foreground', foregroundContentRatio);
            const meshNames = [];
            const normalizedSideMaterials = [];
            let appliedBackground = false;
            let appliedForeground = false;
            let hasBackgroundMesh = false;
            let foregroundLayerLift = 0;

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
                node.castShadow = !isLowRenderQuality() && name !== 'background' && name !== 'foreground';
                node.receiveShadow = true;
              }

              const normalizedMaterials = normalizeSideMaterial(node);
              if (normalizedMaterials) {
                normalizedSideMaterials.push(...normalizedMaterials);
              }
              enhanceStudioReflectionMaterial(node);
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
              backgroundContentRatio,
              foregroundContentRatio,
              meshNames,
              normalizedSideMaterials,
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
      glowBoostTarget *= isInteracting ? 0.97 : 0.94;
      glowBoost += (glowBoostTarget - glowBoost) * (isInteracting ? 0.26 : 0.12);
      const elapsed = performance.now() * 0.001;
      for (const material of glowMaterials) {
        if (!material || !material.uniforms) {
          continue;
        }
        material.uniforms.uTime.value = elapsed;
        material.uniforms.uGlowBoost.value = Math.min(1, Math.max(0.18, glowBoost));
      }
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
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      disposeGroundGrid();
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
      }),
    [
      backgroundLayerOpacity,
      backgroundTextureUri,
      baseTextureUri,
      caseMaterialTextureUri,
      foregroundTextureUri,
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
      textureDataUriCache.set(
        uri,
        (async () => {
          const resolvedUri = await resolveCachedDeviceAssetUri(uri, {
            strategy: 'fast',
            priority: 'high',
          });
          const textureUri = resolvedUri || uri;

          if (/^https?:\/\//i.test(textureUri)) {
            return fetchTextureAsDataUri(textureUri);
          }

          const base64 = await readFileBase64(textureUri);

          return `data:${resolveTextureMimeType(uri)};base64,${base64}`;
        })()
      );
    }

    return textureDataUriCache.get(uri);
  };

  useEffect(() => {
    let cancelled = false;
    const startedAt = Date.now();
    modelLoadStartedAtRef.current = startedAt;
    setModelUrlReady(false);

    void resolveCachedModelUri(modelUrl, {
      strategy: modelCacheStrategy === 'smart' ? 'cache-first' : modelCacheStrategy,
      priority: modelCacheStrategy === 'fast' ? 'normal' : 'high',
    })
      .then((nextModelUrl) => {
        if (!cancelled) {
          setResolvedModelUrl(nextModelUrl || modelUrl);
          debugLog('phone-case-viewer', 'resolved model url', {
            sourceUrl: modelUrl,
            resolvedUrl: nextModelUrl || modelUrl,
            cached: Boolean((nextModelUrl || modelUrl).startsWith('file://')),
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
    modelUrl,
    modelViewportOffsetX,
    presentationMode,
  ]);

  useEffect(() => {
    let cancelled = false;
    setTexturesReady(false);

    Promise.all([
      resolveTextureForWebView(baseTextureUri),
      resolveTextureForWebView(caseMaterialTextureUri),
      resolveTextureForWebView(backgroundTextureUri),
      resolveTextureForWebView(foregroundTextureUri),
    ])
      .then(([nextBaseTextureUri, nextCaseMaterialTextureUri, nextBackgroundTextureUri, nextForegroundTextureUri]) => {
        if (cancelled) {
          return;
        }

        setResolvedTextures({
          baseTextureUri: nextBaseTextureUri,
          caseMaterialTextureUri: nextCaseMaterialTextureUri,
          backgroundTextureUri: nextBackgroundTextureUri,
          backgroundLayerOpacity,
          foregroundTextureUri: nextForegroundTextureUri,
        });
        setTexturesReady(true);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }

        debugLog(
          'phone-case-viewer',
          'texture uri resolve failed',
          { message: error instanceof Error ? error.message : String(error) },
          'error'
        );
        setResolvedTextures({
          baseTextureUri,
          caseMaterialTextureUri,
          backgroundTextureUri,
          backgroundLayerOpacity,
          foregroundTextureUri,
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
    resolvedModelUrl,
    onModelStateChange,
  ]);

  useEffect(() => {
    let mounted = true;

    loadPhoneCaseViewerBundleSource()
      .then((sourceText) => {
        if (mounted) {
          setViewerBundleSource(sourceText);
          debugLog('phone-case-viewer', 'bundle loaded', { length: sourceText.length });
        }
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
        allowZRotation,
        cameraFitScale: cameraFitScaleRef.current,
        modelViewportOffsetX: modelViewportOffsetXRef.current,
        backgroundColor: resolvedBackgroundColor,
        presentationMode: presentationModeRef.current,
        renderQuality: renderQualityRef.current,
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
  }, [cameraFitScale, modelUrlReady, modelViewportOffsetX, presentationMode, renderQuality, texturesReady, viewerBundleSource]);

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
        };
      };
      // debugLog('phone-case-viewer', 'webview message', payload);

      if (payload.type === 'model:loaded') {
        const expectedBackgroundApplied = Boolean(resolvedTextures.backgroundTextureUri);
        const expectedForegroundApplied = Boolean(resolvedTextures.foregroundTextureUri);
        const missingExpectedBackground =
          expectedBackgroundApplied && payload.payload?.appliedBackground === false;
        const missingExpectedForeground =
          expectedForegroundApplied && payload.payload?.appliedForeground === false;

        debugLog('phone-case-viewer', 'model loaded texture state', {
          modelUrl,
          durationMs: Date.now() - modelLoadStartedAtRef.current,
          expectedBackgroundApplied,
          expectedForegroundApplied,
          appliedBackground: payload.payload?.appliedBackground,
          appliedForeground: payload.payload?.appliedForeground,
          hasBackgroundTexture: payload.payload?.hasBackgroundTexture,
          hasForegroundTexture: payload.payload?.hasForegroundTexture,
          usingDefaultModel: payload.payload?.usingDefaultModel,
          modelSize: payload.payload?.modelSize,
          cameraDistance: payload.payload?.cameraDistance,
          meshNames: payload.payload?.meshNames,
        }, missingExpectedBackground || missingExpectedForeground ? 'warn' : 'log');

        // 双层贴图只能应用到约定的 background/foreground mesh。
        // 无对应 mesh 的模型仍是有效模型，必须保留模型预览而不是误判为加载失败。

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
