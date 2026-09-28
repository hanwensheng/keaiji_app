/** 新 3D 组件层公共出口；旧 components/phone-case 通过这里保持业务接口兼容。 */
export { Case3dEffectStageViewer } from './case-3d-effect-stage-viewer';
export type {
  PhoneCaseEffectStageModel,
  PhoneCaseEffectStageViewerProps,
} from './case-3d-effect-stage-viewer';
export {
  Case3dModelViewer,
  hasLoadedCase3dPreview,
  loadCase3dViewerBundleSource,
  preloadCase3dViewerBundle,
} from './case-3d-model-viewer';
export type { PhoneCaseModelViewerProps } from './case-3d-model-viewer';
