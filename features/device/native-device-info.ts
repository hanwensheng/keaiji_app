import * as Device from 'expo-device';
import { NativeModules, Platform } from 'react-native';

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

export function getExpoDeviceModelCandidates() {
  return [
    Device.modelName,
    Device.deviceName,
    Device.productName,
    Device.designName,
    Device.brand,
    Device.manufacturer,
  ].reduce<string[]>((candidates, modelName) => {
    const normalizedModelName = normalizeNativeModelName(modelName);

    if (normalizedModelName && !candidates.includes(normalizedModelName)) {
      candidates.push(normalizedModelName);
    }
    return candidates;
  }, []);
}

export async function getCurrentDeviceModelCandidates() {
  const candidates: string[] = [];

  if (Platform.OS === 'android') {
    const nativeCandidates = await getNativeDeviceInfoModule()?.getDeviceModelCandidates?.();

    if (Array.isArray(nativeCandidates)) {
      nativeCandidates.forEach((modelName) => {
        const normalizedModelName = normalizeNativeModelName(modelName);

        if (normalizedModelName && !candidates.includes(normalizedModelName)) {
          candidates.push(normalizedModelName);
        }
      });
    } else {
      const marketingName = await getNativeDeviceInfoModule()?.getMarketingDeviceName?.();
      const normalizedMarketingName = normalizeNativeModelName(marketingName);

      if (normalizedMarketingName) {
        candidates.push(normalizedMarketingName);
      }
    }
  }

  getExpoDeviceModelCandidates().forEach((modelName) => {
    if (!candidates.includes(modelName)) {
      candidates.push(modelName);
    }
  });

  return candidates;
}
