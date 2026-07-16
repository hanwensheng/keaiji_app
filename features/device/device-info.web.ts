import type { CurrentDeviceIdentity } from './device-info';

export function getDeviceInfoModelCandidates() {
  return [] as string[];
}

export function getCurrentDeviceBrand() {
  return null;
}

export async function getCurrentDeviceIdentity(): Promise<CurrentDeviceIdentity> {
  return {
    brand: null,
    modelCandidates: [],
  };
}
