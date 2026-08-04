import { getAccessToken, unwrapApiResult } from '@/api';
import { userDesignApi } from '@/api/modules';
import { loadAccountProfile } from '@/features/account/repository';
import {
  extractRemoteArray,
  normalizeRemoteHttpUrl,
  readRemoteId,
  readRemoteIsoTime,
  readRemoteString,
} from '@/utils/remote-data';

import type { UserDesignRecord } from './types';

function mapRemoteDesign(source: Record<string, unknown>): UserDesignRecord {
  const id = readRemoteId(source, ['pkId', 'id', 'designId']);

  if (!id) {
    throw new Error('我的设计接口返回缺少设计主键。');
  }

  const createdAt = readRemoteIsoTime(source, ['gmtCreate', 'createdAt', 'createTime']);
  const updatedAt = readRemoteIsoTime(source, ['gmtModified', 'updatedAt', 'updateTime']) ?? createdAt;

  const showModelTypeValue = readRemoteString(source, ['showModelType', 'showModelKind']).trim().toLowerCase();

  return {
    id,
    brandId: readRemoteId(source, ['brandId']) || undefined,
    brandName: readRemoteString(source, ['brandName']) || undefined,
    modelId: readRemoteId(source, ['modelId']) || undefined,
    modelName: readRemoteString(source, ['modelName']) || '未命名机型',
    phoneCaseId: readRemoteId(source, ['phoneCaseId']) || undefined,
    materialLabel: readRemoteString(source, ['phoneCaseName', 'materialName']) || undefined,
    effectId: readRemoteId(source, ['printEffectId', 'effectId']) || undefined,
    effectLabel: readRemoteString(source, ['printEffectName', 'effectName']) || undefined,
    showImg: normalizeRemoteHttpUrl(readRemoteString(source, ['showImg'])) || undefined,
    showModel: normalizeRemoteHttpUrl(readRemoteString(source, ['showModel'])) || undefined,
    showModelType:
      showModelTypeValue === 'raw-model' || showModelTypeValue === 'raw' || showModelTypeValue === 'base'
        ? 'raw-model'
        : showModelTypeValue === 'composited-model' || showModelTypeValue === 'composited'
          ? 'composited-model'
          : undefined,
    printImg1: normalizeRemoteHttpUrl(readRemoteString(source, ['printImg1'])) || undefined,
    printImg2: normalizeRemoteHttpUrl(readRemoteString(source, ['printImg2'])) || undefined,
    createdAt,
    updatedAt: updatedAt ?? new Date(0).toISOString(),
  };
}

async function resolveCurrentUserId() {
  const profile = await loadAccountProfile();
  return /^\d+$/.test(profile.userId) ? profile.userId : undefined;
}

export async function loadUserDesigns() {
  if (!getAccessToken()) {
    return [] as UserDesignRecord[];
  }

  const result = await userDesignApi.findPageBySearch({
    pageNum: 1,
    pageSize: 100,
    userId: await resolveCurrentUserId(),
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '获取我的设计失败，请稍后重试。',
  });

  return extractRemoteArray<Record<string, unknown>>(payload)
    .map(mapRemoteDesign)
    .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
}

export async function loadUserDesignById(id: string) {
  const result = await userDesignApi.findById(id);
  const payload = unwrapApiResult<unknown>(result, {
    fallbackMessage: '获取设计详情失败，请稍后重试。',
  });

  if (!payload || typeof payload !== 'object') {
    throw new Error('设计详情不存在或已删除。');
  }

  return mapRemoteDesign(payload as Record<string, unknown>);
}

export async function deleteUserDesignById(id: string) {
  const result = await userDesignApi.deleteById(id);
  unwrapApiResult(result, {
    allowEmpty: true,
    fallbackMessage: '删除设计失败，请稍后重试。',
  });
}
