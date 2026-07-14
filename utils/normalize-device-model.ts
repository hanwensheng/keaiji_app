const INTERNAL_MODEL_CODE_PATTERN = /^[A-Z0-9]{6,}$/;
const PERSONAL_IDENTIFIER_PATTERN = /^\+?[\d\s-]{5,}$/;
const EMAIL_ADDRESS_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type DeviceModelAlias = {
  brand?: string;
  aliases: string[];
};

const DEVICE_MODEL_ALIASES: Record<string, DeviceModelAlias> = {
  '2317PN0CC': {
    brand: 'xiaomi',
    aliases: ['Xiaomi 14', 'MI 14', '小米 14', '小米14'],
  },
};

const BRAND_ALIASES: Record<string, string> = {
  apple: 'apple',
  huawei: 'huawei',
  mi: 'xiaomi',
  redmi: 'xiaomi',
  xiaomi: 'xiaomi',
  华为: 'huawei',
  小米: 'xiaomi',
  红米: 'xiaomi',
  苹果: 'apple',
};

const GENERIC_DEVICE_MODEL_NAMES = new Set([
  'android',
  'ios',
  'ipad',
  'iphone',
  'mobile',
  'phone',
  'tablet',
  'unknown',
]);

function collapseDeviceModelValue(value?: string | null) {
  return value?.replace(/\s+/g, '').replace(/[_-]+/g, '').toLowerCase() ?? '';
}

export function normalizeDeviceModelForMatch(value?: string | null) {
  return collapseDeviceModelValue(value);
}

export function normalizeDeviceBrandForMatch(value?: string | null) {
  const normalizedValue = collapseDeviceModelValue(value);

  if (!normalizedValue) {
    return '';
  }

  return BRAND_ALIASES[normalizedValue] ?? normalizedValue;
}

/**
 * Android 的 deviceName 可能来自用户自定义名称或厂商账号，不能直接当作机型。
 * 保留常见硬件型号格式，只过滤明确属于个人标识或品牌占位值的候选。
 */
export function isUsableAndroidDeviceModelCandidate(
  value?: string | null,
  brand?: string | null
) {
  const trimmedValue = value?.trim();

  if (!trimmedValue) {
    return false;
  }

  if (
    PERSONAL_IDENTIFIER_PATTERN.test(trimmedValue) ||
    EMAIL_ADDRESS_PATTERN.test(trimmedValue)
  ) {
    return false;
  }

  const normalizedValue = normalizeDeviceModelForMatch(trimmedValue);
  const normalizedBrand = normalizeDeviceBrandForMatch(brand);

  if (GENERIC_DEVICE_MODEL_NAMES.has(normalizedValue)) {
    return false;
  }

  return !normalizedBrand || normalizedValue !== normalizedBrand;
}

export function isInternalAndroidModelCode(value?: string | null) {
  const trimmedValue = value?.trim();

  if (!trimmedValue) {
    return false;
  }

  const compactValue = trimmedValue.replace(/[\s_-]/g, '');
  const hasLetter = /[A-Za-z]/.test(compactValue);
  const hasDigit = /\d/.test(compactValue);

  return (
    INTERNAL_MODEL_CODE_PATTERN.test(compactValue) &&
    hasLetter &&
    hasDigit &&
    compactValue === compactValue.toUpperCase()
  );
}

export function resolveAndroidModelAliases(
  value?: string | null,
  brand?: string | null
) {
  const trimmedValue = value?.trim();

  if (!trimmedValue) {
    return [];
  }

  const matchKey = trimmedValue.replace(/[\s_-]/g, '').toUpperCase();
  const matchedAlias = DEVICE_MODEL_ALIASES[matchKey];

  if (!matchedAlias) {
    return [];
  }

  const normalizedBrand = normalizeDeviceBrandForMatch(brand);

  if (matchedAlias.brand && normalizedBrand && matchedAlias.brand !== normalizedBrand) {
    return [];
  }

  return matchedAlias.aliases;
}

type ResolveDeviceModelDisplayNameOptions = {
  brand?: string | null;
};

export function resolveDeviceModelDisplayName(
  modelNames: (string | null | undefined)[],
  options: ResolveDeviceModelDisplayNameOptions = {}
) {
  const aliases = new Set<string>();
  const internalCodes: string[] = [];
  const genericNames: string[] = [];

  for (const modelName of modelNames) {
    const trimmedValue = modelName?.trim();

    if (!trimmedValue) {
      continue;
    }

    resolveAndroidModelAliases(trimmedValue, options.brand).forEach((alias) => {
      if (alias.trim()) {
        aliases.add(alias.trim());
      }
    });

    if (isInternalAndroidModelCode(trimmedValue)) {
      internalCodes.push(trimmedValue);
      continue;
    }

    const normalizedValue = normalizeDeviceModelForMatch(trimmedValue);

    if (GENERIC_DEVICE_MODEL_NAMES.has(normalizedValue)) {
      genericNames.push(trimmedValue);
      continue;
    }

    return trimmedValue;
  }

  const firstAlias = aliases.values().next().value;

  if (typeof firstAlias === 'string' && firstAlias.trim()) {
    return firstAlias.trim();
  }

  if (genericNames.length > 0) {
    return genericNames[0] ?? null;
  }

  return internalCodes[0] ?? null;
}

type DeviceModelMatchKeyOptions = {
  brand?: string | null;
};

export function getDeviceModelMatchKeys(
  value?: string | null,
  options: DeviceModelMatchKeyOptions = {}
) {
  const matchKeys = new Set<string>();
  const normalizedValue = normalizeDeviceModelForMatch(value);

  if (normalizedValue) {
    matchKeys.add(normalizedValue);
  }

  resolveAndroidModelAliases(value, options.brand).forEach((alias) => {
    const normalizedAlias = normalizeDeviceModelForMatch(alias);

    if (normalizedAlias) {
      matchKeys.add(normalizedAlias);
    }
  });

  return matchKeys;
}
