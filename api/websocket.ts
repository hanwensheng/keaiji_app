import { getAccessToken } from './auth-storage';
import { ensureWsBaseUrl, apiEnv } from './env';
import type { WebSocketClientOptions } from './types';

/**
 * 判断是否为绝对 WebSocket 地址。
 */
function isAbsoluteUrl(value: string) {
  return /^(ws|wss):\/\//.test(value);
}

/**
 * 拼接基础地址与路径。
 */
function joinUrl(baseUrl: string, path: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.replace(/^\/+/, '');
  return normalizedPath ? `${normalizedBase}/${normalizedPath}` : normalizedBase;
}

/**
 * 将查询参数值转换为字符串。
 */
function serializeValue(value: any) {
  if (value === null || value === undefined) {
    return '';
  }

  return String(value);
}

/**
 * 向 URL 追加查询参数。
 */
function appendQuery(url: string, query: Record<string, any>) {
  const entries = Object.entries(query).filter(([, value]) => value !== undefined);

  if (entries.length === 0) {
    return url;
  }

  const queryString = entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(serializeValue(value))}`)
    .join('&');

  return url.includes('?') ? `${url}&${queryString}` : `${url}?${queryString}`;
}

/**
 * 尝试把收到的消息体解析为 JSON。
 */
function parseIncomingMessage(raw: unknown) {
  if (typeof raw !== 'string') {
    return raw;
  }

  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * 将 close 事件转换为统一上下文对象。
 */
function toCloseContext(event: unknown) {
  const source = typeof event === 'object' && event ? (event as Record<string, unknown>) : {};

  return {
    code: typeof source.code === 'number' ? source.code : undefined,
    reason: typeof source.reason === 'string' ? source.reason : undefined,
    wasClean: typeof source.wasClean === 'boolean' ? source.wasClean : undefined,
    event,
  };
}

/**
 * 应用层 WebSocket 客户端封装。
 * 支持自动连接、自动重连、心跳和事件订阅。
 */
export class AppWebSocket {
  private socket: WebSocket | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private manuallyClosed = false;
  private listeners: Record<string, Set<(payload: any) => void>> = {
    open: new Set(),
    message: new Set(),
    close: new Set(),
    error: new Set(),
    reconnect: new Set(),
  };

  constructor(private readonly options: WebSocketClientOptions = {}) {
    if (options.autoConnect) {
      void this.connect();
    }
  }

  /**
   * 建立连接并初始化事件监听。
   */
  async connect() {
    this.manuallyClosed = false;
    this.clearReconnectTimer();

    const url = await this.buildUrl();
    this.socket = new WebSocket(url, this.options.protocols);

    this.socket.onopen = (event) => {
      this.reconnectAttempts = 0;
      this.startHeartbeat();
      this.emit('open', { url, event });
    };

    this.socket.onmessage = (event: { data: unknown }) => {
      this.emit('message', {
        raw: event.data,
        data: parseIncomingMessage(event.data),
        event,
      });
    };

    this.socket.onerror = (event) => {
      this.emit('error', { event });
    };

    this.socket.onclose = (event) => {
      this.stopHeartbeat();
      this.emit('close', toCloseContext(event));

      if (!this.manuallyClosed && this.options.autoReconnect !== false) {
        this.scheduleReconnect();
      }
    };

    return this;
  }

  /**
   * 主动断开连接。
   */
  disconnect(code?: number, reason?: string) {
    this.manuallyClosed = true;
    this.clearReconnectTimer();
    this.stopHeartbeat();

    if (this.socket) {
      this.socket.close(code, reason);
      this.socket = null;
    }
  }

  /**
   * 获取当前连接状态。
   */
  get readyState() {
    return this.socket?.readyState ?? WebSocket.CLOSED;
  }

  /**
   * 发送消息，非字符串会自动序列化。
   */
  send(payload: any) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket is not connected.');
    }

    const message = typeof payload === 'string' ? payload : JSON.stringify(payload);
    this.socket.send(message);
  }

  /**
   * 语义化 JSON 发送方法。
   */
  sendJson(payload: any) {
    this.send(payload);
  }

  /**
   * 订阅指定事件。
   */
  on(eventName: string, listener: (payload: any) => void) {
    if (!this.listeners[eventName]) {
      this.listeners[eventName] = new Set();
    }

    this.listeners[eventName].add(listener);

    return () => {
      this.listeners[eventName]?.delete(listener);
    };
  }

  /**
   * 向订阅者广播事件。
   */
  private emit(eventName: string, payload: any) {
    this.listeners[eventName]?.forEach((listener) => {
      listener(payload);
    });
  }

  /**
   * 解析最终连接地址。
   */
  private async buildUrl() {
    const url = this.options.url ?? this.options.path ?? '';

    if (this.options.url && isAbsoluteUrl(this.options.url)) {
      return this.addQuery(this.options.url);
    }

    ensureWsBaseUrl();
    const baseUrl = apiEnv.wsBaseUrl;
    const resolvedUrl = joinUrl(baseUrl, url);

    return this.addQuery(resolvedUrl);
  }

  /**
   * 给连接地址附加通用查询参数。
   */
  private async addQuery(url: string) {
    const query: Record<string, any> = {
      ...(this.options.query ?? {}),
    };

    if (this.options.withAuth) {
      query[this.options.authQueryKey ?? 'token'] = getAccessToken();
    }

    return appendQuery(url, query);
  }

  /**
   * 开启心跳定时器。
   */
  private startHeartbeat() {
    this.stopHeartbeat();

    if (!this.options.heartbeatIntervalMs) {
      return;
    }

    this.heartbeatTimer = setInterval(() => {
      if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
        return;
      }

      const heartbeatPayload =
        typeof this.options.heartbeatMessage === 'function'
          ? this.options.heartbeatMessage()
          : this.options.heartbeatMessage ?? 'ping';

      this.send(
        typeof heartbeatPayload === 'string'
          ? heartbeatPayload
          : heartbeatPayload
      );
    }, this.options.heartbeatIntervalMs);
  }

  /**
   * 停止心跳定时器。
   */
  private stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  /**
   * 按配置调度下一次重连。
   */
  private scheduleReconnect() {
    const maxReconnectAttempts = this.options.maxReconnectAttempts ?? Infinity;

    if (this.reconnectAttempts >= maxReconnectAttempts) {
      return;
    }

    this.reconnectAttempts += 1;
    const delayMs = this.options.reconnectIntervalMs ?? 3000;
    this.emit('reconnect', {
      attempt: this.reconnectAttempts,
      delayMs,
    });

    this.reconnectTimer = setTimeout(() => {
      void this.connect();
    }, delayMs);
  }

  /**
   * 清理重连定时器。
   */
  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}

/**
 * 创建 WebSocket 客户端实例。
 */
export function createWebSocketClient(options: WebSocketClientOptions = {}) {
  return new AppWebSocket(options);
}
