/**
 * React Native Host 与 WebView Runtime 共享的最小协议工具。
 * 保持零浏览器依赖，便于直接使用 Node.js 执行单元测试。
 */
export const CASE_3D_RUNTIME_PROTOCOL_VERSION = 1;

/** 识别模型来源，以便本地文件走 Android WebView 兼容读取路径。 */
export function getCase3dModelSourceKind(uri) {
  const value = String(uri || '');
  if (/^file:\/\//i.test(value)) return 'file';
  if (/^https?:\/\//i.test(value)) return 'remote';
  if (/^data:/i.test(value)) return 'data';
  return 'other';
}

/** 只接收属于当前 requestId 的 Bridge 消息，忽略旧 WebView 的迟到事件。 */
export function isCase3dCommandForRequest(message, requestId) {
  return Boolean(
    message &&
      typeof message === 'object' &&
      message.requestId === requestId &&
      typeof message.type === 'string' &&
      message.type.startsWith('case3d:')
  );
}

/** 将底层异常归一为业务层可处理的有限错误类别。 */
export function classifyCase3dRuntimeError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (/texture|image|decode/i.test(message)) return 'texture';
  if (/webgl|context|renderer/i.test(message)) return 'webgl';
  if (/timeout/i.test(message)) return 'timeout';
  return 'model';
}
