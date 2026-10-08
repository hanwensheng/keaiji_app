/**
 * 3D Host、业务兼容门面与 WebView Bridge 使用的公共类型。
 * 这里只描述稳定接口，不放渲染实现或可调常量。
 */

/** 业务层只关心加载中、已显示、失败三种稳定状态。 */
export type Case3dLoadState = 'loading' | 'loaded' | 'failed';

/** 画质档位同时影响原生纹理预处理与 Runtime 渲染。 */
export type Case3dRenderQuality = 'custom' | 'high' | 'balanced' | 'performance' | 'low';

/** Viewer 背景模式；blackGrid 是设计预览使用的黑色网格舞台。 */
export type Case3dPresentationMode = 'default' | 'black' | 'blackGrid' | 'transparent';

export type Case3dErrorCode =
  | 'bundle'
  | 'model'
  | 'texture'
  | 'contract'
  | 'timeout'
  | 'webview'
  | 'webgl';

export type Case3dStageModel = {
  key: string;
  modelUrl: string;
  modelFallbackUrl?: string;
  fallbackImageUri?: string;
};

/** 单模型场景，包含 DIY 可打印层纹理和模型展示选项。 */
export type Case3dSingleScene = {
  mode: 'single';
  requestId: string;
  modelUrl: string;
  modelFallbackUrl?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity: number;
  foregroundTextureUri?: string;
  foregroundTextureUnderRing: boolean;
  ringTextureUri?: string;
  renderModelAsAuthored: boolean;
  usingDefaultModel: boolean;
};

/** 多模型舞台场景，只保留活动索引邻近范围内的模型。 */
export type Case3dStageScene = {
  mode: 'stage';
  requestId: string;
  models: Case3dStageModel[];
  activeIndex: number;
  preloadRadius: number;
  showNeighborModels: boolean;
};

export type Case3dScene = Case3dSingleScene | Case3dStageScene;

/** 注入 WebView Runtime 的完整、可序列化配置。 */
export type Case3dRuntimeConfig = Case3dScene & {
  protocolVersion: 1;
  /** Android 首次显示先用低成本帧完成 shader/材质预热，再升级到目标画质。 */
  progressiveStartup: boolean;
  allowZRotation: boolean;
  autoRotateOnReady: boolean;
  cameraFitScale?: number;
  modelViewportOffsetX: number;
  backgroundColor: string;
  presentationMode: Case3dPresentationMode;
  renderQuality: Case3dRenderQuality;
};

/** Host 主动发送给 Runtime 的有版本消息。 */
export type Case3dHostCommand =
  | { type: 'case3d:command'; requestId: string; command: 'pause' | 'resume' | 'reset' | 'dispose' }
  | { type: 'case3d:set-active'; requestId: string; activeIndex: number }
  /**
   * 运行期增量更新。
   *
   * 只包含无需重建会话即可生效的字段：取景（cameraFitScale / modelViewportOffsetX）会重新取景，
   * 显示模式会切换背景与网格。**不含 renderQuality**：画质变化会改变原生生成本与已生成的
   * CanvasTexture，必须由 Host 重建请求与会话，不支持运行期变更。
   */
  | {
      type: 'case3d:update-options';
      requestId: string;
      cameraFitScale?: number;
      modelViewportOffsetX: number;
      presentationMode: Case3dPresentationMode;
    };

/** Runtime 返回给 Host 的事件；requestId 用于丢弃旧请求的迟到消息。 */
export type Case3dRuntimeEvent = {
  type?: string;
  requestId?: string;
  payload?: {
    code?: Case3dErrorCode;
    message?: string;
    activeIndex?: number;
    appliedBackground?: boolean;
    appliedForeground?: boolean;
    hasBackgroundTexture?: boolean;
    hasForegroundTexture?: boolean;
    meshNames?: string[];
    qualityPhase?: string;
    requestedQuality?: string;
    effectiveQuality?: Case3dRenderQuality;
    defaultQuality?: Case3dRenderQuality;
    usedDefaultQuality?: boolean;
    matchesDefaultQuality?: boolean;
    belowDefaultQuality?: boolean;
    temporaryPixelRatioReduction?: boolean;
    configuredPixelRatio?: number;
    devicePixelRatio?: number;
    targetPixelRatio?: number;
    appliedPixelRatio?: number;
    cssViewportWidth?: number;
    cssViewportHeight?: number;
    drawingBufferWidth?: number;
    drawingBufferHeight?: number;
    interactionQualityReductionEnabled?: boolean;
    interactionPixelRatio?: number;
    textureMaxSidePx?: number;
    requestedAnisotropy?: number;
    maxAnisotropy?: number;
    effectiveAnisotropy?: number;
    antialias?: boolean;
  };
};
