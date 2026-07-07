import { useNetInfo } from '@react-native-community/netinfo';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type LatencyState = 'checking' | 'online' | 'offline' | 'timeout';

const WIDGET_WIDTH = 78;
const WIDGET_HEIGHT = 46;
const EDGE_PADDING = 10;
const PROBE_INTERVAL_MS = 5000;
const PROBE_TIMEOUT_MS = 3500;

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

function withCacheBuster(url: string) {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}networkProbe=${Date.now()}`;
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

export const NetworkFloatingMonitor = memo(function NetworkFloatingMonitor() {
  const enabled = shouldShowMonitor();
  const netInfo = useNetInfo();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [latencyState, setLatencyState] = useState<LatencyState>('checking');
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

  const clampPosition = useCallback(
    (x: number, y: number) => ({
      x: clamp(x, EDGE_PADDING, Math.max(EDGE_PADDING, windowWidth - WIDGET_WIDTH - EDGE_PADDING)),
      y: clamp(
        y,
        insets.top + EDGE_PADDING,
        Math.max(insets.top + EDGE_PADDING, windowHeight - WIDGET_HEIGHT - insets.bottom - EDGE_PADDING)
      ),
    }),
    [insets.bottom, insets.top, windowHeight, windowWidth]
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

      if (netInfo.isConnected === false || netInfo.isInternetReachable === false) {
        setLatencyMs(null);
        setLatencyState('offline');
        return;
      }

      inFlight = true;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
      const startedAt = Date.now();

      try {
        setLatencyState((state) => (state === 'online' ? state : 'checking'));
        await fetch(withCacheBuster(probeBaseUrl), {
          method: 'GET',
          signal: controller.signal,
        });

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
        clearTimeout(timeoutId);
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
  }, [enabled, netInfo.isConnected, netInfo.isInternetReachable, netInfo.type, probeBaseUrl]);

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
  const isOffline = latencyState === 'offline' || netInfo.type === 'none';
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
          width: WIDGET_WIDTH,
          height: WIDGET_HEIGHT,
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
          <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
            {networkTypeLabel}
          </Text>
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
      </View>
    </View>
  );
});
