import { File } from 'expo-file-system';

/** 只读 PNG 头部 24 字节；不触发 Fresco/RN 图片解码或采样尺寸换算。 */
export function readDiyPngPixelSize(uri: string) {
  let handle: ReturnType<File['open']> | undefined;
  try {
    handle = new File(uri).open();
    const bytes = handle.readBytes(24);
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length !== 24 || signature.some((byte, index) => bytes[index] !== byte) ||
      bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16), height = view.getUint32(20);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch { return null; }
  finally { handle?.close(); }
}
