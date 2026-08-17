const INTERNAL_MODEL_CODE_PATTERN = /^[A-Z0-9]{6,}$/;
const GENERATED_ALIAS_BRANDS = new Set(['xiaomi', 'huawei', 'vivo', 'oppo', 'samsung', 'honor']);

type GeneratedAndroidDeviceAliases = typeof import('./android-device-aliases.generated').GENERATED_ANDROID_DEVICE_ALIASES;

let generatedAndroidDeviceAliases: GeneratedAndroidDeviceAliases | null = null;

function getGeneratedAndroidDeviceAliases() {
  if (!generatedAndroidDeviceAliases) {
    generatedAndroidDeviceAliases =
      require('./android-device-aliases.generated').GENERATED_ANDROID_DEVICE_ALIASES;
  }

  return generatedAndroidDeviceAliases as GeneratedAndroidDeviceAliases;
}

const BRAND_ALIASES: Record<string, string> = {
  apple: 'apple',
  huawei: 'huawei',
  mi: 'xiaomi',
  poco: 'xiaomi',
  redmi: 'xiaomi',
  xiaomi: 'xiaomi',
  华为: 'huawei',
  小米: 'xiaomi',
  红米: 'xiaomi',
  苹果: 'apple',
  vivo: 'vivo',
  oppo: 'oppo',
  三星: 'samsung',
  samsung: 'samsung',
  荣耀: 'honor',
  honor: 'honor',
};

const BRAND_MODEL_PREFIXES: Record<string, string[]> = {
  apple: ['apple', '苹果'],
  huawei: ['huawei', '华为'],
  xiaomi: ['xiaomi', 'mi', 'redmi', 'poco', '小米', '红米'],
  vivo: ['vivo'],
  oppo: ['oppo'],
  samsung: ['samsung', 'galaxy'],
  honor: ['honor', '荣耀'],
};
const XIAOMI_MODEL_BRAND_HINTS = ['redmi', 'poco', 'xiaomi', 'mi'];

type AndroidModelCodeAlias = {
  brand: string;
  brandHints?: string[];
  displayName: string;
  matchKeys: string[];
};

// Android 的 ro.product.device / ro.product.model 可能返回内部代号。
// 高覆盖率别名由 scripts/generate-android-device-aliases.js 从官方设备索引生成；
// 这里保留无法从 Google Play 设备表覆盖的国内高置信度代号。
const ANDROID_MODEL_CODE_ALIASES: Record<string, AndroidModelCodeAlias> = {
  alioth: {
    brand: 'xiaomi',
    brandHints: ['redmi'],
    displayName: 'Redmi K40',
    matchKeys: ['redmik40', 'k40', 'alioth'],
  },
  cupid: {
    brand: 'xiaomi',
    brandHints: ['xiaomi', 'mi'],
    displayName: 'Xiaomi 12',
    matchKeys: ['xiaomi12', 'mi12', 'cupid'],
  },
  psyche: {
    brand: 'xiaomi',
    brandHints: ['xiaomi', 'mi'],
    displayName: 'Xiaomi 12X',
    matchKeys: ['xiaomi12x', 'mi12x', 'psyche'],
  },
  rubens: {
    brand: 'xiaomi',
    brandHints: ['redmi'],
    displayName: 'Redmi K50',
    matchKeys: ['redmik50', 'k50', 'rubens'],
  },
  socrates: {
    brand: 'xiaomi',
    brandHints: ['redmi'],
    displayName: 'Redmi K60 Pro',
    matchKeys: ['redmik60pro', 'k60pro', 'socrates'],
  },
  sweet: {
    brand: 'xiaomi',
    brandHints: ['redmi'],
    displayName: 'Redmi Note 10 Pro',
    matchKeys: ['redminote10pro', 'note10pro', 'sweet'],
  },
  'aln-al00': {
    brand: 'huawei',
    displayName: 'Mate 60 Pro',
    matchKeys: ['mate60pro', 'alnal00'],
  },
  'aln-al10': {
    brand: 'huawei',
    displayName: 'Mate 60 Pro+',
    matchKeys: ['mate60pro+', 'mate60proplus', 'alnal10'],
  },
  'noh-an00': {
    brand: 'huawei',
    displayName: 'Mate 40 Pro',
    matchKeys: ['mate40pro', 'nohan00'],
  },
  v2309a: {
    brand: 'vivo',
    displayName: 'vivo X100',
    matchKeys: ['vivox100', 'x100', 'v2309a'],
  },
  v2324a: {
    brand: 'vivo',
    displayName: 'vivo X100 Pro',
    matchKeys: ['vivox100pro', 'x100pro', 'v2324a'],
  },
  phy110: {
    brand: 'oppo',
    displayName: 'OPPO Find X7 Ultra',
    matchKeys: ['oppofindx7ultra', 'findx7ultra', 'phy110'],
  },
  'sm-s9110': {
    brand: 'samsung',
    displayName: 'Samsung Galaxy S23',
    matchKeys: ['samsungs23', 'galaxys23', 's23', 'sms9110'],
  },
  'sm-s9180': {
    brand: 'samsung',
    displayName: 'Samsung Galaxy S23 Ultra',
    matchKeys: ['samsungs23ultra', 'galaxys23ultra', 's23ultra', 'sms9180'],
  },
  'sm-s9210': {
    brand: 'samsung',
    displayName: 'Samsung Galaxy S24',
    matchKeys: ['samsungs24', 'galaxys24', 's24', 'sms9210'],
  },
  'sm-s9280': {
    brand: 'samsung',
    displayName: 'Samsung Galaxy S24 Ultra',
    matchKeys: ['samsungs24ultra', 'galaxys24ultra', 's24ultra', 'sms9280'],
  },
  'sm-s9310': {
    brand: 'samsung',
    displayName: 'Samsung Galaxy S25',
    matchKeys: ['samsungs25', 'galaxys25', 's25', 'sms9310'],
  },
  'sm-s9380': {
    brand: 'samsung',
    displayName: 'Samsung Galaxy S25 Ultra',
    matchKeys: ['samsungs25ultra', 'galaxys25ultra', 's25ultra', 'sms9380'],
  },
  'pgt-an00': {
    brand: 'honor',
    displayName: '荣耀 Magic5 Pro',
    matchKeys: ['honormagic5pro', 'magic5pro', 'pgtan00'],
  },
};

