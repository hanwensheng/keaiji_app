import { useEffect, useState } from 'react';
import * as Device from 'expo-device';

import {
  getCurrentDeviceModelCandidates,
  getExpoDeviceModelCandidates,
} from '@/features/device/native-device-info';
import {
  normalizeDeviceModelForMatch,
  resolveDeviceModelDisplayName,
} from '@/utils/normalize-device-model';

/**
 * 过于宽泛的系统机型名不适合直接用于业务展示，统一视为未识别。
 */
const GENERIC_DEVICE_NAMES = new Set([
  'iphone',
  'ipad',
  'android',
  'ios',
  'mobile',
  'phone',
  'tablet',
  'unknown',
]);

/**
 * 将系统返回的机型名称标准化，过滤掉无法区分具体型号的泛化名称。
 */
function normalizeDeviceModelName(...modelNames: (string | null | undefined)[]) {
  const normalizedName = resolveDeviceModelDisplayName(modelNames, {
    brand: Device.brand ?? Device.manufacturer,
  });

  if (normalizedName) {
    const loweredName = normalizeDeviceModelForMatch(normalizedName);

    if (!GENERIC_DEVICE_NAMES.has(loweredName)) {
      return normalizedName;
    }
  }

  return null;
}

/**
 * 读取当前系统设备型号。
 * 若系统仅返回泛化名称，则返回 null，交由上层展示“未识别机型”链路。
 */
export function useCurrentDeviceModel() {
  const [currentDeviceModel, setCurrentDeviceModel] = useState<string | null>(() =>
    normalizeDeviceModelName(...getExpoDeviceModelCandidates())
  );

  useEffect(() => {
    let mounted = true;

    void getCurrentDeviceModelCandidates().then((modelNames) => {
      if (!mounted) {
        return;
      }

      setCurrentDeviceModel(normalizeDeviceModelName(...modelNames));
    });

    return () => {
      mounted = false;
    };
  }, []);

  return currentDeviceModel;
}
