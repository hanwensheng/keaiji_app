import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Font from 'expo-font';
import * as FileSystem from 'expo-file-system/legacy';

import { unwrapApiResult } from '@/api';
import { fontApi } from '@/api/modules';
import type { BizFontBeanVO } from '@/api/modules/openapi-types';
import { IS_WEB } from '@/utils/file-system';
import {
  extractRemoteArray,
  normalizeRemoteHttpUrl,
  readRemoteId,
  readRemoteNumber,
  readRemoteString,
} from '@/utils/remote-data';
import type { DiyFontWeight } from '../document/types';

const FONT_CACHE_DIRECTORY = 'diy-fonts';
const FONT_CACHE_INDEX_STORAGE_KEY = '@keaiji/diy-font-cache.v1';
const FONT_FILE_EXTENSION_PATTERN = /\.(otf|ttf)(?:$|[?#])/i;
const loadingFontTasks = new Map<string, Promise<void>>();
const cachedFontUris = new Map<string, string>();

type FontCacheEntry = {
  id: string;
  link: string;
  uri: string;
};

type RemoteFontPayload = Partial<BizFontBeanVO> & Record<string, unknown>;

function isDiyFontWeight(value: string | undefined): value is DiyFontWeight {
  return value === '250' || value === '300' || value === '350' || value === '400' || value === '500' || value === '600' || value === '700' || value === '900';
}

export type DiyRemoteFont = {
  id: string;
  key: string;
  family: string;
  label: string;
  fontFullName: string;
  previewImageUri?: string;
  matchLabel: string;
  link: string;
  supportsWeight: boolean;
  sortNum: number;
  weightVariants?: DiyRemoteFontVariant[];
};

export type DiyRemoteFontVariant = {
  id: string;
  family: string;
  link: string;
  label: string;
  previewImageUri?: string;
  weight: DiyFontWeight;
};

function getRemoteFontKey(id: string) {
  return `remote-font-${id}`;
}

function getRemoteFontFamily(id: string) {
  return `DiyRemoteFont-${id}`;
}

function getFontFileExtension(link: string) {
  const match = link.match(FONT_FILE_EXTENSION_PATTERN);
  return match?.[1]?.toLowerCase();
}

function getFontCacheDirectoryUri() {
  if (IS_WEB || !FileSystem.documentDirectory) {
    return '';
  }

  return `${FileSystem.documentDirectory}${FONT_CACHE_DIRECTORY}/`;
}

async function ensureFontCacheDirectory() {
  const directoryUri = getFontCacheDirectoryUri();
  if (!directoryUri) {
    return '';
  }

  const info = await FileSystem.getInfoAsync(directoryUri);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(directoryUri, { intermediates: true });
  }
  return directoryUri;
}

async function readFontCacheIndex() {
  const raw = await AsyncStorage.getItem(FONT_CACHE_INDEX_STORAGE_KEY);
  if (!raw) {
    return [] as FontCacheEntry[];
  }

  try {
    const parsed = JSON.parse(raw) as FontCacheEntry[];
    return Array.isArray(parsed)
      ? parsed.filter((entry) => Boolean(entry?.id && entry.link && entry.uri))
      : [];
  } catch {
    return [] as FontCacheEntry[];
  }
}

async function writeFontCacheIndex(entries: FontCacheEntry[]) {
  await AsyncStorage.setItem(FONT_CACHE_INDEX_STORAGE_KEY, JSON.stringify(entries));
}

function mapRemoteFont(item: RemoteFontPayload, index: number): DiyRemoteFont | null {
  const id = readRemoteId(item, ['pkId', 'fontId', 'id']);
  const link = normalizeRemoteHttpUrl(readRemoteString(item, ['fontLink']));
  if (!id || !link || !getFontFileExtension(link)) {
    return null;
  }

  const fontName = readRemoteString(item, ['fontName']);
  const fontFullName = readRemoteString(item, ['fontFullName']);
  const previewImageUri = normalizeRemoteHttpUrl(readRemoteString(item, ['fontImg'])) || undefined;
  const label = fontName || fontFullName || `字体 ${index + 1}`;
  return {
    id,
    key: getRemoteFontKey(id),
    family: getRemoteFontFamily(id),
    label,
    fontFullName,
    previewImageUri,
    matchLabel: `${fontName} ${fontFullName}`,
    link,
    // Only Source Han Sans uses the multi-file weight workflow. Ignore a stale
    // backend flag for every other font so a single static file is never faked
    // as a variable font on iOS or Android.
    supportsWeight: false,
    sortNum: readRemoteNumber(item, ['sortNum']) ?? Number.MAX_SAFE_INTEGER,
  };
}

function isSourceHanSansFont(font: DiyRemoteFont) {
  return font.label === '思源黑体' || /^思源黑体[-\s]/.test(font.fontFullName);
}

function parseSourceHanSansVariant(font: DiyRemoteFont): DiyRemoteFontVariant | null {
  const parts = font.fontFullName
    .split('-')
    .map((part) => part.trim())
    .filter(Boolean);
  const weight = parts.at(-1);
  const label = parts.slice(1, -1).join('-');
  if (!label || !isDiyFontWeight(weight)) {
    return null;
  }

  return { id: font.id, family: font.family, link: font.link, label, previewImageUri: font.previewImageUri, weight };
}

function createSourceHanSansFont(fonts: DiyRemoteFont[]) {
  const variants: DiyRemoteFontVariant[] = [];
  const variantWeights = new Set<DiyFontWeight>();
  for (const font of fonts) {
    const variant = parseSourceHanSansVariant(font);
    if (variant && !variantWeights.has(variant.weight)) {
      variants.push(variant);
      variantWeights.add(variant.weight);
    }
  }

  variants.sort((left, right) => Number(left.weight) - Number(right.weight));
  const defaultVariant = variants.find((variant) => variant.weight === '400') ?? variants[0];
  if (!defaultVariant) return null;

  return {
    id: 'source-han-sans',
    key: getRemoteFontKey('source-han-sans'),
    family: defaultVariant.family,
    label: '思源黑体',
    fontFullName: '思源黑体',
    previewImageUri: defaultVariant.previewImageUri,
    matchLabel: '思源黑体',
    link: defaultVariant.link,
    supportsWeight: true,
    sortNum: Math.min(...fonts.map((font) => font.sortNum)),
    weightVariants: variants,
  } satisfies DiyRemoteFont;
}

export async function listRemoteDiyFonts() {
  const result = await fontApi.findAllBySearch({});
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '加载字体失败。',
  });

  const fonts = extractRemoteArray<RemoteFontPayload>(payload)
    .map(mapRemoteFont)
    .filter((font): font is DiyRemoteFont => Boolean(font));
  const sourceHanFonts = fonts.filter(isSourceHanSansFont);
  const sourceHanFont = createSourceHanSansFont(sourceHanFonts);
  const sourceHanVariantIds = new Set(sourceHanFont?.weightVariants?.map((variant) => variant.id));

  return [
    // Invalid Source Han Sans names remain individual selectable fonts instead
    // of being hidden behind a group that cannot expose their real style.
    ...fonts.filter((font) => !sourceHanVariantIds.has(font.id)),
    ...(sourceHanFont ? [sourceHanFont] : []),
  ]
    .sort((left, right) => left.sortNum - right.sortNum || left.label.localeCompare(right.label, 'zh-CN'));
}

