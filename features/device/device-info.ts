import { Platform } from 'react-native';

import { resolveIosDeviceMarketingName } from './ios-device-identifiers';

type ReactNativeDeviceInfo = typeof import('react-native-device-info').default;

export type CurrentDeviceIdentity = {
  brand: string | null;
  modelCandidates: string[];
};

function getDeviceInfoModule(): ReactNativeDeviceInfo | null {
  try {
    return require('react-native-device-info').default as ReactNativeDeviceInfo;
  } catch {
    // Expo Go does not contain this native module. The app must use a Dev Client or native build.
    return null;
  }
}

function normalizeDeviceInfoValue(value?: string | null) {
  const normalizedValue = value?.trim();

  if (!normalizedValue || normalizedValue.toLowerCase() === 'unknown') {
    return null;
  }

  return normalizedValue;
}

function appendUniqueCandidate(candidates: string[], value?: string | null) {
  const normalizedValue = normalizeDeviceInfoValue(value);

  if (normalizedValue && !candidates.includes(normalizedValue)) {
    candidates.push(normalizedValue);
  }
}

function isSafeDeviceNameCandidate(
  value: string | null | undefined,
  brand: string | null
) {
  const normalizedValue = normalizeDeviceInfoValue(value);
  const normalizedBrand = normalizeDeviceInfoValue(brand);

  if (!normalizedValue || !normalizedBrand) {
    return false;
  }

  const compactValue = normalizedValue.replace(/[\s_-]+/g, '').toLowerCase();
  const compactBrand = normalizedBrand.replace(/[\s_-]+/g, '').toLowerCase();

  return compactValue.startsWith(compactBrand) && compactValue !== compactBrand;
}

export function getDeviceInfoModelCandidates() {
  const deviceInfo = getDeviceInfoModule();
  const candidates: string[] = [];

  if (!deviceInfo) {
    return candidates;
  }

  const model = normalizeDeviceInfoValue(deviceInfo.getModel());
  appendUniqueCandidate(candidates, model);

  // iOS hardware identifiers such as `iPhone17,4` are implementation codes,
  // not product names. Only use them when the native module cannot provide a
  // readable model; otherwise fuzzy matching can incorrectly hit `iPhone 17`.
  if (Platform.OS === 'ios' && (!model || model.toLowerCase() === 'iphone')) {
    const deviceIdentifier = deviceInfo.getDeviceId();
    // 先补营销型号（如 iPhone19,2 → iPhone 18 Pro），目录匹配与提示都按产品名走；
    // 未收录的新标识保留原始标识，避免猜测机型。
    appendUniqueCandidate(candidates, resolveIosDeviceMarketingName(deviceIdentifier));
    appendUniqueCandidate(candidates, deviceIdentifier);
  }

  return candidates;
}

export function getCurrentDeviceBrand() {
  const deviceInfo = getDeviceInfoModule();

  if (!deviceInfo) {
    return null;
  }

  return (
    normalizeDeviceInfoValue(deviceInfo.getBrand()) ??
    normalizeDeviceInfoValue(deviceInfo.getManufacturerSync())
  );
}

export async function getCurrentDeviceIdentity(): Promise<CurrentDeviceIdentity> {
  const deviceInfo = getDeviceInfoModule();
  const modelCandidates = getDeviceInfoModelCandidates();
  let brand = getCurrentDeviceBrand();

  if (!deviceInfo) {
    return { brand, modelCandidates };
  }

  if (Platform.OS === 'android') {
    const [device, product, manufacturer, deviceName] = await Promise.all([
      deviceInfo.getDevice().catch(() => 'unknown'),
      deviceInfo.getProduct().catch(() => 'unknown'),
      deviceInfo.getManufacturer().catch(() => 'unknown'),
      deviceInfo.getDeviceName().catch(() => 'unknown'),
    ]);

    brand = brand ?? normalizeDeviceInfoValue(manufacturer);

    // Android 设备名可能由用户自定义，仅接受以系统品牌开头的值；可信设备名优先于内部代号展示。
    if (isSafeDeviceNameCandidate(deviceName, brand)) {
      appendUniqueCandidate(modelCandidates, deviceName);
    }

    appendUniqueCandidate(modelCandidates, device);
    appendUniqueCandidate(modelCandidates, product);
  }

  return { brand, modelCandidates };
}
