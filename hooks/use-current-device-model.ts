import { useEffect, useState } from 'react';

import {
  getCurrentDeviceIdentity,
  getDeviceInfoModelCandidates,
} from '@/features/device/device-info';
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
  const normalizedName = resolveDeviceModelDisplayName(modelNames);

  if (normalizedName) {
    const loweredName = normalizeDeviceModelForMatch(normalizedName);

    if (!GENERIC_DEVICE_NAMES.has(loweredName)) {
      return normalizedName;
    }
  }

  return (
    modelNames.find((modelName) => {
      const normalizedName = normalizeDeviceModelForMatch(modelName);
      return Boolean(normalizedName && !GENERIC_DEVICE_NAMES.has(normalizedName));
    })?.trim() ?? null
  );
}

/**
 * 读取当前系统设备型号。
 * 若系统仅返回泛化名称，则返回 null，交由上层展示“未识别机型”链路。
 */
export function useCurrentDeviceModel() {
  const [currentDeviceModel, setCurrentDeviceModel] = useState<string | null>(() =>
    normalizeDeviceModelName(...getDeviceInfoModelCandidates())
  );

  useEffect(() => {
    let mounted = true;

    void getCurrentDeviceIdentity().then(({ brand, modelCandidates }) => {
      if (!mounted) {
        return;
      }

      setCurrentDeviceModel(
        resolveDeviceModelDisplayName(modelCandidates, { brand }) ??
          normalizeDeviceModelName(...modelCandidates)
      );
    });

    return () => {
      mounted = false;
    };
  }, []);

  return currentDeviceModel;
}
