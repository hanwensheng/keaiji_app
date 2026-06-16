import AsyncStorage from '@react-native-async-storage/async-storage';

import { DIY_DRAFT_ROOT_DIR } from '@/features/diy-editor/constants';
import { deleteDirectoryIfExists, getDocumentDirectory, IS_WEB } from '@/utils/file-system';

import { clearModelCache } from './model-cache';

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
    deleteDirectoryIfExists(getDocumentDirectory(DIY_DRAFT_ROOT_DIR));
  } catch {
    // 草稿目录不存在时忽略。
  }
}
