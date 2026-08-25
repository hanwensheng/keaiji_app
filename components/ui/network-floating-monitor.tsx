import { useNetInfo } from '@react-native-community/netinfo';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type LatencyState = 'checking' | 'online' | 'offline' | 'timeout';
type LinkProbeState = 'checking' | 'ok' | 'timeout';
type LinkProbeTarget = {
  key: string;
  label: string;
  url: string;
  measureSpeed?: boolean;
};
type LinkProbeResult = {
  key: string;
  latencyMs?: number;
  speedKbps?: number;
  state: LinkProbeState;
};

const WIDGET_WIDTH = 78;
const WIDGET_HEIGHT = 46;
const EXPANDED_WIDGET_WIDTH = 184;
const EXPANDED_WIDGET_HEIGHT = 178;
const EDGE_PADDING = 10;
const PROBE_INTERVAL_MS = 3000;
const PROBE_TIMEOUT_MS = 3500;
const LINK_PROBE_INTERVAL_MS = 9000;
const LINK_PROBE_TIMEOUT_MS = 4500;
const OSS_PROBE_URL =
  process.env.EXPO_PUBLIC_NETWORK_MONITOR_OSS_URL?.trim() ||
  'https://keaiji.oss-cn-beijing.aliyuncs.com/images/1779188128580_base_texture_sample_ipmax_transparent.png';

function shouldShowMonitor() {
  const flag = process.env.EXPO_PUBLIC_NETWORK_MONITOR_ENABLED?.trim().toLowerCase();

  if (flag === '0' || flag === 'false' || flag === 'off') {
    return false;
  }

  if (flag === '1' || flag === 'true' || flag === 'on') {
    return true;
  }

  return process.env.EXPO_PUBLIC_APP_ENV !== 'production';
}

function getProbeBaseUrl() {
  const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();

  if (apiBaseUrl) {
    return apiBaseUrl;
  }

  return 'https://www.baidu.com/favicon.ico';
}

function getProbeTargets(): LinkProbeTarget[] {
  return [
    {
      key: 'api',
      label: '项目接口',
      url: getProbeBaseUrl(),
    },
    {
      key: 'oss',
      label: '阿里OSS',
      url: OSS_PROBE_URL,
      measureSpeed: true,
    },
    {
      key: 'baidu',
      label: '百度',
      url: 'https://www.baidu.com/favicon.ico',
    },
    {
      key: 'tencent',
      label: '腾讯',
      url: 'https://www.qq.com/favicon.ico',
    },
    {
      key: 'aliyun',
      label: '阿里云',
      url: 'https://www.aliyun.com/favicon.ico',
    },
  ];
}

