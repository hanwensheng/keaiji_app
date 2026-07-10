import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { ViewStyle } from 'react-native';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api';
import {
  getModelCacheReadAccessUri,
  refreshCachedModelUri,
  resolveCachedModelUri,
} from '@/features/app-cache/model-cache';

import { loadPhoneCaseViewerBundleSource } from './phone-case-model-viewer';
import { PhoneCasePreviewParallaxFrame } from './phone-case-preview-parallax';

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
  parallaxEnabled?: boolean;
  onModelStateChange?: (index: number, state: 'loading' | 'loaded' | 'failed') => void;
  onDoublePressCenter?: () => void;
  style?: ViewStyle;
};

const STAGE_MODEL_CACHE_RESOLVE_TIMEOUT_MS = 800;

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
    function getMaxPixelRatio() {
      return isLowRenderQuality() ? 1 : isPerformanceRenderQuality() ? 1.15 : isHighRenderQuality() ? 2 : 1.5;
    }
    function getFrameInterval() {
      return 1000 / (isLowRenderQuality() ? 18 : isPerformanceRenderQuality() ? 30 : isHighRenderQuality() ? 54 : 45);
    }

    function postViewerMessage(type, payload) {
      try {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
      } catch (error) {}
    }

    const { THREE, FBXLoader, GLTFLoader, OBJLoader, OrbitControls, STLLoader } = window.PhoneCaseViewerRuntime;
    const root = document.getElementById('root');
    const scene = new THREE.Scene();
    const gridScene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({
      antialias: !isLowRenderQuality(),
      alpha: true,
      powerPreference: isLowRenderQuality() ? 'low-power' : 'high-performance',
    });
    const controls = new OrbitControls(camera, renderer.domElement);
    const loadedModels = new Array(config.models.length).fill(null);
    const loadingModelPromises = new Map();
    let activeIndex = Math.max(0, Math.min(Number(config.activeIndex || 0), Math.max(config.models.length - 1, 0)));
    let resizeObserver = null;
    let groundGrid = null;
    let lastTapAt = 0;
    let lastDoublePressNotifiedAt = 0;
    let lastRenderFrameAt = 0;
    let readyAnimationTimer = null;
    let readyAnimationRunId = 0;
    const environmentCanvas = document.createElement('canvas');
    const environmentContext = environmentCanvas.getContext('2d');

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, getMaxPixelRatio()));
    renderer.setSize(1, 1, false);
    renderer.setClearColor(isBlackMode ? 0x000000 : 0xffffff, isBlackMode ? 1 : 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.85;
    renderer.physicallyCorrectLights = true;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    root.appendChild(renderer.domElement);

    function createStudioEnvironmentMap() {
      if (!environmentContext) {
        return null;
      }

      environmentCanvas.width = 1024;
      environmentCanvas.height = 512;
      environmentContext.fillStyle = '#c8cdd4';
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      const skyGrad = environmentContext.createLinearGradient(0, 0, 0, environmentCanvas.height * 0.48);
      skyGrad.addColorStop(0, '#eef0f2');
      skyGrad.addColorStop(0.45, '#dde1e6');
      skyGrad.addColorStop(1, 'rgba(200,205,212,0)');
      environmentContext.fillStyle = skyGrad;
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      const floorGrad = environmentContext.createLinearGradient(
        0,
        environmentCanvas.height * 0.60,
        0,
        environmentCanvas.height
      );
      floorGrad.addColorStop(0, 'rgba(100,108,120,0)');
      floorGrad.addColorStop(1, '#626870');
      environmentContext.fillStyle = floorGrad;
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      const keyPatch = environmentContext.createRadialGradient(
        environmentCanvas.width * 0.22,
        environmentCanvas.height * 0.14,
        10,
        environmentCanvas.width * 0.22,
        environmentCanvas.height * 0.14,
        environmentCanvas.width * 0.30
      );
      keyPatch.addColorStop(0, 'rgba(255,253,250,0.88)');
      keyPatch.addColorStop(0.25, 'rgba(248,250,252,0.50)');
      keyPatch.addColorStop(1, 'rgba(200,206,214,0)');
      environmentContext.fillStyle = keyPatch;
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

      const fillPatch = environmentContext.createRadialGradient(
        environmentCanvas.width * 0.76,
        environmentCanvas.height * 0.20,
        6,
        environmentCanvas.width * 0.76,
        environmentCanvas.height * 0.20,
        environmentCanvas.width * 0.22
      );
      fillPatch.addColorStop(0, 'rgba(238,243,250,0.58)');
      fillPatch.addColorStop(1, 'rgba(200,206,214,0)');
      environmentContext.fillStyle = fillPatch;
      environmentContext.fillRect(0, 0, environmentCanvas.width, environmentCanvas.height);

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
    }
    scene.background = null;
    gridScene.background = isBlackMode ? new THREE.Color(0x000000) : null;
    scene.add(new THREE.AmbientLight(0xffffff, 0.08));
    scene.add(new THREE.HemisphereLight(0xdde3ea, 0x626870, 0.32));
    const keyLight = new THREE.DirectionalLight(0xfff8f0, 0.52);
    keyLight.position.set(3.2, 4.6, 5.8);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xedf2f8, 0.18);
    fillLight.position.set(-3.8, 2.4, 3.1);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.10);
    rimLight.position.set(0.4, 3.8, -5.4);
    scene.add(rimLight);

    controls.enabled = !isLowRenderQuality();
    controls.enableDamping = !isLowRenderQuality();
    controls.dampingFactor = isLowRenderQuality() ? 0 : 0.18;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.rotateSpeed = 1.45;
    controls.zoomSpeed = 1.65;
    controls.minDistance = 0.1;
    controls.maxDistance = 100;
    controls.minPolarAngle = Math.PI / 2 - Math.PI / 4;
    controls.maxPolarAngle = Math.PI / 2 + Math.PI / 4;
    controls.minAzimuthAngle = -Math.PI / 2;
    controls.maxAzimuthAngle = Math.PI / 2;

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

    function shouldNormalizeSideMaterial(material) {
      const materialName = normalizeObjectName(material && material.name);

      if (materialName.includes('logo')) {
        return false;
      }

      return materialName.includes('side dark lines') || materialName === 'matte metallic grey';
    }

    function tuneMaterial(node) {
      if (!node.isMesh || !node.material) {
        return;
      }
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!material || typeof material !== 'object') {
          continue;
        }

        if (shouldNormalizeSideMaterial(material)) {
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
        }

        const materialName = normalizeObjectName(material.name);
        const isCaseShellMaterial =
          materialName === 'base' ||
          materialName.includes('材质') ||
          typeof material.transmission === 'number' ||
          typeof material.clearcoat === 'number' ||
          typeof material.specularIntensity === 'number';

        if (!isCaseShellMaterial) {
          material.needsUpdate = true;
          continue;
        }

        if (material.specularColor && typeof material.specularColor.r === 'number') {
          material.specularColor.r = Math.min(material.specularColor.r, 1);
          material.specularColor.g = Math.min(material.specularColor.g, 1);
          material.specularColor.b = Math.min(material.specularColor.b, 1);
        }
        if (typeof material.envMapIntensity === 'number') {
          material.envMapIntensity = Math.min(Math.max(material.envMapIntensity, 0.6), 1.2);
        }
        material.needsUpdate = true;
      }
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
      model.traverse(tuneMaterial);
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
      const activeItem = getActiveModelItem();

      if (!isBlackGridMode || !activeItem) {
        return;
      }

      const minY = activeItem.model.userData.minY || 0;
      const size = activeItem.model.userData.baseSize || { x: 1, y: 1, z: 1 };
      const maxDimension = getSafeDimension(activeItem.model.userData.baseRadius, getSafeMaxDimension(size));
      const gridY = minY - Math.max(size.y * 0.14, maxDimension * 0.055);
      const gridSize = maxDimension * 5.2;
      const divisions = Math.max(28, Math.min(isLowRenderQuality() ? 36 : 64, Math.round(maxDimension * 24)));
      groundGrid = new THREE.GridHelper(gridSize, divisions, 0xffffff, 0xffffff);
      groundGrid.position.set(0, gridY, -Math.max(size.z * 0.42, maxDimension * 0.12));
      groundGrid.renderOrder = -20;
      groundGrid.userData.hideBelowY = gridY + Math.max(size.y * 0.04, maxDimension * 0.018);
      const materials = Array.isArray(groundGrid.material) ? groundGrid.material : [groundGrid.material];
      for (const material of materials) {
        material.transparent = true;
        material.opacity = isLowRenderQuality() ? 0.34 : 0.42;
        material.depthWrite = false;
        material.depthTest = true;
        material.toneMapped = false;
      }
      gridScene.add(groundGrid);
      updateGroundGridVisibility();
    }

    function updateGroundGridVisibility() {
      if (!groundGrid) {
        return;
      }

      const hideBelowY =
        typeof groundGrid.userData.hideBelowY === 'number' ? groundGrid.userData.hideBelowY : groundGrid.position.y;
      groundGrid.visible = camera.position.y > hideBelowY;
    }

    function syncRendererSize() {
      const width = root.clientWidth || 1;
      const height = root.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }

    function resize() {
      syncRendererSize();
      frameStage();
    }

    function frameStage() {
      const activeItem = getActiveModelItem();
      if (!activeItem) {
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
      updateGroundGridVisibility();
    }

    function rotateCamera(delta) {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), delta);
      camera.position.copy(controls.target).add(offset);
      camera.updateProjectionMatrix();
      controls.update();
      updateGroundGridVisibility();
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
      if (!getActiveModelItem() || isLowRenderQuality()) {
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

      createGroundGrid();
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

      const modelPromise = loadModel(config.models[index], index)
        .then((modelItem) => {
          loadedModels[index] = modelItem;
          return modelItem;
        })
        .finally(() => {
          loadingModelPromises.delete(index);
        });

      loadingModelPromises.set(index, modelPromise);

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

    async function init() {
      const requestedIndex = activeIndex;

      try {
        postViewerMessage('stage:model-loading', { index: requestedIndex, active: true });
        await loadModelAtIndex(requestedIndex);
        updateLayout(true);
        postViewerMessage('stage:loaded', { count: loadedModels.filter(Boolean).length });
        notifyStageModelLoaded(requestedIndex, { active: requestedIndex === activeIndex });
        if (requestedIndex === activeIndex) {
          runReadyAnimation();
        }
        preloadNeighborModels();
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
          activeIndex = Math.max(0, Math.min(Number(message.activeIndex || 0), Math.max(loadedModels.length - 1, 0)));
          if (loadedModels[activeIndex]) {
            const requestedIndex = activeIndex;
            updateLayout(false);
            notifyStageModelLoaded(requestedIndex, { active: true, cached: true });
            runReadyAnimation();
            preloadNeighborModels();
            return;
          }

          const requestedIndex = activeIndex;
          postViewerMessage('stage:model-loading', { index: requestedIndex, active: true });
          void loadModelAtIndex(requestedIndex)
            .then(() => {
              const isStillActive = requestedIndex === activeIndex;
              updateLayout(false);
              postViewerMessage('stage:loaded', { count: loadedModels.filter(Boolean).length });
              notifyStageModelLoaded(requestedIndex, { active: isStillActive });
              if (isStillActive) {
                runReadyAnimation();
              }
              preloadNeighborModels();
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

    function renderFrame() {
      updateGroundGridVisibility();
      renderer.autoClear = true;
      renderer.render(gridScene, camera);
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
      requestAnimationFrame(animate);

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
      disposeGroundGrid();
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      clearReadyAnimation();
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
  parallaxEnabled = true,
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
  const loadedModelIndexesRef = useRef<Set<number>>(new Set());
  latestActiveIndexRef.current = activeIndex;
  const [resolvedModels, setResolvedModels] = useState(models);

  useEffect(() => {
    let mounted = true;

    loadPhoneCaseViewerBundleSource()
      .then((sourceText) => {
        if (mounted) {
          setViewerBundleSource(sourceText);
        }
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
      const priorityIndexes = new Set([
        initialActiveIndex,
        (initialActiveIndex - 1 + nextModels.length) % nextModels.length,
        (initialActiveIndex + 1) % nextModels.length,
      ]);

      await Promise.all(
        nextModels.map(async (model, index) => {
          if (!model.modelUrl || !priorityIndexes.has(index)) {
            return;
          }

          const isActiveModel = index === initialActiveIndex;
          model.modelUrl =
            (await withTimeout(
              resolveCachedModelUri(model.modelUrl, {
                strategy: 'fast',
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

    webViewRef.current?.postMessage(
      JSON.stringify({
        type: 'stage:set-active',
        activeIndex,
      })
    );

    if (loadedModelIndexesRef.current.has(activeIndex)) {
      setActiveModelState('loaded');
      onModelStateChange?.(activeIndex, 'loaded');
      return;
    }

    setActiveModelState('loading');
    onModelStateChange?.(activeIndex, 'loading');
  }, [activeIndex, loaded, onModelStateChange, viewerBundleSource]);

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
          presentationMode,
          preloadRadius,
          showNeighborModels,
          viewerBundleSource: viewerBundleSource ?? '',
        }),
        baseUrl: getModelCacheReadAccessUri(),
      };
    },
    [cameraFitScale, preloadRadius, presentationMode, renderQuality, resolvedModels, showNeighborModels, viewerBundleSource]
  );

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        payload?: {
          index?: number;
          active?: boolean;
        };
      };

      if (payload.type === 'stage:loaded') {
        setLoaded(true);
        setFailed(false);
      }

      if (payload.type === 'stage:error') {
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
    <PhoneCasePreviewParallaxFrame
      enabled={parallaxEnabled}
      style={style}
      contentStyle={{ backgroundColor: '#000000' }}>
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
      {!loaded ? (
        <View
          pointerEvents={failed ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#000000',
          }}>
          {failed ? (
            renderFallbackImage()
          ) : (
            <ActivityIndicator size="small" color="#FFFFFF" />
          )}
        </View>
      ) : null}
      {loaded && activeModelState !== 'loaded' ? (
        <View
          pointerEvents={activeModelState === 'failed' ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: activeModelState === 'failed' ? 'rgba(0,0,0,0.36)' : 'rgba(0,0,0,0.16)',
          }}>
          {activeModelState === 'failed' ? (
            renderFallbackImage()
          ) : (
            <ActivityIndicator size="small" color="#FFFFFF" />
          )}
        </View>
      ) : null}
    </PhoneCasePreviewParallaxFrame>
  );
}

export const PhoneCaseEffectStageViewer = memo(PhoneCaseEffectStageViewerBase);
