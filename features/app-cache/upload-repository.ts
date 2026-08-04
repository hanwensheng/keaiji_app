import { unwrapApiResult } from '@/api';
import { authApi } from '@/api/modules';
import type { SecureImageUploadData } from '@/api/modules/openapi-types';
import { readFileBytes } from '@/utils/file-system';

type UploadAssetInput = {
  contentType?: string | null;
  fileName?: string | null;
  objectName?: string;
  signal?: AbortSignal;
  uri: string;
};

type UploadAssetResult = {
  objectName: string;
  showUrl: string;
  uploadUrl: string;
};

function normalizeObjectNameSegment(value: string) {
  return value
    .trim()
    .replace(/^\/+/, '')
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/');
}

function getExtensionFromFileName(fileName: string) {
  const match = fileName.match(/\.[a-zA-Z0-9]+$/);
  return match?.[0]?.toLowerCase() || '';
}

function guessExtension(contentType?: string | null, fileName?: string | null) {
  const fileExtension = fileName ? getExtensionFromFileName(fileName) : '';

  if (fileExtension) {
    return fileExtension;
  }

  if (contentType?.includes('png')) {
    return '.png';
  }

  if (contentType?.includes('webp')) {
    return '.webp';
  }

  if (contentType?.includes('gltf-binary')) {
    return '.glb';
  }

  return '.jpg';
}

function normalizeContentType(contentType?: string | null, fileName?: string | null) {
  const normalized = contentType?.trim();

  if (normalized) {
    return normalized;
  }

  const extension = guessExtension(undefined, fileName);

  if (extension === '.png') {
    return 'image/png';
  }

  if (extension === '.webp') {
    return 'image/webp';
  }

  if (extension === '.glb') {
    return 'model/gltf-binary';
  }

  return 'image/jpeg';
}

function buildDefaultObjectName(contentType?: string | null, fileName?: string | null) {
  const extension = guessExtension(contentType, fileName);
  const normalizedBaseName = (fileName?.trim() || 'upload')
    .replace(/\.[a-zA-Z0-9]+$/, '')
    .replace(/[^a-zA-Z0-9\-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  const baseName = normalizedBaseName || 'upload';

  const folder = contentType?.includes('gltf-binary') || extension === '.glb' ? 'app/model' : 'app/img';

  return `${folder}/${Date.now()}-${baseName}${extension}`;
}

function extractSingleUploadPayload(data?: SecureImageUploadData | null) {
  const uploadUrl = data?.uploadUrl?.[0]?.trim();
  const showUrl = data?.showUrl?.[0]?.trim();

  if (!uploadUrl || !showUrl) {
    throw new Error('上传签名接口返回不完整，缺少 uploadUrl 或 showUrl。');
  }

  return {
    showUrl,
    uploadUrl,
  };
}

export async function uploadAssetToRemote(input: UploadAssetInput): Promise<UploadAssetResult> {
  const objectName = normalizeObjectNameSegment(
    input.objectName?.trim() || buildDefaultObjectName(input.contentType, input.fileName)
  );
  const contentType = normalizeContentType(input.contentType, input.fileName);
  const fileBytes = await readFileBytes(input.uri);
  const signatureResult = await authApi.getSecureImageUploadUrl(
    {
      objectName: [objectName],
      contentType: [contentType],
    },
    {
      skipAuthRefresh: true,
    }
  );
  const signatureData = unwrapApiResult<SecureImageUploadData>(signatureResult, {
    fallbackMessage: '获取图片上传地址失败。',
  });
  const { uploadUrl, showUrl } = extractSingleUploadPayload(signatureData);

  const response = await fetch(uploadUrl, {
    method: 'PUT',
    signal: input.signal,
    headers: {
      // The backend includes all three headers in the OSS signature. They must match
      // exactly or OSS rejects the request with SignatureDoesNotMatch.
      'Content-Type': contentType,
      'x-oss-content-length-range': '1,10485760',
      'x-oss-forbid-overwrite': 'true',
    },
    body: fileBytes,
  });

  if (!response.ok) {
    // OSS returns an XML document containing request diagnostics. Never surface it to users.
    throw new Error('资源上传失败，请稍后重试。');
  }

  return {
    objectName,
    showUrl,
    uploadUrl,
  };
}

/** @deprecated Use uploadAssetToRemote for images and binary assets. */
export const uploadImageToRemote = uploadAssetToRemote;
