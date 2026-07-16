const INTERNAL_MODEL_CODE_PATTERN = /^[A-Z0-9]{6,}$/;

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

const BRAND_MODEL_PREFIXES: Record<string, string[]> = {
  apple: ['apple', '苹果'],
  huawei: ['huawei', '华为'],
  xiaomi: ['xiaomi', 'mi', 'redmi', '小米', '红米'],
};

const MODEL_CONNECTIVITY_SUFFIXES = ['5g', '4g', '全网通'];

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

export function resolveDeviceModelDisplayName(
  modelNames: (string | null | undefined)[]
) {
  const genericNames: string[] = [];

  for (const modelName of modelNames) {
    const trimmedValue = modelName?.trim();

    if (!trimmedValue) {
      continue;
    }

    if (isInternalAndroidModelCode(trimmedValue)) {
      continue;
    }

    const normalizedValue = normalizeDeviceModelForMatch(trimmedValue);

    if (GENERIC_DEVICE_MODEL_NAMES.has(normalizedValue)) {
      genericNames.push(trimmedValue);
      continue;
    }

    return trimmedValue;
  }

  if (genericNames.length > 0) {
    return genericNames[0] ?? null;
  }

  return null;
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

  if (!normalizedValue) {
    return matchKeys;
  }

  const normalizedBrand = normalizeDeviceBrandForMatch(options.brand);
  const prefixes = BRAND_MODEL_PREFIXES[normalizedBrand] ?? [];
  const valuesToExpand = new Set([normalizedValue]);

  prefixes.forEach((prefix) => {
    if (normalizedValue.startsWith(prefix) && normalizedValue.length > prefix.length) {
      valuesToExpand.add(normalizedValue.slice(prefix.length));
    }
  });

  valuesToExpand.forEach((candidate) => {
    matchKeys.add(candidate);

    MODEL_CONNECTIVITY_SUFFIXES.forEach((suffix) => {
      if (candidate.endsWith(suffix) && candidate.length > suffix.length) {
        matchKeys.add(candidate.slice(0, -suffix.length));
      }
    });
  });

  return matchKeys;
}