export function getDiyRemoteFontVariant(font: DiyRemoteFont, weight: DiyFontWeight) {
  return font.weightVariants?.find((variant) => variant.weight === weight);
}

export function getDiyRemoteFontDefaultVariant(font: DiyRemoteFont) {
  return getDiyRemoteFontVariant(font, '400') ?? font.weightVariants?.[0];
}

export function getDiyRemoteFontWeightVariants(font?: DiyRemoteFont) {
  return font?.weightVariants ?? [];
}

function resolveDiyRemoteFontTarget(font: DiyRemoteFont, weight?: DiyFontWeight) {
  const variant = weight ? getDiyRemoteFontVariant(font, weight) : undefined;
  return variant
    ? { ...font, id: variant.id, family: variant.family, link: variant.link }
    : font;
}

async function loadFont(family: string, uri: string) {
  if (!Font.isLoaded(family)) {
    await Font.loadAsync(family, uri);
  }
}

async function loadCachedDiyFontEntry(entry: FontCacheEntry) {
  const info = await FileSystem.getInfoAsync(entry.uri);
  if (!info.exists) {
    return false;
  }

  await loadFont(getRemoteFontFamily(entry.id), entry.uri);
  cachedFontUris.set(getRemoteFontFamily(entry.id), entry.uri);
  return true;
}

