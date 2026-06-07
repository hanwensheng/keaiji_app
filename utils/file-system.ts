import { Directory, File, Paths } from 'expo-file-system';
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

export async function readFileBlob(uri: string, mimeType?: string) {
  if (!IS_WEB) {
    const bytes = await new File(uri).bytes();
    return new Blob([bytes], {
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
    return new File(uri).text();
  }

  const response = await fetchFileResource(uri);
  return response.text();
}

export async function readFileBytes(uri: string) {
  if (!IS_WEB) {
    return new File(uri).bytes();
  }

  const response = await fetchFileResource(uri);
  return new Uint8Array(await response.arrayBuffer());
}

export async function readFileBase64(uri: string) {
  if (!IS_WEB) {
    return new File(uri).base64();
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
