import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DIY_ACTIVE_DRAFT_STORAGE_KEY,
  DIY_DRAFT_INDEX_STORAGE_KEY,
  DIY_DRAFT_ROOT_DIR,
} from '@/features/diy-editor/constants';
import { deleteDirectoryIfExists, getDocumentDirectory, IS_WEB } from '@/utils/file-system';

import { clearModelCache } from './model-cache';

const ACCOUNT_LOCAL_STORAGE_KEYS = new Set([
  'account.profile.v1',
  DIY_ACTIVE_DRAFT_STORAGE_KEY,
  DIY_DRAFT_INDEX_STORAGE_KEY,
]);

function isAccountLocalStorageKey(key: string) {
  return (
    ACCOUNT_LOCAL_STORAGE_KEYS.has(key) ||
    key.startsWith('order.records.v1') ||
    key.startsWith(`${DIY_DRAFT_ROOT_DIR}:`)
  );
}

/**
 * 清理账号级本地数据。
 * 模型缓存、启动协议、机型识别动画等设备级缓存保留，避免注销后重新下载固定资源。
 */
export async function clearAccountLocalData() {
  const storageKeys = await AsyncStorage.getAllKeys();
  const keysToRemove = storageKeys.filter(isAccountLocalStorageKey);

  if (keysToRemove.length > 0) {
    await AsyncStorage.multiRemove(keysToRemove);
  }

  try {
    if (IS_WEB) {
      return;
    }

    await deleteDirectoryIfExists(getDocumentDirectory(DIY_DRAFT_ROOT_DIR));
  } catch {
    // 草稿目录不存在时忽略。
  }
}

/**
 * 清除当前 App 的全部本地缓存与原型持久化数据。
 * 这里直接移除 AsyncStorage 当前所有 key，再清空 DIY 草稿目录，
 * 以便隐藏入口触发后尽量恢复到首次进入时的页面状态。
 */
export async function clearAllAppCaches() {
  const storageKeys = await AsyncStorage.getAllKeys();

  if (storageKeys.length > 0) {
    await AsyncStorage.multiRemove(storageKeys);
  }

  try {
    if (IS_WEB) {
      return;
    }

    await clearModelCache();
    await deleteDirectoryIfExists(getDocumentDirectory(DIY_DRAFT_ROOT_DIR));
  } catch {
    // 草稿目录不存在时忽略。
  }
}