function withCacheBuster(url: string) {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}networkProbe=${Date.now()}`;
}

async function fetchWithHardTimeout(url: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      fetch(url, { ...init, signal: controller.signal }),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          controller.abort();
          reject(new Error('network probe timed out'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function readNumber(source: unknown, key: string) {
  if (!source || typeof source !== 'object') {
    return undefined;
  }

  const value = (source as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function formatNetworkType(type: string, details: unknown) {
  if (type === 'wifi') {
    return 'WiFi';
  }

  if (type === 'cellular') {
    const generation = sourceText(details, 'cellularGeneration');
    return generation ? generation.toUpperCase() : '数据';
  }

  if (type === 'none') {
    return '离线';
  }

  if (type === 'unknown') {
    return '未知';
  }

  return '网络';
}

function sourceText(source: unknown, key: string) {
  if (!source || typeof source !== 'object') {
    return '';
  }

  const value = (source as Record<string, unknown>)[key];
  return typeof value === 'string' ? value.trim() : '';
}

function resolveSignalBars(params: {
  type: string;
  details: unknown;
  latencyMs: number | null;
  latencyState: LatencyState;
}) {
  const { type, details, latencyMs, latencyState } = params;

  if (latencyState === 'offline') {
    return 0;
  }

  if (type === 'wifi') {
    const strength = readNumber(details, 'strength');

    if (strength !== undefined) {
      return clamp(Math.ceil(strength / 25), 1, 4);
    }
  }

  if (latencyMs === null) {
    return latencyState === 'timeout' ? 1 : 2;
  }

  if (latencyMs <= 80) {
    return 4;
  }

  if (latencyMs <= 180) {
    return 3;
  }

  if (latencyMs <= 350) {
    return 2;
  }

  return 1;
}

function resolveLatencyText(latencyMs: number | null, latencyState: LatencyState) {
  if (latencyState === 'offline') {
    return '离线';
  }

  if (latencyState === 'checking') {
    return '--ms';
  }

  if (latencyState === 'timeout') {
    return '超时';
  }

  return latencyMs === null ? '--ms' : `${latencyMs}ms`;
}

function isDefinitelyOffline(type: string, isConnected: boolean | null) {
  return type === 'none' || isConnected === false;
}

function formatSpeed(speedKbps?: number) {
  if (!speedKbps || !Number.isFinite(speedKbps)) {
    return '';
  }

  if (speedKbps >= 1024) {
    return `${(speedKbps / 1024).toFixed(1)}MB/s`;
  }

  return `${Math.round(speedKbps)}KB/s`;
}

function formatProbeValue(result?: LinkProbeResult) {
  if (!result || result.state === 'checking') {
    return '测速中';
  }

  if (result.state === 'timeout') {
    return '超时';
  }

  const latencyText = result.latencyMs === undefined ? '--ms' : `${result.latencyMs}ms`;
  const speedText = formatSpeed(result.speedKbps);

  return speedText ? `${latencyText} ${speedText}` : latencyText;
}

async function probeLink(target: LinkProbeTarget): Promise<LinkProbeResult> {
  const startedAt = Date.now();

  try {
    const response = await fetchWithHardTimeout(
      withCacheBuster(target.url),
      {
        method: 'GET',
        headers: target.measureSpeed ? { Range: 'bytes=0-65535' } : { Range: 'bytes=0-2048' },
      },
      LINK_PROBE_TIMEOUT_MS
    );
    const latencyMs = Date.now() - startedAt;
    let speedKbps: number | undefined;

    if (target.measureSpeed) {
      const contentLength = response.headers.get('content-length');
      const bytes = contentLength ? Number(contentLength) : undefined;

      if (bytes && Number.isFinite(bytes) && latencyMs > 0) {
        speedKbps = (bytes / 1024) / (latencyMs / 1000);
      }
    }

    return {
      key: target.key,
      latencyMs,
      speedKbps,
      state: 'ok',
    };
  } catch {
    return {
      key: target.key,
      state: 'timeout',
    };
  }
}

// 网络探针总开关：全面禁用中（2026-08）。开发期每 3s 请求 {API}?networkProbe=xxx，
// 会刷屏终端/后端日志，且 web 端跨域探测会被 CORS 拦截报错。需要恢复时改为 true 即可。
const NETWORK_PROBE_ENABLED = false;

export const NetworkFloatingMonitor = memo(function NetworkFloatingMonitor() {
  // 必须在 enabled 阶段拦截，否则仅隐藏 UI 时 useEffects 仍会注册探测定时器。
  const enabled = NETWORK_PROBE_ENABLED && shouldShowMonitor() && Platform.OS !== 'web';
  const netInfo = useNetInfo();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [latencyState, setLatencyState] = useState<LatencyState>('checking');
  const [expanded, setExpanded] = useState(false);
  const [linkProbeResults, setLinkProbeResults] = useState<Record<string, LinkProbeResult>>({});
  const initialPosition = useMemo(
    () => ({
      x: EDGE_PADDING,
      y: insets.top + 82,
    }),
    [insets.top]
  );
  const [position, setPosition] = useState(initialPosition);
  const positionRef = useRef(position);
  const dragStartRef = useRef(position);
  const didPlaceInitialPositionRef = useRef(false);
  const probeBaseUrl = useMemo(() => getProbeBaseUrl(), []);
  const probeTargets = useMemo(() => getProbeTargets(), []);
  const widgetWidth = expanded ? EXPANDED_WIDGET_WIDTH : WIDGET_WIDTH;
  const widgetHeight = expanded ? EXPANDED_WIDGET_HEIGHT : WIDGET_HEIGHT;

  const clampPosition = useCallback(
    (x: number, y: number) => ({
      x: clamp(x, EDGE_PADDING, Math.max(EDGE_PADDING, windowWidth - widgetWidth - EDGE_PADDING)),
      y: clamp(
        y,
        insets.top + EDGE_PADDING,
        Math.max(insets.top + EDGE_PADDING, windowHeight - widgetHeight - insets.bottom - EDGE_PADDING)
      ),
    }),
    [insets.bottom, insets.top, widgetHeight, widgetWidth, windowHeight, windowWidth]
  );

  const updatePosition = useCallback(
    (nextX: number, nextY: number) => {
      const nextPosition = clampPosition(nextX, nextY);
      positionRef.current = nextPosition;
      setPosition(nextPosition);
    },
    [clampPosition]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gestureState) =>
          Math.abs(gestureState.dx) > 2 || Math.abs(gestureState.dy) > 2,
        onPanResponderGrant: () => {
          dragStartRef.current = positionRef.current;
        },
        onPanResponderMove: (_, gestureState) => {
          updatePosition(
            dragStartRef.current.x + gestureState.dx,
            dragStartRef.current.y + gestureState.dy
          );
        },
        onPanResponderRelease: (_, gestureState) => {
          if (Math.abs(gestureState.dx) <= 2 && Math.abs(gestureState.dy) <= 2) {
            setExpanded((current) => !current);
          }
        },
      }),
    [updatePosition]
  );

  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  useEffect(() => {
    if (didPlaceInitialPositionRef.current) {
      return;
    }

    didPlaceInitialPositionRef.current = true;
    updatePosition(initialPosition.x, initialPosition.y);
  }, [initialPosition.x, initialPosition.y, updatePosition]);

  useEffect(() => {
    updatePosition(positionRef.current.x, positionRef.current.y);
  }, [expanded, updatePosition]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let active = true;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let inFlight = false;

    const probeLatency = async () => {
      if (inFlight) {
        return;
      }

      if (isDefinitelyOffline(netInfo.type, netInfo.isConnected)) {
        setLatencyMs(null);
        setLatencyState('offline');
        return;
      }

      inFlight = true;
      const startedAt = Date.now();

      try {
        setLatencyState((state) => (state === 'online' ? state : 'checking'));
        await fetchWithHardTimeout(withCacheBuster(probeBaseUrl), { method: 'GET' }, PROBE_TIMEOUT_MS);

        if (active) {
          setLatencyMs(Date.now() - startedAt);
          setLatencyState('online');
        }
      } catch {
        if (active) {
          setLatencyMs(null);
          setLatencyState('timeout');
        }
      } finally {
        inFlight = false;
      }
    };

    void probeLatency();
    intervalId = setInterval(() => {
      void probeLatency();
    }, PROBE_INTERVAL_MS);

    return () => {
      active = false;
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, [enabled, netInfo.isConnected, netInfo.type, probeBaseUrl]);

  useEffect(() => {
    if (!enabled || !expanded) {
      return;
    }

    let active = true;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let inFlight = false;

    const probeLinks = async () => {
      if (inFlight) {
        return;
      }

      if (isDefinitelyOffline(netInfo.type, netInfo.isConnected)) {
        setLinkProbeResults(
          Object.fromEntries(
            probeTargets.map((target) => [target.key, { key: target.key, state: 'timeout' as const }])
          )
        );
        return;
      }

      inFlight = true;
      setLinkProbeResults((current) => {
        const nextResults = { ...current };
        probeTargets.forEach((target) => {
          nextResults[target.key] = { key: target.key, state: 'checking' };
        });
        return nextResults;
      });

      const results = await Promise.all(probeTargets.map((target) => probeLink(target)));

      if (active) {
        setLinkProbeResults(
          Object.fromEntries(results.map((result) => [result.key, result]))
        );
      }

      inFlight = false;
    };

    void probeLinks();
    intervalId = setInterval(() => {
      void probeLinks();
    }, LINK_PROBE_INTERVAL_MS);

    return () => {
      active = false;
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, [enabled, expanded, netInfo.isConnected, netInfo.type, probeTargets]);

  // Web 端已在上方 enabled 中拦截，这里仅处理开关关闭的情况。
  if (!enabled) {
    return null;
  }

  const details = netInfo.details;
  const networkTypeLabel = formatNetworkType(netInfo.type, details);
  const latencyText = resolveLatencyText(latencyMs, latencyState);
  const activeBars = resolveSignalBars({
    type: netInfo.type,
    details,
    latencyMs,
    latencyState,
  });
  const isOffline = isDefinitelyOffline(netInfo.type, netInfo.isConnected);
  const accentColor =
    isOffline || latencyState === 'timeout'
      ? '#FF5A5F'
      : activeBars >= 3
        ? '#27AE60'
        : '#F2994A';

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0, zIndex: 9999, elevation: 9999 }}>
      <View
        {...panResponder.panHandlers}
        style={{
          position: 'absolute',
          left: position.x,
          top: position.y,
          width: widgetWidth,
          minHeight: widgetHeight,
          borderRadius: 8,
          backgroundColor: 'rgba(24, 24, 24, 0.82)',
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.18)',
          paddingHorizontal: 8,
          paddingVertical: 6,
          justifyContent: 'space-between',
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.18,
          shadowRadius: 8,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
            <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
              {networkTypeLabel}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                color: 'rgba(255,255,255,0.72)',
                fontSize: 9,
                fontWeight: '700',
              }}>
              {expanded ? '收起' : '展开'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 13 }}>
            {[0, 1, 2, 3].map((index) => (
              <View
                key={index}
                style={{
                  width: 3,
                  height: 4 + index * 3,
                  borderRadius: 1.5,
                  backgroundColor: index < activeBars ? accentColor : 'rgba(255, 255, 255, 0.26)',
                }}
              />
            ))}
          </View>
        </View>
        <Text numberOfLines={1} style={{ color: accentColor, fontSize: 12, fontWeight: '700' }}>
          {latencyText}
        </Text>
        {expanded ? (
          <View
            style={{
              marginTop: 6,
              paddingTop: 6,
              borderTopWidth: 1,
              borderTopColor: 'rgba(255, 255, 255, 0.16)',
              gap: 5,
            }}>
            {probeTargets.map((target) => {
              const result = linkProbeResults[target.key];
              const isTimeout = result?.state === 'timeout';

              return (
                <View
                  key={target.key}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text numberOfLines={1} style={{ flex: 1, color: '#FFFFFF', fontSize: 10, fontWeight: '600' }}>
                    {target.label}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: isTimeout ? '#FF5A5F' : '#BFECCF',
                      fontSize: 10,
                      fontWeight: '700',
                    }}>
                    {formatProbeValue(result)}
                  </Text>
                </View>
              );
            })}
            <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.55)', fontSize: 9 }}>
              点击收起，拖动移动
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
});
