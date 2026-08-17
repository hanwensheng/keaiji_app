import { unzlibSync } from 'fflate';

export type DecodedPngAlpha = {
  width: number;
  height: number;
  alpha: Uint8Array;
};

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const MAX_LINE_ART_PIXELS = 8_000_000;

function readUint32(bytes: Uint8Array, offset: number) {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readChunkType(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

function hasPngSignature(bytes: Uint8Array) {
  return PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

function paethPredictor(left: number, up: number, upperLeft: number) {
  const prediction = left + up - upperLeft;
  const leftDistance = Math.abs(prediction - left);
  const upDistance = Math.abs(prediction - up);
  const upperLeftDistance = Math.abs(prediction - upperLeft);

  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) {
    return left;
  }
  return upDistance <= upperLeftDistance ? up : upperLeft;
}

function getChannelCount(colorType: number) {
  if (colorType === 0 || colorType === 3) return 1;
  if (colorType === 2) return 3;
  if (colorType === 4) return 2;
  if (colorType === 6) return 4;
  return 0;
}

export function decodePngAlpha(bytes: Uint8Array): DecodedPngAlpha | undefined {
  if (bytes.length < PNG_SIGNATURE.length || !hasPngSignature(bytes)) {
    return undefined;
  }

  let offset = PNG_SIGNATURE.length;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlaceMethod = 0;
  let transparency: Uint8Array | undefined;
  const imageDataChunks: Uint8Array[] = [];
  let imageDataLength = 0;

  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset);
    const type = readChunkType(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;

    if (dataEnd + 4 > bytes.length) {
      return undefined;
    }

    if (type === 'IHDR') {
      width = readUint32(bytes, dataStart);
      height = readUint32(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      interlaceMethod = bytes[dataStart + 12];
    } else if (type === 'tRNS') {
      transparency = bytes.slice(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      const chunk = bytes.slice(dataStart, dataEnd);
      imageDataChunks.push(chunk);
      imageDataLength += chunk.length;
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  const channels = getChannelCount(colorType);
  const bytesPerSample = bitDepth === 16 ? 2 : bitDepth === 8 ? 1 : 0;

  if (
    width <= 0 ||
    height <= 0 ||
    width * height > MAX_LINE_ART_PIXELS ||
    channels === 0 ||
    bytesPerSample === 0 ||
    interlaceMethod !== 0 ||
    imageDataLength === 0
  ) {
    return undefined;
  }

  const compressed = new Uint8Array(imageDataLength);
  let compressedOffset = 0;
  for (const chunk of imageDataChunks) {
    compressed.set(chunk, compressedOffset);
    compressedOffset += chunk.length;
  }

  const inflated = unzlibSync(compressed);
  const bytesPerPixel = channels * bytesPerSample;
  const rowLength = width * bytesPerPixel;
  const expectedLength = (rowLength + 1) * height;
  if (inflated.length < expectedLength) {
    return undefined;
  }

  const pixels = new Uint8Array(rowLength * height);
  let inputOffset = 0;

  for (let y = 0; y < height; y += 1) {
    const filterType = inflated[inputOffset];
    inputOffset += 1;
    const rowOffset = y * rowLength;
    const previousRowOffset = rowOffset - rowLength;

    for (let x = 0; x < rowLength; x += 1) {
      const rawValue = inflated[inputOffset + x];
      const left = x >= bytesPerPixel ? pixels[rowOffset + x - bytesPerPixel] : 0;
      const up = y > 0 ? pixels[previousRowOffset + x] : 0;
      const upperLeft = y > 0 && x >= bytesPerPixel
        ? pixels[previousRowOffset + x - bytesPerPixel]
        : 0;
      let value: number;

      if (filterType === 0) value = rawValue;
      else if (filterType === 1) value = rawValue + left;
      else if (filterType === 2) value = rawValue + up;
      else if (filterType === 3) value = rawValue + Math.floor((left + up) / 2);
      else if (filterType === 4) value = rawValue + paethPredictor(left, up, upperLeft);
      else return undefined;

      pixels[rowOffset + x] = value & 0xff;
    }

    inputOffset += rowLength;
  }

  const alpha = new Uint8Array(width * height);
  const alphaChannel = colorType === 4 ? 1 : colorType === 6 ? 3 : -1;

  for (let pixelIndex = 0; pixelIndex < width * height; pixelIndex += 1) {
    const pixelOffset = pixelIndex * bytesPerPixel;

    if (alphaChannel >= 0) {
      alpha[pixelIndex] = pixels[pixelOffset + alphaChannel * bytesPerSample];
      continue;
    }

    if (colorType === 0 && transparency?.length === 2) {
      const transparentGray = bitDepth === 16 ? transparency[0] : transparency[1];
      alpha[pixelIndex] = pixels[pixelOffset] === transparentGray ? 0 : 255;
      continue;
    }

    if (colorType === 2 && transparency?.length === 6) {
      const transparentRed = bitDepth === 16 ? transparency[0] : transparency[1];
      const transparentGreen = bitDepth === 16 ? transparency[2] : transparency[3];
      const transparentBlue = bitDepth === 16 ? transparency[4] : transparency[5];
      alpha[pixelIndex] =
        pixels[pixelOffset] === transparentRed &&
        pixels[pixelOffset + bytesPerSample] === transparentGreen &&
        pixels[pixelOffset + bytesPerSample * 2] === transparentBlue
          ? 0
          : 255;
      continue;
    }

    if (colorType === 3) {
      alpha[pixelIndex] = transparency?.[pixels[pixelOffset]] ?? 255;
      continue;
    }

    alpha[pixelIndex] = 255;
  }

  return { width, height, alpha };
}
