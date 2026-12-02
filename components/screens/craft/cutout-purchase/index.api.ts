import { Platform } from 'react-native';

import { getAccessToken, unwrapApiResult } from '@/api';
import { apiEnv } from '@/api/env';
import { bizCutoutApi, bizCutoutOrderApi } from '@/api/modules';
import type { BizCutoutBean } from '@/api/modules/openapi-types';
import { parseWechatPayOptions, requestWechatPay } from '@/features/wechat/client';
import { readRemoteId, readRemoteNumber, readRemoteString } from '@/utils/remote-data';

export type CutoutPackage = {
  id: string;
  price: number;
  priceLabel: string;
  count: number;
  description: string;
  badge?: string;
  iconUri?: string;
};

export type CutoutNoticeItem =
  | { kind: 'paragraph'; text: string }
  | { kind: 'ordered-item'; index: number; lead?: string; body: string }
  | { kind: 'bullet-item'; lead?: string; body: string };

export type CutoutPurchaseContent = {
  bannerUri?: string;
  packages: CutoutPackage[];
  notices: string[];
  noticeItems: CutoutNoticeItem[];
};

const EMPTY_NOTICE = '暂无购买须知';

export function resolveCutoutAssetUri(raw?: string | null) {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return undefined;
  }

  if (/^https?:\/\//i.test(trimmed) || /^data:/i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  if (trimmed.startsWith('/')) {
    const originMatch = apiEnv.apiBaseUrl.match(/^(https?:\/\/[^/]+)/i);
    const origin = originMatch?.[1] ?? '';
    return origin ? `${origin}${trimmed}` : trimmed;
  }

  return trimmed;
}

function formatPriceLabel(price: number) {
  if (Number.isInteger(price)) {
    return String(price);
  }
  return String(Number(price.toFixed(2)));
}

function parseSetmenuList(rawList: unknown): unknown[] {
  if (Array.isArray(rawList)) {
    return rawList;
  }

  if (typeof rawList === 'string') {
    const trimmed = rawList.trim();
    if (!trimmed) {
      return [];
    }
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return [];
}

function stripHtmlAndDecode(raw: string): string {
  return raw
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|tr)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .trim();
}

function splitNoticeLeadAndBody(text: string): { lead?: string; body: string } {
  const match = text.match(/^([^:：\n]{1,16}[：:])\s*(.+)$/s);
  if (match) {
    const body = match[2].trim();
    if (body) {
      return { lead: match[1], body };
    }
  }
  return { body: text };
}

function parsePlainNoticeLines(lines: string[]): CutoutNoticeItem[] {
  const items: CutoutNoticeItem[] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (!line) {
      continue;
    }

    const orderedMatch = line.match(/^(\d+)\s*[.、．]\s*(.+)$/);
    if (orderedMatch) {
      const { lead, body } = splitNoticeLeadAndBody(orderedMatch[2].trim());
      items.push({
        kind: 'ordered-item',
        index: Number(orderedMatch[1]),
        ...(lead ? { lead } : {}),
        body,
      });
      continue;
    }

    const bulletMatch = line.match(/^[•·\-*]\s+(.+)$/);
    if (bulletMatch) {
      const { lead, body } = splitNoticeLeadAndBody(bulletMatch[1].trim());
      items.push({
        kind: 'bullet-item',
        ...(lead ? { lead } : {}),
        body,
      });
      continue;
    }

    items.push({ kind: 'paragraph', text: line });
  }

  return items.length > 0 ? items : [{ kind: 'paragraph', text: EMPTY_NOTICE }];
}

export function normalizeNoticeItems(rawRules: unknown): CutoutNoticeItem[] {
  if (Array.isArray(rawRules)) {
    const lines = rawRules
      .map((item) => (typeof item === 'string' ? stripHtmlAndDecode(item) : ''))
      .filter(Boolean);
    return parsePlainNoticeLines(lines);
  }

  if (typeof rawRules !== 'string') {
    return [{ kind: 'paragraph', text: EMPTY_NOTICE }];
  }

  const trimmed = rawRules.trim();
  if (!trimmed) {
    return [{ kind: 'paragraph', text: EMPTY_NOTICE }];
  }

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const lines = parsed
          .map((item) => (typeof item === 'string' ? stripHtmlAndDecode(item) : ''))
          .filter(Boolean);
        if (lines.length > 0) {
          return parsePlainNoticeLines(lines);
        }
      }
    } catch {
      // 非 JSON 数组时继续按富文本/纯文本解析。
    }
  }

  const items: CutoutNoticeItem[] = [];
  const blockRegex = /<(ol|ul|p|div)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(trimmed)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] ?? '';
    const inner = match[3] ?? '';

    if (tag === 'ol' || tag === 'ul') {
      const startMatch = attrs.match(/\bstart\s*=\s*["']?(\d+)["']?/i);
      let index = startMatch ? Math.max(1, Number(startMatch[1])) : 1;
      const liRegex = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;

      while ((liMatch = liRegex.exec(inner)) !== null) {
        const text = stripHtmlAndDecode(liMatch[1] ?? '');
        if (!text) {
          continue;
        }
        const { lead, body } = splitNoticeLeadAndBody(text);
        if (tag === 'ol') {
          items.push({
            kind: 'ordered-item',
            index,
            ...(lead ? { lead } : {}),
            body,
          });
          index += 1;
        } else {
          items.push({
            kind: 'bullet-item',
            ...(lead ? { lead } : {}),
            body,
          });
        }
      }
      continue;
    }

    const text = stripHtmlAndDecode(inner);
    if (!text) {
      continue;
    }
    const subLines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    for (const line of subLines) {
      items.push({ kind: 'paragraph', text: line });
    }
  }

  if (items.length > 0) {
    return items;
  }

  const fallbackLines = stripHtmlAndDecode(trimmed)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return parsePlainNoticeLines(fallbackLines);
}

