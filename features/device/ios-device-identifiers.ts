/**
 * iOS 硬件标识（hw.machine，如 `iPhone19,2`）到营销型号的映射。
 *
 * `react-native-device-info` 在 iOS 上只能拿到 `iPhone` 这类泛化名称，
 * 真实型号需要按硬件标识查表；新机型发布后在这里补充一条即可，
 * 首页机型匹配、草稿创建与「暂不支持该机型」提示都会使用营销名称。
 *
 * 数据来源：DeviceAtlas / iosref 的 iOS 硬件标识表（2026-10 核对）。
 * 未收录的标识不做猜测，调用方继续回退展示原始标识。
 */
const IOS_DEVICE_IDENTIFIER_MODEL_NAMES: Record<string, string> = {
  // iPhone 8 / X
  'iPhone10,1': 'iPhone 8',
  'iPhone10,2': 'iPhone 8 Plus',
  'iPhone10,3': 'iPhone X',
  'iPhone10,4': 'iPhone 8',
  'iPhone10,5': 'iPhone 8 Plus',
  'iPhone10,6': 'iPhone X',
  // iPhone XS / XR
  'iPhone11,2': 'iPhone XS',
  'iPhone11,4': 'iPhone XS Max',
  'iPhone11,6': 'iPhone XS Max',
  'iPhone11,8': 'iPhone XR',
  // iPhone 11
  'iPhone12,1': 'iPhone 11',
  'iPhone12,3': 'iPhone 11 Pro',
  'iPhone12,5': 'iPhone 11 Pro Max',
  'iPhone12,8': 'iPhone SE (2nd generation)',
  // iPhone 12
  'iPhone13,1': 'iPhone 12 mini',
  'iPhone13,2': 'iPhone 12',
  'iPhone13,3': 'iPhone 12 Pro',
  'iPhone13,4': 'iPhone 12 Pro Max',
  // iPhone 13 / SE 3
  'iPhone14,2': 'iPhone 13 Pro',
  'iPhone14,3': 'iPhone 13 Pro Max',
  'iPhone14,4': 'iPhone 13 mini',
  'iPhone14,5': 'iPhone 13',
  'iPhone14,6': 'iPhone SE (3rd generation)',
  'iPhone14,7': 'iPhone 14',
  'iPhone14,8': 'iPhone 14 Plus',
  // iPhone 14 Pro / 15
  'iPhone15,2': 'iPhone 14 Pro',
  'iPhone15,3': 'iPhone 14 Pro Max',
  'iPhone15,4': 'iPhone 15',
  'iPhone15,5': 'iPhone 15 Plus',
  'iPhone16,1': 'iPhone 15 Pro',
  'iPhone16,2': 'iPhone 15 Pro Max',
  // iPhone 16
  'iPhone17,1': 'iPhone 16 Pro',
  'iPhone17,2': 'iPhone 16 Pro Max',
  'iPhone17,3': 'iPhone 16',
  'iPhone17,4': 'iPhone 16 Plus',
  'iPhone17,5': 'iPhone 16e',
  // iPhone 17 / Air
  'iPhone18,1': 'iPhone 17 Pro',
  'iPhone18,2': 'iPhone 17 Pro Max',
  'iPhone18,3': 'iPhone 17',
  'iPhone18,4': 'iPhone Air',
  'iPhone18,5': 'iPhone 17e',
  // iPhone 18
  'iPhone19,2': 'iPhone 18 Pro',
  'iPhone19,3': 'iPhone 18 Pro Max',
  'iPhone19,4': 'iPhone Duo',
  'iPhone19,7': 'iPhone 18 Pro Max',
};

/**
 * 将 iOS 硬件标识解析为营销型号；未收录时返回 null。
 */
export function resolveIosDeviceMarketingName(deviceIdentifier?: string | null) {
  const normalizedIdentifier = deviceIdentifier?.trim();

  if (!normalizedIdentifier) {
    return null;
  }

  return IOS_DEVICE_IDENTIFIER_MODEL_NAMES[normalizedIdentifier] ?? null;
}
