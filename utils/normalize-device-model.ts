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

/**
 * 仅整理系统原始名称的展示格式，不参与目录型号别名映射。
 */
export function formatDeviceModelDisplayName(value?: string | null, brand?: string | null) {
  const trimmedValue = value?.trim();

  if (!trimmedValue) {
    return null;
  }

  const normalizedBrand = normalizeDeviceBrandForMatch(brand);
  const prefixes = BRAND_MODEL_PREFIXES[normalizedBrand] ?? [];
  let displayValue = trimmedValue;

  for (const prefix of prefixes) {
    if (new RegExp(`^${prefix}[\\s_-]+`, 'i').test(displayValue)) {
      displayValue = displayValue.replace(new RegExp(`^${prefix}[\\s_-]+`, 'i'), '').trim();
      break;
    }
  }

  const iPhoneMatch = displayValue.match(/^iphone[\s_-]*(\d+)[\s_-]*(mini|plus|pro[\s_-]*max|pro|max)?$/i);

  if (!iPhoneMatch) {
    return displayValue;
  }

  const suffix = iPhoneMatch[2]?.replace(/[\s_-]+/g, '').toLowerCase();
  const suffixLabel =
    suffix === 'promax'
      ? 'Pro Max'
      : suffix
        ? `${suffix.charAt(0).toUpperCase()}${suffix.slice(1)}`
        : '';

  return ['iPhone', iPhoneMatch[1], suffixLabel].filter(Boolean).join(' ');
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
  modelNames: (string | null | undefined)[],
  options: { brand?: string | null } = {}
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

    return formatDeviceModelDisplayName(trimmedValue, options.brand) ?? trimmedValue;
  }

  if (genericNames.length > 0) {
    return formatDeviceModelDisplayName(genericNames[0], options.brand);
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
