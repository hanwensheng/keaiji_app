/**
 * 3D 预览追踪日志。
 *
 * 用途：为「加载慢 / 内存涨」类问题提供可溯源的分段耗时与资源体积证据，
 * 覆盖下载队列、纹理解码与运行时启动三段链路。
 *
 * 开关：由 `EXPO_PUBLIC_CASE3D_TRACE` 控制（未配置时跟随 __DEV__，见 api/env.ts）。
 * 排查非 3D 问题时把该变量设为 0，本文件导出的打印立即全部静默，且不影响
 * `[3D画质诊断]` 与 api/debug-log.ts 的既有日志。
 *
 * 约束：打印标题一律中文便于按关键词追溯；scope 保留英文（model-cache / case-3d），
 * 与既有日志的 scope 命名保持一致。
 */
import { apiEnv } from './env';
import { toDebugJson } from './debug-log';

/** 3D 追踪总开关；关闭时 case3dTrace 直接返回，不产生字符串拼接与序列化开销。 */
export const CASE_3D_TRACE_ENABLED = apiEnv.case3dTrace;

/**
 * 输出一条 3D 追踪日志。
 *
 * payload 会经过 debug-log 的脱敏处理，因此不要传入签名 URL 原文、token 与个人凭据。
 * level 与 console 一致：log（常规分段）/ warn（可恢复异常）/ error（需要介入的失败）。
 */
export function case3dTrace(
  scope: string,
  label: string,
  payload?: unknown,
  level: 'log' | 'warn' | 'error' = 'log'
) {
  if (!CASE_3D_TRACE_ENABLED) {
    return;
  }

  const prefix = `[${scope}] ${label}`;

  if (payload === undefined) {
    console[level](prefix);
    return;
  }

  console[level](prefix, toDebugJson(payload));
}

/** 统一毫秒取整，保证同一次运行内各分段耗时口径一致、可直接相减核对。 */
export function case3dElapsedMs(startedAt: number) {
  return Math.round(Date.now() - startedAt);
}
