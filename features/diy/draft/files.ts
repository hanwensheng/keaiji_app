/**
 * 草稿文件基础操作：统一原生目录、Web 存储键、复制及扩展名规则。
 * 不修改草稿内容或索引；调用方负责业务提交及失败处理。
 */
import {
  getDocumentDirectory,
  IS_WEB,
  ensureDirectory,
  deleteDirectoryIfExists,
  recreateDirectory,
} from '@/utils/file-system';
import { DIY_DRAFT_ROOT_DIR } from '../document/constants';
import { Directory, File } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * 获取 DIY 草稿根目录。
 */
export function getDraftRootDirectory() {
  return getDocumentDirectory(DIY_DRAFT_ROOT_DIR);
}

/**
 * 获取单个草稿目录。
 */
export function getDraftDirectory(draftId: string) {
  return new Directory(getDraftRootDirectory(), draftId);
}

/**
 * 获取单个草稿的 JSON 文件。
 */
export function getDraftFile(draftId: string) {
  return new File(getDraftDirectory(draftId), 'draft.json');
}

/**
 * 获取单个草稿的素材目录。
 */
export function getDraftAssetsDirectory(draftId: string) {
  return new Directory(getDraftDirectory(draftId), 'assets');
}

/** Web 不创建原生目录，使用与当前草稿版本目录同名的独立存储键。 */
export function getDraftStorageKey(draftId: string) {
  return `${DIY_DRAFT_ROOT_DIR}:${draftId}`;
}

/**
 * 确保 DIY 草稿根目录存在。
 */
function ensureDraftRootDirectory() {
  if (IS_WEB) {
    return null;
  }

  const directory = getDraftRootDirectory();
  ensureDirectory(directory);
  return directory;
}

/**
 * 确保指定草稿目录与素材目录存在。
 */
export function ensureDraftDirectories(draftId: string):
  | {
      draftDirectory: Directory;
      assetsDirectory: Directory;
    }
  | {
      draftDirectory: null;
      assetsDirectory: null;
    } {
  if (IS_WEB) {
    return {
      draftDirectory: null,
      assetsDirectory: null,
    };
  }

  ensureDraftRootDirectory();
  const draftDirectory = getDraftDirectory(draftId);
  ensureDirectory(draftDirectory);
  const assetsDirectory = getDraftAssetsDirectory(draftId);
  ensureDirectory(assetsDirectory);

  return {
    draftDirectory,
    assetsDirectory,
  };
}

/**
 * 删除某个草稿目录。
 * 仅负责文件层面的清理，不处理索引和激活态。
 */
export function deleteDraftDirectory(draftId: string) {
  if (IS_WEB) {
    void AsyncStorage.removeItem(getDraftStorageKey(draftId));
    return;
  }

  deleteDirectoryIfExists(getDraftDirectory(draftId));
}

/** 重建素材目录用于清空设计；调用方仍须保存清空后的草稿引用。 */
export function resetDraftAssetsDirectory(draftId: string) {
  if (IS_WEB) {
    return;
  }

  const assetsDirectory = getDraftAssetsDirectory(draftId);
  recreateDirectory(assetsDirectory);
}

/**
 * 将已有文件复制到目标草稿目录。
 * 复制失败时会回退为原 URI，避免因为单个文件缺失导致整次复制中断。
 */
export function copyDraftFileToDirectory(params: {
  /** 原文件地址。 */
  sourceUri?: string;
  /** 目标目录。 */
  directory: Directory | null;
  /** 目标文件名。 */
  fileName: string;
}) {
  if (!params.sourceUri || !params.directory) {
    return undefined;
  }

  try {
    const sourceFile = new File(params.sourceUri);

    if (!sourceFile.exists) {
      return undefined;
    }

    const targetFile = new File(params.directory, params.fileName);

    if (sourceFile.uri === targetFile.uri) {
      return targetFile.uri;
    }

    if (targetFile.exists) {
      targetFile.delete();
    }

    sourceFile.copy(targetFile);
    return targetFile.uri;
  } catch {
    return params.sourceUri;
  }
}

/**
 * 推断图片文件扩展名。
 */
export function resolveAssetExtension(params: {
  fileName?: string;
  mimeType?: string | null;
  uri?: string;
}) {
  const fileName = params.fileName ?? '';
  const matchedExtension = fileName.match(/\.[a-zA-Z0-9]+$/)?.[0];

  if (matchedExtension) {
    return matchedExtension;
  }

  if (params.uri) {
    const uriExtension = params.uri.match(/\.[a-zA-Z0-9]+(?=([?#]|$))/)?.[0];

    if (uriExtension) {
      return uriExtension;
    }
  }

  if (params.mimeType?.includes('png')) {
    return '.png';
  }

  if (params.mimeType?.includes('webp')) {
    return '.webp';
  }

  return '.jpg';
}
