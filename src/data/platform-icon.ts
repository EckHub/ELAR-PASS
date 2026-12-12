import type { PlatformIcon } from './platforms';

const maxBytes = 1024 * 1024;
const maxDimension = 512;
const storedDimension = 64;

export async function rasterIcon(source: Blob): Promise<PlatformIcon> {
  if (source.size < 8 || source.size > maxBytes) throw new Error('size');
  const bytes = new Uint8Array(await source.arrayBuffer());
  const begins = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  let mime: string;
  if (bytes.length >= 24 && begins(137, 80, 78, 71, 13, 10, 26, 10) && text(12, 4) === 'IHDR') {
    mime = 'image/png';
    checkSize(view.getUint32(16), view.getUint32(20));
  } else if (begins(255, 216, 255)) {
    mime = 'image/jpeg';
    checkJpeg(bytes, view);
  } else if (bytes.length >= 30 && text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') {
    mime = 'image/webp';
    const width = (offset: number) => bytes[offset] + 256 * bytes[offset + 1] + 65536 * bytes[offset + 2] + 1;
    switch (text(12, 4)) {
      case 'VP8X': checkSize(width(24), width(27)); break;
      case 'VP8L':
        if (bytes[20] !== 47) throw new Error('format');
        checkSize((view.getUint16(21, true) & 0x3fff) + 1, ((view.getUint32(21, true) >>> 14) & 0x3fff) + 1);
        break;
      case 'VP8 ':
        checkSize(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
        break;
      default: throw new Error('format');
    }
  } else if (begins(0, 0, 1, 0)) {
    mime = 'image/x-icon';
    const count = view.getUint16(4, true);
    if (!count || count > 64 || bytes.length < 6 + count * 16) throw new Error('format');
    for (let index = 0; index < count; index++) {
      const entry = 6 + index * 16;
      const length = view.getUint32(entry + 8, true);
      const start = view.getUint32(entry + 12, true);
      if (start < 6 + count * 16 || length < 24 || start + length > bytes.length) throw new Error('format');
      if (text(start + 12, 4) === 'IHDR') checkSize(view.getUint32(start + 16), view.getUint32(start + 20));
      else {
        const header = view.getUint32(start, true);
        if (header !== 40 && header !== 108 && header !== 124 || length < header) throw new Error('format');
        checkSize(view.getInt32(start + 4, true), Math.abs(view.getInt32(start + 8, true)) / 2);
      }
    }
  } else {
    throw new Error('format');
  }

  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    checkSize(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = storedDimension;
    canvas.height = storedDimension;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    const scale = storedDimension / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, (storedDimension - width) / 2, (storedDimension - height) / 2, width, height);
    const png = canvas.toDataURL('image/png').split(',')[1];
    if (!png || png.length > 32768) throw new Error('size');
    return { kind: 'image', png };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function checkSize(width: number, height: number) {
  if (width < 1 || height < 1 || width > maxDimension || height > maxDimension) throw new Error('dimensions');
}

function checkJpeg(bytes: Uint8Array, view: DataView) {
  for (let index = 2; index + 8 < bytes.length;) {
    if (bytes[index++] !== 255) break;
    while (bytes[index] === 255) index++;
    const marker = bytes[index++];
    if (marker === 0xda || marker === 0xd9 || index + 2 > bytes.length) break;
    const length = view.getUint16(index);
    if (length < 2 || index + length > bytes.length) break;
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 8) {
      checkSize(view.getUint16(index + 5), view.getUint16(index + 3));
      return;
    }
    index += length;
  }
  throw new Error('format');
}
