import * as Device from 'expo-device';
import { NativeModules, Platform } from 'react-native';

import { isUsableAndroidDeviceModelCandidate } from '@/utils/normalize-device-model';

type DeviceInfoNativeModule = {
  getMarketingDeviceName?: () => Promise<string | null>;
  getDeviceModelCandidates?: () => Promise<(string | null)[] | null>;
};

const DEVICE_INFO_MODULE_NAME = 'KeaijiDeviceInfo';

function getNativeDeviceInfoModule() {
  const module = (NativeModules as Record<string, unknown>)[DEVICE_INFO_MODULE_NAME];

  if (module && typeof module === 'object') {
    return module as DeviceInfoNativeModule;
  }

  return null;
}

function normalizeNativeModelName(value?: string | null) {
  return value?.trim() || null;
}

function appendUniqueModelCandidate(candidates: string[], value?: string | null) {
  const normalizedModelName = normalizeNativeModelName(value);

  if (!normalizedModelName || candidates.includes(normalizedModelName)) {
    return;
  }

  if (
    Platform.OS === 'android' &&
    !isUsableAndroidDeviceModelCandidate(
      normalizedModelName,
      Device.brand ?? Device.manufacturer
    )
  ) {
    return;
  }

  candidates.push(normalizedModelName);
}

export function getExpoDeviceModelCandidates() {
  const candidates: string[] = [];
  const expoCandidates =
    Platform.OS === 'android'
      ? [Device.modelName]
      : [Device.modelName, Device.deviceName, Device.productName, Device.designName];

  expoCandidates.forEach((modelName) => {
    appendUniqueModelCandidate(candidates, modelName);
  });

  return candidates;
}

export async function getCurrentDeviceModelCandidates() {
  const candidates: string[] = [];

  if (Platform.OS === 'android') {
    const nativeCandidates = await getNativeDeviceInfoModule()?.getDeviceModelCandidates?.();

    if (Array.isArray(nativeCandidates)) {
      nativeCandidates.forEach((modelName) => {
        appendUniqueModelCandidate(candidates, modelName);
      });
    } else {
      const marketingName = await getNativeDeviceInfoModule()?.getMarketingDeviceName?.();

      appendUniqueModelCandidate(candidates, marketingName);
    }
  }

  getExpoDeviceModelCandidates().forEach((modelName) => {
    appendUniqueModelCandidate(candidates, modelName);
  });

  return candidates;
}
