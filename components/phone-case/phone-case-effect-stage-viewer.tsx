import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { ViewStyle } from 'react-native';
import { ActivityIndicator, Image, Platform, Pressable, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api';
import {
  getModelCacheReadAccessUri,
  refreshCachedModelUri,
  resolveCachedModelUri,
} from '@/features/app-cache/model-cache';

import { loadPhoneCaseViewerBundleSource } from './phone-case-model-viewer';

export type PhoneCaseEffectStageModel = {
  key: string;
  modelUrl: string;
  modelFallbackUrl?: string;
  fallbackImageUri?: string;
};

type PhoneCaseEffectStageViewerProps = {
  models: PhoneCaseEffectStageModel[];
  activeIndex: number;
  cameraFitScale?: number;
  renderQuality?: 'high' | 'balanced' | 'performance' | 'low';
  presentationMode?: 'default' | 'black' | 'blackGrid' | 'transparent';
  preloadRadius?: number;
  showNeighborModels?: boolean;
  onModelStateChange?: (index: number, state: 'loading' | 'loaded' | 'failed') => void;
  onDoublePressCenter?: () => void;
  style?: ViewStyle;
};

const STAGE_MODEL_CACHE_RESOLVE_TIMEOUT_MS = 1200;

function serialize(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallbackValue: T) {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => {
      resolve(fallbackValue);
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallbackValue);
      }
    );
  });
}