export function getCachedDiyFontUri(family?: string) {
  return family ? cachedFontUris.get(family) : undefined;
}

export async function restoreCachedDiyFont(family?: string) {
  if (!family?.startsWith('DiyRemoteFont-') || Font.isLoaded(family)) {
    return;
  }

  const id = family.slice('DiyRemoteFont-'.length);
  const entry = (await readFontCacheIndex()).find((item) => item.id === id);
  if (entry && !IS_WEB) {
    await loadCachedDiyFontEntry(entry);
  }
}

export async function isDiyRemoteFontCached(font: DiyRemoteFont, weight?: DiyFontWeight) {
  const target = resolveDiyRemoteFontTarget(font, weight);
  if (Font.isLoaded(target.family)) {
    return true;
  }
  if (IS_WEB) {
    return false;
  }

  const entry = (await readFontCacheIndex()).find(
    (item) => item.id === target.id && item.link === target.link,
  );
  if (!entry) {
    return false;
  }

  return (await FileSystem.getInfoAsync(entry.uri)).exists;
}

async function downloadAndLoadDiyFont(font: DiyRemoteFont) {
  if (IS_WEB) {
    await loadFont(font.family, font.link);
    return;
  }

  const existingEntry = (await readFontCacheIndex()).find((entry) => entry.id === font.id);
  if (existingEntry?.link === font.link) {
    try {
      if (await loadCachedDiyFontEntry(existingEntry)) {
        return;
      }
    } catch {
      // 本地文件损坏或字体注册失败时，继续走下载覆盖路径。
    }
  }

  const directoryUri = await ensureFontCacheDirectory();
  const extension = getFontFileExtension(font.link);
  if (!directoryUri || !extension) {
    throw new Error('字体文件格式不支持。');
  }

  const targetUri = `${directoryUri}${font.id}.${extension}`;
  const temporaryUri = `${targetUri}.download`;
  await FileSystem.deleteAsync(temporaryUri, { idempotent: true });

  try {
    const result = await FileSystem.downloadAsync(font.link, temporaryUri);
    if (result.status < 200 || result.status >= 300) {
      throw new Error('字体下载失败。');
    }
    await FileSystem.deleteAsync(targetUri, { idempotent: true });
    await FileSystem.moveAsync({ from: temporaryUri, to: targetUri });
    await loadFont(font.family, targetUri);
    cachedFontUris.set(font.family, targetUri);

    const nextEntry = { id: font.id, link: font.link, uri: targetUri };
    const currentEntries = await readFontCacheIndex();
    await writeFontCacheIndex([
      ...currentEntries.filter((entry) => entry.id !== font.id),
      nextEntry,
    ]);
  } catch (error) {
    await FileSystem.deleteAsync(temporaryUri, { idempotent: true });
    throw error;
  }
}

export async function ensureDiyRemoteFont(font: DiyRemoteFont, weight?: DiyFontWeight) {
  const target = resolveDiyRemoteFontTarget(font, weight);
  const activeTask = loadingFontTasks.get(target.id);
  if (activeTask) {
    return activeTask;
  }

  const task = downloadAndLoadDiyFont(target).finally(() => {
    loadingFontTasks.delete(target.id);
  });
  loadingFontTasks.set(target.id, task);
  return task;
}
