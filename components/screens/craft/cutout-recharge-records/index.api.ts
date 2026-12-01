import { unwrapApiResult } from '@/api';
import { bizCutoutOrderApi } from '@/api/modules';
import {
  extractRemoteArray,
  readRemoteId,
  readRemoteNumber,
  readRemoteString,
} from '@/utils/remote-data';

export const CUTOUT_RECHARGE_PAGE_SIZE = 10;

export type CutoutRechargeRecord = {
  id: string;
  orderNo?: string;
  title: string;
  timeText: string;
  amount: number;
  amountLabel: string;
  count?: number;
};

export function formatRechargeTime(raw?: string | null): string {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return '';
  }

  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i);
  if (isoMatch) {
    return `${isoMatch[1]} ${isoMatch[2]}`;
  }

  return trimmed;
}

export function normalizeCutoutRechargeRecords(
  payload: unknown,
  pageNum = 1
): CutoutRechargeRecord[] {
  const items = extractRemoteArray<Record<string, unknown>>(payload);
  const records: CutoutRechargeRecord[] = [];

  items.forEach((item, index) => {
    if (readRemoteNumber(item, ['isDelete']) === 1) {
      return;
    }

    const id = readRemoteId(item, ['pkId', 'orderNo']) || `cutout-order-${pageNum}-${index}`;
    const orderNo = readRemoteString(item, ['orderNo']) || undefined;
    const rawCount = readRemoteNumber(item, ['setmenuCount']);
    const count = rawCount !== undefined && rawCount >= 0 ? Math.floor(rawCount) : undefined;
    const setmenuName = readRemoteString(item, ['setmenuName']);
    const title =
      count !== undefined && count > 0
        ? `抠图权益包（${count}次）`
        : setmenuName || '抠图权益包';

    const rawAmount = readRemoteNumber(item, ['payPrice', 'orderPrice', 'setmenuPrice']) ?? 0;
    const amount = Number.isFinite(rawAmount) ? Math.max(0, rawAmount) : 0;
    const amountLabel = `¥${amount.toFixed(2)}`;
    const timeText = formatRechargeTime(
      readRemoteString(item, ['payTime', 'finishTime', 'gmtCreate', 'gmtModified'])
    );

    records.push({
      id,
      ...(orderNo ? { orderNo } : {}),
      title,
      timeText,
      amount,
      amountLabel,
      ...(count !== undefined ? { count } : {}),
    });
  });

  return records;
}

export async function fetchCutoutRechargeRecordsPage(
  pageNum: number,
  pageSize = CUTOUT_RECHARGE_PAGE_SIZE
): Promise<CutoutRechargeRecord[]> {
  const result = await bizCutoutOrderApi.findPageBySearch(
    { pageNum, pageSize },
    { allowBusinessError: true }
  );
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '获取充值记录失败，请稍后重试',
  });
  return normalizeCutoutRechargeRecords(payload, pageNum);
}