function buildEffectStageHtml(params: {
  models: PhoneCaseEffectStageModel[];
  activeIndex: number;
  cameraFitScale?: number;
  renderQuality?: 'high' | 'balanced' | 'performance' | 'low';
  progressiveStartup?: boolean;
  presentationMode?: 'default' | 'black' | 'blackGrid' | 'transparent';
  preloadRadius: number;
  showNeighborModels: boolean;
  viewerBundleSource: string;
}) {
  const { viewerBundleSource, ...viewerConfig } = params;
  const payload = serialize(viewerConfig);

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
      background: #000000;
      touch-action: none;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    canvas {
      display: block;
    }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
${viewerBundleSource}
  </script>
  <script>
    const config = ${payload};
    config.renderQuality = config.renderQuality || 'balanced';
    let targetRenderQuality = config.renderQuality;
    let progressiveStartupActive = Boolean(config.progressiveStartup);
    let qualityUpgradeTimer = null;
    if (progressiveStartupActive) {
      config.renderQuality = 'loading';
    }
    config.presentationMode = config.presentationMode || 'blackGrid';
    config.preloadRadius = Math.max(0, Number(config.preloadRadius || 0));
    config.showNeighborModels = Boolean(config.showNeighborModels);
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
    function getFrameInterval() {
      return 1000 / (isLoadingRenderQuality() ? 20 : isLowRenderQuality() ? 18 : isPerformanceRenderQuality() ? 30 : isHighRenderQuality() ? 54 : 45);
    }

    function postViewerMessage(type, payload) {
      try {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
      } catch (error) {}
    }

    const { THREE, FBXLoader, GLTFLoader, OBJLoader, OrbitControls, RoomEnvironment, STLLoader } = window.PhoneCaseViewerRuntime;
    const root = document.getElementById('root');
    const scene = new THREE.Scene();
    const gridScene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    const gridCamera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({
      antialias: !isLowRenderQuality(),
      alpha: true,
      powerPreference: isLowRenderQuality() ? 'low-power' : 'high-performance',
    });
    const controls = new OrbitControls(camera, renderer.domElement);
    const loadedModels = new Array(config.models.length).fill(null);
    const loadingModelPromises = new Map();
    const queuedModelLoads = new Set();
    const queuedModelResolvers = new Map();
    let activeIndex = Math.max(0, Math.min(Number(config.activeIndex || 0), Math.max(config.models.length - 1, 0)));
    let resizeObserver = null;
    let groundGrid = null;
    let preloadTimer = null;
    let animationFrameId = null;
    let isModelLoadInProgress = false;
    let disposed = false;
    let lastTapAt = 0;
    let lastDoublePressNotifiedAt = 0;
    let lastRenderFrameAt = 0;
    let readyAnimationTimer = null;
    let readyAnimationRunId = 0;
    const DIRECT_MODEL_LIGHTING = {
      ambientLightIntensity: 0.25,
      keyLightIntensity: 0.35,
      fillLightIntensity: 0.06,
      environmentIntensity: 0.30,
      exposure: 0.72,
    };

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, getMaxPixelRatio()));
    renderer.setSize(1, 1, false);
    renderer.setClearColor(isBlackMode ? 0x000000 : 0xffffff, isBlackMode ? 1 : 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = DIRECT_MODEL_LIGHTING.exposure;
    renderer.physicallyCorrectLights = true;
    renderer.shadowMap.enabled = !isLowRenderQuality() && !isLoadingRenderQuality();
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.opacity = progressiveStartupActive ? '0' : '1';
    renderer.domElement.style.transition = 'opacity 120ms ease-out';
    root.appendChild(renderer.domElement);

    let environmentRenderTarget = null;
    function ensureEnvironmentReady() {
      if (environmentRenderTarget) {
        return;
      }

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnvironment = new RoomEnvironment();
      environmentRenderTarget = pmremGenerator.fromScene(roomEnvironment);
      scene.environment = environmentRenderTarget.texture;
      scene.environmentIntensity = DIRECT_MODEL_LIGHTING.environmentIntensity;
      roomEnvironment.dispose();
      pmremGenerator.dispose();
    }

    if (!progressiveStartupActive) {
      ensureEnvironmentReady();
    }
    scene.background = null;
    gridScene.background = isBlackMode ? new THREE.Color(0x000000) : null;
    scene.add(new THREE.AmbientLight(0xffffff, DIRECT_MODEL_LIGHTING.ambientLightIntensity));
    const keyLight = new THREE.DirectionalLight(0xffffff, DIRECT_MODEL_LIGHTING.keyLightIntensity);
    keyLight.position.set(3.2, 4.6, 5.8);
    keyLight.castShadow = !isLowRenderQuality() && !isLoadingRenderQuality();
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
    const fillLight = new THREE.DirectionalLight(0xdceaff, DIRECT_MODEL_LIGHTING.fillLightIntensity);
    fillLight.position.set(-4.8, 2.2, 2.6);
    scene.add(fillLight);

    controls.enabled = !isLowRenderQuality();
    controls.enableDamping = !isLowRenderQuality();
    controls.dampingFactor = isLowRenderQuality() ? 0 : 0.18;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.rotateSpeed = 1.15;
    controls.zoomSpeed = 1.65;
    controls.minDistance = 0.1;
    controls.maxDistance = 100;
    controls.minPolarAngle = Math.PI / 2 - Math.PI / 4;
    controls.maxPolarAngle = Math.PI / 2 + Math.PI / 4;
    controls.minAzimuthAngle = -Math.PI / 2;
    controls.maxAzimuthAngle = Math.PI / 2;

    function applyRenderQualityOptions() {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, getMaxPixelRatio()));
      renderer.shadowMap.enabled = !isLowRenderQuality() && !isLoadingRenderQuality();
      keyLight.castShadow = !isLowRenderQuality() && !isLoadingRenderQuality();
      const shadowMapSize = isHighRenderQuality() ? 1536 : 1024;
      keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      controls.enabled = !isLowRenderQuality();
      controls.enableDamping = !isLowRenderQuality();
      controls.dampingFactor = isLowRenderQuality() ? 0 : 0.18;
    }

    function scheduleProgressiveQualityUpgrade(onReady) {
      if (!progressiveStartupActive || qualityUpgradeTimer) {
        return;
      }

      qualityUpgradeTimer = setTimeout(() => {
        qualityUpgradeTimer = null;
        ensureEnvironmentReady();
        config.renderQuality = targetRenderQuality;
        progressiveStartupActive = false;
        applyRenderQualityOptions();
        renderFrame();
        // Wait for Android WebView's post-compilation frames before revealing the canvas.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            renderer.domElement.style.opacity = '1';
            runReadyAnimation();
            if (typeof onReady === 'function') {
              onReady();
            }
          });
        });
      }, 120);
    }

    function notifyDoublePress() {
      const now = Date.now();
      if (now - lastDoublePressNotifiedAt < 450) {
        return;
      }
      lastDoublePressNotifiedAt = now;
      postViewerMessage('viewer:double-press', {});
    }

    function clearReadyAnimation() {
      if (readyAnimationTimer) {
        clearTimeout(readyAnimationTimer);
        readyAnimationTimer = null;
      }
      readyAnimationRunId += 1;
    }

    function stopReadyAnimationForUserInput() {
      clearReadyAnimation();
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

    function wrapIndex(index, length) {
      if (length <= 0) {
        return 0;
      }
      return (index + length) % length;
    }

    function normalizeModelUrlExtension(url) {
      const urlText = String(url || '');
      const dataExtensionMatch = urlText.match(/^data:[^,]*(?:;model-ext=(glb|gltf|fbx|obj|stl))[^,]*,/i);

      if (dataExtensionMatch && dataExtensionMatch[1]) {
        return dataExtensionMatch[1].toLowerCase();
      }

      const normalized = urlText.split('?')[0].split('#')[0].toLowerCase();
      if (normalized.endsWith('.glb')) return 'gltf';
      if (normalized.endsWith('.gltf')) return 'gltf';
      if (normalized.endsWith('.fbx')) return 'fbx';
      if (normalized.endsWith('.obj')) return 'obj';
      if (normalized.endsWith('.stl')) return 'stl';
      return 'gltf';
    }

    function createModelLoader(extension) {
      if (extension === 'fbx') return new FBXLoader();
      if (extension === 'obj') return new OBJLoader();
      if (extension === 'stl') return new STLLoader();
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
      return metadata.includes(';base64') ? atob(payload) : decodeURIComponent(payload);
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

    function normalizeLoadedModel(extension, loaded) {
      if (!loaded) return null;
      if (extension === 'gltf') return loaded.scene || loaded;
      if (extension === 'fbx' || extension === 'obj') return loaded;
      if (extension === 'stl') {
        return new THREE.Mesh(
          loaded,
          new THREE.MeshStandardMaterial({ color: 0xf3f3f3, metalness: 0.08, roughness: 0.78 })
        );
      }
      return loaded.scene || loaded;
    }

    function normalizeObjectName(value) {
      return String(value || '').trim().toLowerCase();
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

    function prepareModel(model) {
      model.traverse((node) => {
        if (node.isMesh) {
          const meshName = normalizeObjectName(node.name);
          node.castShadow = !isLowRenderQuality() && meshName !== 'background' && meshName !== 'foreground';
          node.receiveShadow = true;
        }
      });
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.sub(center);
      model.userData.basePosition = { x: model.position.x, y: model.position.y, z: model.position.z };
      const centeredBox = new THREE.Box3().setFromObject(model);
      const size = centeredBox.getSize(new THREE.Vector3());
      const maxDimension = getSafeMaxDimension(size);
      model.userData.baseSize = { x: size.x, y: size.y, z: size.z };
      model.userData.baseRadius = maxDimension;
      model.userData.minY = centeredBox.min.y;
      return model;
    }

    function getModelBasePosition(model) {
      return model.userData.basePosition || { x: 0, y: 0, z: 0 };
    }

    function getModelTargetPosition(item) {
      const basePosition = getModelBasePosition(item.model);
      const target = item.target || { x: 0, z: 0 };
      return {
        x: basePosition.x + target.x,
        y: basePosition.y,
        z: basePosition.z + target.z,
      };
    }

    function getActiveModelItem() {
      return loadedModels[activeIndex] || null;
    }

    function disposeGroundGrid() {
      if (!groundGrid) return;
      gridScene.remove(groundGrid);
      groundGrid.geometry && groundGrid.geometry.dispose();
      const materials = Array.isArray(groundGrid.material) ? groundGrid.material : [groundGrid.material];
      for (const material of materials) {
        material.dispose();
      }
      groundGrid = null;
    }

    function createGroundGrid() {
      disposeGroundGrid();

      if (!isBlackGridMode) {
        return;
      }

      // The grid is a fixed stage, not a model-derived floor. It must keep the
      // exact same position, size, and perspective while each model loads/moves.
      const gridY = -1.72;
      const gridSize = 8.8;
      const divisions = isLowRenderQuality() ? 36 : 56;
      groundGrid = new THREE.GridHelper(gridSize, divisions, 0xffffff, 0xffffff);
      groundGrid.position.set(0, gridY, -0.5);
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

    function frameFixedGridCamera() {
      gridCamera.position.set(0, 0.4, 6.2);
      gridCamera.near = 0.01;
      gridCamera.far = 100;
      gridCamera.lookAt(0, -0.8, 0);
      gridCamera.updateProjectionMatrix();
      gridCamera.updateMatrixWorld(true);
    }

    function syncRendererSize() {
      const width = root.clientWidth || 1;
      const height = root.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      gridCamera.aspect = width / height;
      frameFixedGridCamera();
      renderer.setSize(width, height, false);
    }

    function resize() {
      syncRendererSize();
      frameStage();
    }

    function frameStage() {
      const activeItem = getActiveModelItem();
      if (!activeItem) {
        camera.position.set(0, 0.4, 6.2);
        camera.near = 0.01;
        camera.far = 100;
        camera.updateProjectionMatrix();
        controls.target.set(0, -0.8, 0);
        controls.update();
        return;
      }
      const size = activeItem.model.userData.baseSize || { x: 1, y: 1, z: 1 };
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
      controls.target.set(0, 0, 0);
      controls.minDistance = Math.max(distance * 0.36, 0.01);
      controls.maxDistance = distance * 4;
      controls.update();
      controls.saveState();
    }

    function rotateCamera(delta) {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), delta);
      camera.position.copy(controls.target).add(offset);
      camera.updateProjectionMatrix();
      controls.update();
    }

    function animateCameraRotation(delta, duration, runId, done) {
      const startTime = performance.now();
      let previousAngle = 0;

      function step(now) {
        if (runId !== readyAnimationRunId || !getActiveModelItem()) {
          readyAnimationTimer = null;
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

    function runReadyAnimation() {
      if (!getActiveModelItem() || isLowRenderQuality() || isLoadingRenderQuality()) {
        return;
      }

      clearReadyAnimation();
      const runId = readyAnimationRunId;

      readyAnimationTimer = setTimeout(() => {
        animateCameraRotation(-Math.PI / 16, 720, runId, () => {
          if (runId !== readyAnimationRunId) {
            return;
          }

          readyAnimationTimer = setTimeout(() => {
            animateCameraRotation(Math.PI / 8, 820, runId, () => {
              if (runId !== readyAnimationRunId) {
                return;
              }

              readyAnimationTimer = setTimeout(() => {
                animateCameraRotation(-Math.PI / 16, 460, runId, () => {
                  if (runId !== readyAnimationRunId) {
                    return;
                  }

                  readyAnimationTimer = null;
                });
              }, 60);
            });
          }, 40);
        });
      }, 120);
    }

    function updateLayout(immediate) {
      const length = config.models.length;
      if (!length) {
        return;
      }
      syncRendererSize();
      const previousIndex = wrapIndex(activeIndex - 1, length);
      const nextIndex = wrapIndex(activeIndex + 1, length);
      const maxRadius = loadedModels.reduce((current, item) => {
        if (!item) {
          return current;
        }

        return Math.max(current, getSafeDimension(item.model.userData.baseRadius, 0));
      }, 0) || 1;
      const sideOffset = maxRadius * 0.68;
      const sideScale = length === 1 ? 0 : 0.68;

      for (let i = 0; i < length; i += 1) {
        const item = loadedModels[i];
        if (!item) {
          continue;
        }
        let targetX = 0;
        let targetScale = 0;
        let targetOpacity = 0;
        let targetZ = 0;

        if (i === activeIndex) {
          targetScale = 1;
          targetOpacity = 1;
          targetZ = 0;
        } else if (config.showNeighborModels && length > 1 && i === previousIndex) {
          targetX = -sideOffset;
          targetScale = sideScale;
          targetOpacity = 0.92;
          targetZ = -maxRadius * 0.26;
        } else if (config.showNeighborModels && length > 1 && i === nextIndex) {
          targetX = sideOffset;
          targetScale = sideScale;
          targetOpacity = 0.92;
          targetZ = -maxRadius * 0.26;
        }

        item.target = { x: targetX, z: targetZ, scale: targetScale, opacity: targetOpacity };
        if (immediate || !config.showNeighborModels) {
          const targetPosition = getModelTargetPosition(item);
          item.model.position.set(targetPosition.x, targetPosition.y, targetPosition.z);
          item.model.scale.setScalar(targetScale);
          item.opacity = targetOpacity;
          item.model.visible = targetOpacity > 0.01;
        }
      }

      frameStage();
    }

    function collectModelMaterials(model) {
      const materials = new Set();
      model.traverse((node) => {
        if (!node.isMesh || !node.material) {
          return;
        }

        const nodeMaterials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of nodeMaterials) {
          materials.add(material);
        }
      });

      return Array.from(materials);
    }

    function applyModelOpacity(item, opacity) {
      item.model.visible = opacity > 0.01;
      for (const material of item.materials) {
        const baseOpacity = typeof material.userData.baseOpacity === 'number' ? material.userData.baseOpacity : 1;
        const nextOpacity = baseOpacity * opacity;
        material.transparent = opacity < 0.999 || material.userData.wasTransparent;
        material.opacity = nextOpacity;
        material.needsUpdate = true;
      }
    }

    async function loadModel(item, index) {
      return new Promise((resolve, reject) => {
        const extension = normalizeModelUrlExtension(item.modelUrl);
        loadModelAsset(
          item.modelUrl,
          item.modelFallbackUrl,
          extension,
          (loaded) => {
            const model = normalizeLoadedModel(extension, loaded);
            if (!model) {
              reject(new Error('model normalize failed'));
              return;
            }
            prepareModel(model);
            model.visible = false;
            scene.add(model);
            const materials = collectModelMaterials(model);
            for (const material of materials) {
              material.userData.wasTransparent = Boolean(material.transparent);
              material.userData.baseOpacity = typeof material.opacity === 'number' ? material.opacity : 1;
            }
            resolve({ key: item.key, index, model, materials, target: { x: 0, z: 0, scale: 0, opacity: 0 }, opacity: 0 });
          },
          (error) => reject(error)
        );
      });
    }

    function pickNextModelLoadIndex() {
      if (queuedModelLoads.has(activeIndex)) {
        return activeIndex;
      }

      const nextQueuedIndex = queuedModelLoads.values().next();
      return nextQueuedIndex.done ? null : nextQueuedIndex.value;
    }

    function processModelLoadQueue() {
      if (disposed || isModelLoadInProgress) {
        return;
      }

      const index = pickNextModelLoadIndex();
      if (index === null || index === undefined) {
        return;
      }

      const resolver = queuedModelResolvers.get(index);
      if (!resolver) {
        queuedModelLoads.delete(index);
        processModelLoadQueue();
        return;
      }

      queuedModelLoads.delete(index);
      isModelLoadInProgress = true;
      loadModel(config.models[index], index)
        .then((modelItem) => {
          loadedModels[index] = modelItem;
          resolver.resolve(modelItem);
        })
        .catch((error) => {
          resolver.reject(error);
        })
        .finally(() => {
          loadingModelPromises.delete(index);
          queuedModelResolvers.delete(index);
          isModelLoadInProgress = false;
          processModelLoadQueue();
        });
    }

    function loadModelAtIndex(index) {
      if (index < 0 || index >= config.models.length) {
        return Promise.resolve(null);
      }

      if (loadedModels[index]) {
        return Promise.resolve(loadedModels[index]);
      }

      if (loadingModelPromises.has(index)) {
        return loadingModelPromises.get(index);
      }

      const modelPromise = new Promise((resolve, reject) => {
        queuedModelResolvers.set(index, { resolve, reject });
      });

      loadingModelPromises.set(index, modelPromise);
      queuedModelLoads.add(index);
      processModelLoadQueue();

      return modelPromise;
    }

    function getPreloadIndexes() {
      const length = config.models.length;
      const indexes = [];

      if (length <= 1 || config.preloadRadius <= 0) {
        return indexes;
      }

      for (let offset = 1; offset <= config.preloadRadius; offset += 1) {
        indexes.push(wrapIndex(activeIndex - offset, length));
        indexes.push(wrapIndex(activeIndex + offset, length));
      }

      return Array.from(new Set(indexes)).filter((index) => index !== activeIndex);
    }

    function preloadNeighborModels() {
      for (const index of getPreloadIndexes()) {
        void loadModelAtIndex(index)
          .then(() => {
            if (index === activeIndex) {
              updateLayout(true);
              runReadyAnimation();
              notifyStageModelLoaded(index, { active: true });
              return;
            }
            postViewerMessage('stage:model-loaded', {
              index,
              active: false,
              count: loadedModels.filter(Boolean).length,
            });
          })
          .catch((error) => {
            postViewerMessage('stage:model-error', {
              index,
              active: index === activeIndex,
              message: String(error && error.message ? error.message : error || 'load failed'),
            });
          });
      }
    }

    function scheduleNeighborPreload() {
      if (preloadTimer) {
        clearTimeout(preloadTimer);
      }

      // Wait until the user stops switching. First-launch WebView must not parse several GLBs at once.
      preloadTimer = setTimeout(() => {
        preloadTimer = null;
        preloadNeighborModels();
      }, 700);
    }

    async function init() {
      const requestedIndex = activeIndex;

      try {
        postViewerMessage('stage:model-loading', { index: requestedIndex, active: true });
        await loadModelAtIndex(requestedIndex);
        postViewerMessage('stage:loaded', { count: loadedModels.filter(Boolean).length });
        notifyStageModelLoaded(requestedIndex, { active: requestedIndex === activeIndex });
        if (requestedIndex === activeIndex) {
          updateLayout(true);
          runReadyAnimation();
        }
        scheduleNeighborPreload();
      } catch (error) {
        postViewerMessage('stage:error', { message: String(error && error.message ? error.message : error || 'load failed') });
        postViewerMessage('stage:model-error', {
          index: requestedIndex,
          active: requestedIndex === activeIndex,
          message: String(error && error.message ? error.message : error || 'load failed'),
        });
      }
    }

    function handleNativeMessage(event) {
      try {
        const message = JSON.parse(event.data || '{}');
        if (message.type === 'stage:set-active') {
          if (preloadTimer) {
            clearTimeout(preloadTimer);
            preloadTimer = null;
          }
          activeIndex = Math.max(0, Math.min(Number(message.activeIndex || 0), Math.max(loadedModels.length - 1, 0)));
          if (loadedModels[activeIndex]) {
            const requestedIndex = activeIndex;
            updateLayout(false);
            notifyStageModelLoaded(requestedIndex, { active: true, cached: true });
            runReadyAnimation();
            scheduleNeighborPreload();
            return;
          }

          const requestedIndex = activeIndex;
          postViewerMessage('stage:model-loading', { index: requestedIndex, active: true });
          void loadModelAtIndex(requestedIndex)
            .then(() => {
              const isStillActive = requestedIndex === activeIndex;
              if (!isStillActive) {
                return;
              }
              updateLayout(false);
              postViewerMessage('stage:loaded', { count: loadedModels.filter(Boolean).length });
              notifyStageModelLoaded(requestedIndex, { active: true });
              runReadyAnimation();
              scheduleNeighborPreload();
            })
            .catch((error) => {
              postViewerMessage('stage:model-error', {
                index: requestedIndex,
                active: requestedIndex === activeIndex,
                message: String(error && error.message ? error.message : error || 'load failed'),
              });
            });
        }
      } catch (error) {}
    }

    document.addEventListener('message', handleNativeMessage);
    window.addEventListener('message', handleNativeMessage);
    window.addEventListener('resize', resize);
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(root);
    }
    resize();
    createGroundGrid();
    frameStage();
    renderFrame();
    postViewerMessage('stage:ready', {});

    function renderFrame() {
      renderer.autoClear = true;
      renderer.render(gridScene, gridCamera);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
    }

    function notifyStageModelLoaded(index, options) {
      const isActive = Boolean(options && options.active);
      const cached = Boolean(options && options.cached);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          syncRendererSize();
          frameStage();
          renderFrame();
          if (isActive) {
            if (progressiveStartupActive) {
              scheduleProgressiveQualityUpgrade(() => {
                postViewerMessage('stage:model-loaded', {
                  index,
                  active: isActive,
                  cached,
                  count: loadedModels.filter(Boolean).length,
                });
              return;
            }
          }
          postViewerMessage('stage:model-loaded', {
            index,
            active: isActive,
            cached,
            count: loadedModels.filter(Boolean).length,
          });
        });
      });
    }

    function animate(now) {
      if (disposed) {
        return;
      }
      animationFrameId = requestAnimationFrame(animate);

      const frameTime = typeof now === 'number' ? now : performance.now();
      if (frameTime - lastRenderFrameAt < getFrameInterval()) {
        return;
      }
      lastRenderFrameAt = frameTime;

      controls.update();
      for (const item of loadedModels) {
        if (!item) {
          continue;
        }

        const target = item.target;
        const targetPosition = getModelTargetPosition(item);
        item.model.position.x += (targetPosition.x - item.model.position.x) * 0.16;
        item.model.position.y += (targetPosition.y - item.model.position.y) * 0.16;
        item.model.position.z += (targetPosition.z - item.model.position.z) * 0.16;
        const nextScale = item.model.scale.x + (target.scale - item.model.scale.x) * 0.16;
        item.model.scale.setScalar(nextScale);
        item.opacity += (target.opacity - item.opacity) * 0.18;
        applyModelOpacity(item, item.opacity);
      }
      renderFrame();
    }

    init();
    animate();
    window.addEventListener('beforeunload', () => {
      disposed = true;
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
      if (preloadTimer) {
        clearTimeout(preloadTimer);
      }
      if (qualityUpgradeTimer) {
        clearTimeout(qualityUpgradeTimer);
      }
      disposeGroundGrid();
      if (environmentRenderTarget) {
        environmentRenderTarget.dispose();
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      clearReadyAnimation();
      for (const item of loadedModels) {
        if (!item) {
          continue;
        }
        scene.remove(item.model);
        item.model.traverse((node) => {
          if (!node.isMesh) {
            return;
          }
          node.geometry && node.geometry.dispose();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          for (const material of materials) {
            material && material.dispose && material.dispose();
          }
        });
      }
      renderer.dispose();
      document.removeEventListener('message', handleNativeMessage);
      window.removeEventListener('message', handleNativeMessage);
    });
  </script>
</body>
</html>`;
}

function PhoneCaseEffectStageViewerBase({
  models,
  activeIndex,
  cameraFitScale,
  renderQuality = 'balanced',
  presentationMode = 'blackGrid',
  preloadRadius = 1,
  showNeighborModels = false,
  onModelStateChange,
  onDoublePressCenter,
  style,
}: PhoneCaseEffectStageViewerProps) {
  const webViewRef = useRef<WebView>(null);
  const [viewerBundleSource, setViewerBundleSource] = useState<string>();
  const [modelUrlsReady, setModelUrlsReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [activeModelState, setActiveModelState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [retrying, setRetrying] = useState(false);
  const [webViewRevision, setWebViewRevision] = useState(0);
  const latestActiveIndexRef = useRef(activeIndex);
  const activeIndexMessageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedModelIndexesRef = useRef<Set<number>>(new Set());
  latestActiveIndexRef.current = activeIndex;
  const [resolvedModels, setResolvedModels] = useState(models);

  useEffect(() => {
    let mounted = true;

    loadPhoneCaseViewerBundleSource()
      .then((sourceText) => {
        if (!mounted) {
          return;
        }
        setViewerBundleSource(sourceText);
      })
      .catch((error) => {
        if (mounted) {
          setViewerBundleSource('');
          debugLog(
            'phone-case-effect-stage-viewer',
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

  useEffect(() => {
    loadedModelIndexesRef.current.clear();
    if (activeIndexMessageTimerRef.current) {
      clearTimeout(activeIndexMessageTimerRef.current);
      activeIndexMessageTimerRef.current = null;
    }
    setLoaded(false);
    setFailed(false);
    setActiveModelState('loading');
  }, [models]);

  useEffect(() => {
    let cancelled = false;
    const initialActiveIndex = Math.max(0, Math.min(latestActiveIndexRef.current, Math.max(models.length - 1, 0)));
    setModelUrlsReady(false);

    async function resolveInitialModelUrl() {
      const nextModels = models.map((item) => ({
        ...item,
        modelFallbackUrl: item.modelUrl,
      }));
      const priorityIndexes = new Set([initialActiveIndex]);

      await Promise.all(
        nextModels.map(async (model, index) => {
          if (!model.modelUrl || !priorityIndexes.has(index)) {
            return;
          }

          const isActiveModel = index === initialActiveIndex;
          model.modelUrl =
            (await withTimeout(
              resolveCachedModelUri(model.modelUrl, {
                // The launch prefetch has already queued the initial GLB. Give that local
                // request a short chance to complete instead of immediately re-downloading
                // the same file inside WebView.
                strategy: 'cache-first',
                priority: isActiveModel ? 'high' : 'normal',
              }),
              STAGE_MODEL_CACHE_RESOLVE_TIMEOUT_MS,
              model.modelUrl
            )) || model.modelUrl;
          debugLog('phone-case-effect-stage-viewer', 'resolved stage model url', {
            sourceUrl: model.modelFallbackUrl,
            resolvedUrl: model.modelUrl,
            cached: model.modelUrl.startsWith('file://'),
            active: isActiveModel,
          });
        })
      );

      if (!cancelled) {
        setResolvedModels(nextModels);
        setModelUrlsReady(true);
      }
    }

    void resolveInitialModelUrl();

    return () => {
      cancelled = true;
    };
  }, [models]);

  useEffect(() => {
    if (!viewerBundleSource || !loaded) {
      return;
    }

    if (activeIndexMessageTimerRef.current) {
      clearTimeout(activeIndexMessageTimerRef.current);
    }

    // Native press events can arrive faster than Android WebView can parse a GLB.
    // Coalescing keeps the final selection while avoiding a burst of stage messages.
    activeIndexMessageTimerRef.current = setTimeout(() => {
      activeIndexMessageTimerRef.current = null;
      webViewRef.current?.postMessage(
        JSON.stringify({
          type: 'stage:set-active',
          activeIndex: latestActiveIndexRef.current,
        })
      );
    }, 80);

    if (loadedModelIndexesRef.current.has(activeIndex)) {
      setActiveModelState('loaded');
      onModelStateChange?.(activeIndex, 'loaded');
      return;
    }

    setActiveModelState('loading');
    onModelStateChange?.(activeIndex, 'loading');

    return () => {
      if (activeIndexMessageTimerRef.current) {
        clearTimeout(activeIndexMessageTimerRef.current);
        activeIndexMessageTimerRef.current = null;
      }
    };
  }, [activeIndex, loaded, onModelStateChange, viewerBundleSource]);

  useEffect(
    () => () => {
      if (activeIndexMessageTimerRef.current) {
        clearTimeout(activeIndexMessageTimerRef.current);
      }
    },
    []
  );

  const source = useMemo(
    () => {
      const initialActiveIndex = Math.max(
        0,
        Math.min(latestActiveIndexRef.current, Math.max(resolvedModels.length - 1, 0))
      );

      return {
        html: buildEffectStageHtml({
          models: resolvedModels,
          activeIndex: initialActiveIndex,
          cameraFitScale,
          renderQuality,
          progressiveStartup: Platform.OS === 'android' && renderQuality !== 'low',
          presentationMode,
          preloadRadius,
          showNeighborModels,
          viewerBundleSource: viewerBundleSource ?? '',
        }),
        baseUrl: getModelCacheReadAccessUri(),
      };
    },
    [
      cameraFitScale,
      preloadRadius,
      presentationMode,
      renderQuality,
      resolvedModels,
      showNeighborModels,
      viewerBundleSource,
    ]
  );

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        payload?: {
          index?: number;
          active?: boolean;
          message?: string;
        };
      };

      if (payload.type === 'stage:loaded') {
        setLoaded(true);
        setFailed(false);
      }

      if (payload.type === 'stage:error') {
        debugLog('phone-case-effect-stage-viewer', 'webview stage failed', {
          message: payload.payload?.message,
        }, 'error');
        setLoaded(false);
        setFailed(true);
      }

      if (payload.type === 'stage:model-loading' && payload.payload?.active) {
        const nextIndex = payload.payload.index ?? latestActiveIndexRef.current;
        setActiveModelState('loading');
        onModelStateChange?.(nextIndex, 'loading');
      }

      if (payload.type === 'stage:model-loaded') {
        const nextIndex = payload.payload?.index ?? latestActiveIndexRef.current;
        loadedModelIndexesRef.current.add(nextIndex);

        if (payload.payload?.active) {
          setLoaded(true);
          setFailed(false);
          setActiveModelState('loaded');
        }

        onModelStateChange?.(nextIndex, 'loaded');
      }

      if (payload.type === 'stage:model-error') {
        debugLog('phone-case-effect-stage-viewer', 'webview model load failed', {
          index: payload.payload?.index,
          message: payload.payload?.message,
        }, 'error');
        const nextIndex = payload.payload?.index ?? latestActiveIndexRef.current;
        loadedModelIndexesRef.current.delete(nextIndex);

        if (payload.payload?.active) {
          setActiveModelState('failed');
        }

        onModelStateChange?.(nextIndex, 'failed');
      }

      if (payload.type === 'viewer:double-press') {
        onDoublePressCenter?.();
      }
    } catch {}
  };

  const handleRetryStageModel = () => {
    if (retrying) {
      return;
    }

    const nextActiveIndex = Math.max(0, Math.min(latestActiveIndexRef.current, Math.max(models.length - 1, 0)));
    const sourceModel = models[nextActiveIndex] ?? resolvedModels[nextActiveIndex];
    const sourceUrl = sourceModel?.modelFallbackUrl || sourceModel?.modelUrl;

    setRetrying(true);
    setLoaded(false);
    setFailed(false);
    setActiveModelState('loading');
    onModelStateChange?.(nextActiveIndex, 'loading');

    const retryPromise =
      viewerBundleSource === ''
        ? loadPhoneCaseViewerBundleSource().then((sourceText) => {
            setViewerBundleSource(sourceText);
            return sourceUrl ?? '';
          })
        : refreshCachedModelUri(sourceUrl, 'high');

    void retryPromise
      .then((nextModelUrl) => {
        if (sourceUrl && nextModelUrl) {
          setResolvedModels((current) =>
            current.map((item, index) =>
              index === nextActiveIndex
                ? {
                    ...item,
                    modelUrl: nextModelUrl,
                    modelFallbackUrl: sourceUrl,
                  }
                : item
            )
          );
        }
        setModelUrlsReady(true);
        setWebViewRevision((current) => current + 1);
      })
      .catch((error) => {
        debugLog(
          'phone-case-effect-stage-viewer',
          'retry stage model failed',
          { message: error instanceof Error ? error.message : String(error) },
          'error'
        );
        setFailed(true);
      })
      .finally(() => {
        setRetrying(false);
      });
  };

  const renderRetryButton = () => (
    <Pressable
      accessibilityRole="button"
      disabled={retrying}
      onPress={handleRetryStageModel}
      style={{
        minWidth: 112,
        height: 38,
        borderRadius: 19,
        backgroundColor: 'rgba(255,255,255,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.28)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 14,
      }}>
      <Text style={{ color: 'rgba(255,255,255,0.86)', fontSize: 13, textAlign: 'center' }}>
        {retrying ? '重试中...' : '↻ 重试模型'}
      </Text>
    </Pressable>
  );

  const activeFallbackImageUri =
    models[Math.max(0, Math.min(latestActiveIndexRef.current, Math.max(models.length - 1, 0)))]?.fallbackImageUri ??
    resolvedModels[Math.max(0, Math.min(latestActiveIndexRef.current, Math.max(resolvedModels.length - 1, 0)))]
      ?.fallbackImageUri;

  const renderFallbackImage = () =>
    activeFallbackImageUri ? (
      <View
        style={{
          position: 'absolute',
          inset: 0,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#000000',
        }}>
        <Image
          source={{ uri: activeFallbackImageUri }}
          resizeMode="contain"
          style={{ width: '100%', height: '100%' }}
        />
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 14,
            alignItems: 'center',
          }}>
          <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 11, textAlign: 'center' }}>
            模型加载失败，已切换平面预览
          </Text>
        </View>
        <View style={{ position: 'absolute', top: 14, right: 14 }}>{renderRetryButton()}</View>
      </View>
    ) : (
      renderRetryButton()
    );

  if (!models.length || !viewerBundleSource || !modelUrlsReady) {
    return (
      <View style={[{ alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000' }, style]}>
        {viewerBundleSource === '' ? (
          renderRetryButton()
        ) : (
          <ActivityIndicator size="small" color="#FFFFFF" />
        )}
      </View>
    );
  }

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#000000' }, style]}>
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
          setFailed(true);
          setLoaded(false);
          debugLog('phone-case-effect-stage-viewer', 'webview error', event.nativeEvent, 'error');
        }}
        scrollEnabled={false}
        bounces={false}
        androidLayerType="hardware"
        containerStyle={{ backgroundColor: '#000000' }}
        style={{ flex: 1, backgroundColor: '#000000' }}
      />
      {activeModelState !== 'loaded' ? (
        <View
          pointerEvents={activeModelState === 'failed' || failed ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: activeModelState === 'failed' || failed ? 'rgba(0,0,0,0.36)' : '#000000',
          }}>
          {activeModelState === 'failed' || failed ? (
            renderFallbackImage()
          ) : (
            <ActivityIndicator size="small" color="#FFFFFF" />
          )}
        </View>
      ) : null}
    </View>
  );
}

export const PhoneCaseEffectStageViewer = memo(PhoneCaseEffectStageViewerBase);