function getAliasLookupCandidates(value?: string | null, brand?: string | null) {
  const normalizedValue = normalizeDeviceModelForMatch(value);
  const normalizedBrand = normalizeDeviceBrandForMatch(brand);
  const candidates = new Set<string>();

  if (!normalizedValue) {
    return candidates;
  }

  candidates.add(normalizedValue);

  (BRAND_MODEL_PREFIXES[normalizedBrand] ?? []).forEach((prefix) => {
    const normalizedPrefix = normalizeDeviceModelForMatch(prefix);

    if (normalizedValue.startsWith(normalizedPrefix) && normalizedValue.length > normalizedPrefix.length) {
      candidates.add(normalizedValue.slice(normalizedPrefix.length));
    }
  });

  return candidates;
}

function findAndroidModelCodeAliases(value?: string | null, brand?: string | null) {
  const normalizedBrand = normalizeDeviceBrandForMatch(brand);
  const normalizedValue = normalizeDeviceModelForMatch(value);
  const embeddedXiaomiBrandHint =
    normalizedBrand === 'xiaomi'
      ? XIAOMI_MODEL_BRAND_HINTS.find(
          (candidate) =>
            normalizedValue.startsWith(candidate) && normalizedValue.length > candidate.length
        )
      : undefined;
  // 小米系统的 manufacturer 经常统一返回 Xiaomi，但 model 会保留 Redmi/POCO 子品牌。
  // alioth 等跨子品牌共用代号必须优先采用 model 中的提示，否则会在 Redmi K40 与 POCO F3 之间产生歧义。
  const brandHint = embeddedXiaomiBrandHint ?? collapseDeviceModelValue(brand);
  const aliases: AndroidModelCodeAlias[] = [];

  if (!GENERATED_ALIAS_BRANDS.has(normalizedBrand)) {
    return aliases;
  }

  for (const candidate of getAliasLookupCandidates(value, brand)) {
    const curatedAlias =
      ANDROID_MODEL_CODE_ALIASES[candidate] ??
      Object.entries(ANDROID_MODEL_CODE_ALIASES).find(
        ([modelCode]) => normalizeDeviceModelForMatch(modelCode) === candidate
      )?.[1];

    if (
      curatedAlias?.brand === normalizedBrand &&
      (!curatedAlias.brandHints || curatedAlias.brandHints.includes(brandHint))
    ) {
      aliases.push(curatedAlias);
      continue;
    }

    const generatedAliases = getGeneratedAndroidDeviceAliases()[candidate] ?? [];
    const preferredAliases = generatedAliases.filter(
      ([aliasBrand, aliasBrandHint]) =>
        aliasBrand === normalizedBrand && (!brandHint || aliasBrandHint === brandHint)
    );
    const fallbackAliases = generatedAliases.filter(([aliasBrand]) => aliasBrand === normalizedBrand);
    const aliasesToUse = preferredAliases.length > 0 ? preferredAliases : fallbackAliases;

    aliasesToUse.forEach(([, , displayName, matchKeys]) => {
      aliases.push({
        brand: normalizedBrand,
        displayName: displayName ?? '',
        matchKeys: [...matchKeys],
      });
    });

    // 系统 manufacturer 可能只返回 Xiaomi，而真实产品属于 Redmi/POCO。
    // 目录别名已带有明确子品牌时，在同一厂商下允许作为展示回退，避免显示成裸型号。
    if (aliasesToUse.length === 0 && curatedAlias?.brand === normalizedBrand) {
      aliases.push(curatedAlias);
    }
  }

  return aliases;
}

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

