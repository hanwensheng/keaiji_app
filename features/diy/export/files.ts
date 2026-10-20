import { File } from 'expo-file-system';

/** 远端地址不作为本地制作文件存在的证据。 */
export function isDiyExportFileAvailable(uri: string) {
  if (uri.startsWith('data:image/')) return true;
  if (!uri.startsWith('file://')) return false;
  try { return new File(uri).exists; } catch { return false; }
}
