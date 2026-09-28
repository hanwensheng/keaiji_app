/**
 * React Native 侧 3D 基础配置。
 * Runtime 内部显示参数位于 assets/case-3d-viewer/runtime-config.mjs；纹理尺寸档位必须两端同步。
 */
import { DEFAULT_RENDER_QUALITY } from '@/assets/case-3d-viewer/runtime-config.mjs';

import type { Case3dRenderQuality } from './types';

/** RN Host 与 WebView Runtime 共用的默认画质；只在 runtime-config.mjs 修改。 */
export const CASE_3D_DEFAULT_RENDER_QUALITY: Case3dRenderQuality = DEFAULT_RENDER_QUALITY;

/** Host 与 Runtime 的协议版本不一致时必须拒绝启动，避免错误解释消息。 */
export const CASE_3D_PROTOCOL_VERSION = 1 as const;
/** 从资源准备开始到模型成功显示的最长等待时间。 */
export const CASE_3D_LOAD_WATCHDOG_MS = 30_000;
/** 模型缓存解析超时后回退原 URL，避免缓存层永久阻塞页面。 */
export const CASE_3D_MODEL_RESOLVE_TIMEOUT_MS = 12_000;
/** WebView 渲染进程终止后的自动重建次数上限。 */
export const CASE_3D_MAX_RENDER_PROCESS_RECOVERIES = 1;

/**
 * 原生侧纹理预处理上限。必须与 Runtime 的同名画质档保持一致。
 * 尺寸越大越清晰，但 CPU 解码、内存和 GPU 显存占用也会同步增加。
 * 当前稳定范围为 1024~2048；默认值由 runtime-config.mjs 决定，未经双端压力验证不要超过 2048。
 */
export const CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY: Record<Case3dRenderQuality, number> = {
  custom: 2048,
  high: 2048,
  balanced: 1536,
  performance: 1024,
  low: 1024,
};