function hasKnownDeviceBrandPrefix(value: string) {
  return Object.values(BRAND_MODEL_PREFIXES)
    .flat()
    .some((prefix) => {
      const match = value.match(new RegExp(`^${prefix}[\\s_-]+(.+)$`, 'i'));

      return Boolean(match?.[1] && !isInternalAndroidModelCode(match[1]));
    });
}

/**
 * 生成面向用户的完整设备名称。Apple 保持产品名展示，Android 保留 Redmi、POCO 等子品牌。
 */
export function formatDeviceIdentityDisplayName(
  model?: string | null,
  brand?: string | null
) {
  const trimmedModel = model?.trim();

  if (!trimmedModel) {
    return null;
  }

  const normalizedBrand = normalizeDeviceBrandForMatch(brand);

  if (normalizedBrand === 'apple') {
    return formatDeviceModelDisplayName(trimmedModel, brand) ?? trimmedModel;
  }

  if (normalizedBrand === 'xiaomi') {
    const aliasDisplayNames = new Set(
      findAndroidModelCodeAliases(trimmedModel, brand)
        .map((alias) => alias.displayName)
        .filter(Boolean)
    );

    if (aliasDisplayNames.size === 1) {
      return Array.from(aliasDisplayNames)[0];
    }
  }

  if (hasKnownDeviceBrandPrefix(trimmedModel)) {
    return trimmedModel;
  }

  return [brand?.trim(), trimmedModel].filter(Boolean).join(' ');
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
  const readableModelMatchKeys = new Set<string>();
  const explicitBrandedModel = modelNames.find((modelName) => {
    const trimmedValue = modelName?.trim();
    return Boolean(trimmedValue && hasKnownDeviceBrandPrefix(trimmedValue));
  });

  // 已有完整品牌型号时，系统展示名优先于后续内部代号，避免丢失 Pro+ 等规格后缀。
  if (explicitBrandedModel) {
    return formatDeviceIdentityDisplayName(explicitBrandedModel, options.brand) ?? explicitBrandedModel;
  }

  modelNames.forEach((modelName) => {
    const trimmedValue = modelName?.trim();

    if (
      !trimmedValue ||
      isInternalAndroidModelCode(trimmedValue) ||
      findAndroidModelCodeAliases(trimmedValue, options.brand).length > 0
    ) {
      return;
    }

    getDeviceModelMatchKeys(trimmedValue, options).forEach((matchKey) => {
      readableModelMatchKeys.add(matchKey);
    });
  });

  // Android 通常先返回营销型号（如 K40），后返回内部代号（如 alioth）。
  // 先扫描全部候选的高置信度别名，避免过早采用缺少子品牌的营销型号。
  const aliases = modelNames.flatMap((modelName) =>
    findAndroidModelCodeAliases(modelName, options.brand).filter(
      (candidate) => candidate.displayName
    )
  );
  const matchedAlias = aliases.find((alias) =>
    [
      ...alias.matchKeys,
      ...getDeviceModelMatchKeys(alias.displayName, options),
    ].some((matchKey) => readableModelMatchKeys.has(matchKey))
  );

  if (matchedAlias) {
    return matchedAlias.displayName;
  }

  if (aliases.length === 1) {
    return aliases[0].displayName;
  }

  for (const modelName of modelNames) {
    const trimmedValue = modelName?.trim();

    if (!trimmedValue) {
      continue;
    }

    const normalizedValue = normalizeDeviceModelForMatch(trimmedValue);

    if (isInternalAndroidModelCode(trimmedValue)) {
      continue;
    }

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

  // 目录中允许用组合名称展示多个规格，匹配时按单型号拆开比较。
  normalizedValue
    .split(/[\/|、,，]+/)
    .map((value) => value.trim())
    .filter(Boolean)
    .forEach((value) => valuesToExpand.add(value));

  prefixes.forEach((prefix) => {
    if (normalizedValue.startsWith(prefix) && normalizedValue.length > prefix.length) {
      valuesToExpand.add(normalizedValue.slice(prefix.length));
    }
  });

  valuesToExpand.forEach((candidate) => {
    matchKeys.add(candidate);

    findAndroidModelCodeAliases(candidate, options.brand).forEach((alias) => {
      alias.matchKeys.forEach((matchKey) => matchKeys.add(matchKey));
    });

    MODEL_CONNECTIVITY_SUFFIXES.forEach((suffix) => {
      if (candidate.endsWith(suffix) && candidate.length > suffix.length) {
        matchKeys.add(candidate.slice(0, -suffix.length));
      }
    });
  });

  return matchKeys;
}