function noticeItemsToStrings(items: CutoutNoticeItem[]): string[] {
  return items.map((item) => {
    if (item.kind === 'paragraph') {
      return item.text;
    }
    if (item.kind === 'ordered-item') {
      return `${item.index}. ${item.lead ?? ''}${item.body}`;
    }
    return `${item.lead ?? ''}${item.body}`;
  });
}

export function normalizeCutoutPurchaseContent(raw?: BizCutoutBean | null): CutoutPurchaseContent {
  if (!raw || typeof raw !== 'object') {
    const noticeItems: CutoutNoticeItem[] = [{ kind: 'paragraph', text: EMPTY_NOTICE }];
    return {
      packages: [],
      notices: [EMPTY_NOTICE],
      noticeItems,
    };
  }

  const rawRecord = raw as Record<string, unknown>;
  const bannerUri = resolveCutoutAssetUri(readRemoteString(rawRecord, ['banner']));
  const rawList = parseSetmenuList(rawRecord.setmenuList);
  const packages: CutoutPackage[] = [];

  rawList.forEach((item, index) => {
    if (!item || typeof item !== 'object') {
      return;
    }

    const record = item as Record<string, unknown>;
    const price = readRemoteNumber(record, ['setmenuPrice', 'price']);
    const count = readRemoteNumber(record, ['setmenuCount', 'count']);
    if (price === undefined || price < 0 || count === undefined || count <= 0) {
      return;
    }

    const id = readRemoteId(record, ['pkId', 'id']) || `pkg-${index}`;
    const description = readRemoteString(record, ['setmenuName', 'description', 'name']);
    const badge = readRemoteString(record, ['setmenuTag', 'tag', 'badge']) || undefined;
    const iconUri = resolveCutoutAssetUri(readRemoteString(record, ['setmenuIcon', 'icon']));

    packages.push({
      id,
      price,
      priceLabel: formatPriceLabel(price),
      count: Math.floor(count),
      description,
      badge,
      iconUri,
    });
  });

  const noticeItems = normalizeNoticeItems(rawRecord.rules);

  return {
    bannerUri,
    packages,
    notices: noticeItemsToStrings(noticeItems),
    noticeItems,
  };
}

export async function fetchCutoutPurchaseContent(): Promise<CutoutPurchaseContent> {
  const result = await bizCutoutApi.find({ allowBusinessError: true });
  const payload = unwrapApiResult<BizCutoutBean>(result, {
    allowEmpty: true,
    fallbackMessage: '获取抠图权益失败，请稍后重试。',
  });
  return normalizeCutoutPurchaseContent(payload);
}

export function extractCutoutOrderId(payload: unknown): string | undefined {
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    return trimmed || undefined;
  }

  if (typeof payload === 'number' && Number.isFinite(payload)) {
    return String(payload);
  }

  if (!payload || typeof payload !== 'object') {
    return undefined;
  }

  const record = payload as Record<string, unknown>;
  const directId = readRemoteId(record, ['pkId', 'id', 'orderId', 'bizCutoutOrderId', 'cutoutOrderId']);
  if (directId) {
    return directId;
  }

  for (const nestedKey of ['data', 'order']) {
    if (record[nestedKey] !== undefined) {
      const nestedId = extractCutoutOrderId(record[nestedKey]);
      if (nestedId) {
        return nestedId;
      }
    }
  }

  return undefined;
}

export async function purchaseCutoutPackage(setmenuId: string): Promise<{ orderId: string }> {
  if (Platform.OS === 'web') {
    throw new Error('Web 端不支持微信支付，请在 App 内完成支付。');
  }

  if (!getAccessToken()) {
    throw new Error('请先登录后再购买。');
  }

  const normalizedSetmenuId = setmenuId.trim();
  if (!normalizedSetmenuId) {
    throw new Error('套餐参数异常，请刷新重试。');
  }

  const saveResult = await bizCutoutOrderApi.save(
    { setmenuId: normalizedSetmenuId, orderSource: 1 },
    { allowBusinessError: true }
  );
  const savePayload = unwrapApiResult<unknown>(saveResult, {
    allowEmpty: false,
    fallbackMessage: '创建订单失败，请稍后重试。',
  });
  const orderId = extractCutoutOrderId(savePayload);

  if (!orderId) {
    throw new Error('创建订单失败：缺少订单主键。');
  }

  const payResult = await bizCutoutOrderApi.pay(orderId, { allowBusinessError: true });
  const payPayload = unwrapApiResult<unknown>(payResult, {
    allowEmpty: true,
    fallbackMessage: '发起支付失败，请稍后重试。',
  });
  const payOptions = parseWechatPayOptions(payPayload);

  if (!payOptions) {
    throw new Error('后端未返回微信支付参数，无法拉起真实支付。');
  }

  await requestWechatPay(payOptions, {
    waitForResult: true,
    resolveOnAppActive: true,
  });

  return { orderId };
}
