import { Directory, File, Paths } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

export const IS_WEB = Platform.OS === 'web';

function buildFileReadError(uri: string, status: number) {
  return new Error(`Failed to read file resource: ${uri} (${status})`);
}

async function fetchFileResource(uri: string) {
  const response = await fetch(uri);

  if (!response.ok) {
    throw buildFileReadError(uri, response.status);
  }

  return response;
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
        return;
      }

      reject(new Error('Failed to convert blob to data URL'));
    };

    reader.onerror = () => {
      reject(new Error('Failed to convert blob to data URL'));
    };

    reader.readAsDataURL(blob);
  });
}

function base64ToBytes(base64: string) {
  const cleanBase64 = base64.replace(/\s+/g, '');
  const paddingLength = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  const outputLength = Math.floor((cleanBase64.length * 3) / 4) - paddingLength;
  const bytes = new Uint8Array(Math.max(outputLength, 0));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let buffer = 0;
  let bits = 0;
  let byteIndex = 0;

  for (let index = 0; index < cleanBase64.length; index += 1) {
    const value = cleanBase64[index] === '=' ? -1 : alphabet.indexOf(cleanBase64[index]);

    if (value < 0) {
      continue;
    }

    buffer = (buffer << 6) | value;
    bits += 6;

    if (bits >= 8 && byteIndex < bytes.length) {
      bits -= 8;
      bytes[byteIndex] = (buffer >> bits) & 0xff;
      byteIndex += 1;
    }
  }

  return bytes;
}

export async function readFileBlob(uri: string, mimeType?: string) {
  if (!IS_WEB) {
    const base64 = await readFileBase64(uri);

    return new Blob([base64ToBytes(base64)], {
      type: mimeType || 'application/octet-stream',
    });
  }

  const response = await fetchFileResource(uri);
  const blob = await response.blob();

  if (!mimeType || blob.type === mimeType) {
    return blob;
  }

  return new Blob([blob], { type: mimeType });
}

export async function createMultipartFilePart(params: {
  uri: string;
  fileName: string;
  mimeType?: string | null;
}) {
  if (!IS_WEB) {
    return {
      uri: params.uri,
      name: params.fileName,
      type: params.mimeType || 'application/octet-stream',
    } as any;
  }

  const blob = await readFileBlob(params.uri, params.mimeType || undefined);
  return new globalThis.File([blob], params.fileName, {
    type: params.mimeType || blob.type || 'application/octet-stream',
  });
}

export function getDocumentDirectory(...segments: string[]) {
  return new Directory(Paths.document, ...segments);
}

export function ensureDirectory(directory?: Directory | null) {
  if (!directory || IS_WEB) {
    return directory ?? null;
  }

  directory.create({ intermediates: true, idempotent: true });
  return directory;
}

export function deleteDirectoryIfExists(directory?: Directory | null) {
  if (!directory || IS_WEB) {
    return;
  }

  if (directory.exists) {
    directory.delete();
  }
}

export function recreateDirectory(directory?: Directory | null) {
  if (!directory || IS_WEB) {
    return;
  }

  if (directory.exists) {
    directory.delete();
  }

  directory.create({ intermediates: true, idempotent: true });
}

export function deleteFileIfExists(uri?: string | null) {
  if (IS_WEB || !uri) {
    return;
  }

  const file = new File(uri);

  if (file.exists) {
    file.delete();
  }
}

export async function readFileText(uri: string) {
  if (!IS_WEB) {
    return LegacyFileSystem.readAsStringAsync(uri);
  }

  const response = await fetchFileResource(uri);
  return response.text();
}

/**
 * 只读取文件头若干字节，用于格式嗅探。
 *
 * 原生实现用 base64 的 position/length 直接 seek + 定长读取，不会把整张图片
 * 读进内存；任何读取失败（不支持的 scheme、文件缺失等）都返回 null，
 * 由调用方按 mime/文件名兜底。
 */
export async function readFileHeaderBytes(uri: string, length = 64) {
  if (length <= 0) {
    return null;
  }

  try {
    if (!IS_WEB) {
      const base64 = await LegacyFileSystem.readAsStringAsync(uri, {
        encoding: LegacyFileSystem.EncodingType.Base64,
        position: 0,
        length,
      });

      return base64ToBytes(base64);
    }

    const response = await fetch(uri);

    if (!response.ok) {
      return null;
    }

    const buffer = new Uint8Array(await response.arrayBuffer());

    return buffer.subarray(0, length);
  } catch {
    return null;
  }
}

export async function readFileBytes(uri: string) {
  if (!IS_WEB) {
    return base64ToBytes(await readFileBase64(uri));
  }

  const response = await fetchFileResource(uri);
  return new Uint8Array(await response.arrayBuffer());
}

export async function readFileBase64(uri: string) {
  if (!IS_WEB) {
    return LegacyFileSystem.readAsStringAsync(uri, {
      encoding: LegacyFileSystem.EncodingType.Base64,
    });
  }

  const dataUrlMatch = uri.match(/^data:.*?;base64,(.*)$/i);

  if (dataUrlMatch?.[1]) {
    return dataUrlMatch[1];
  }

  const response = await fetchFileResource(uri);
  const dataUrl = await blobToDataUrl(await response.blob());
  const commaIndex = dataUrl.indexOf(',');

  return commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
}

export async function writeBase64File(params: {
  base64: string;
  directory?: string;
  fileName: string;
}) {
  if (IS_WEB) {
    return `data:application/octet-stream;base64,${params.base64}`;
  }

  const directory = `${LegacyFileSystem.documentDirectory}${params.directory ?? 'temporary-assets'}/`;
  await LegacyFileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const uri = `${directory}${params.fileName}`;

  await LegacyFileSystem.writeAsStringAsync(uri, params.base64, {
    encoding: LegacyFileSystem.EncodingType.Base64,
  });

  return uri;
}
