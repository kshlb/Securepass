import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const sizes = [16, 32, 48, 128];
const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const outputDirectory = resolve(scriptDirectory, '../public/icons');
const samplesPerAxis = 4;

const crcTable = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  crcTable[index] = value >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function insideRoundedRectangle(x, y, left, top, right, bottom, radius) {
  const nearestX = Math.max(left + radius, Math.min(x, right - radius));
  const nearestY = Math.max(top + radius, Math.min(y, bottom - radius));
  return Math.hypot(x - nearestX, y - nearestY) <= radius;
}

function insideMonogram(x, y) {
  const bars = [
    [.28, .25, .72, .34],
    [.26, .29, .36, .51],
    [.28, .46, .72, .55],
    [.64, .5, .74, .71],
    [.28, .66, .72, .75]
  ];
  return bars.some(([left, top, right, bottom]) => insideRoundedRectangle(x, y, left, top, right, bottom, .035));
}

function renderIcon(size) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let red = 0;
      let green = 0;
      let blue = 0;
      let alpha = 0;

      for (let sampleY = 0; sampleY < samplesPerAxis; sampleY += 1) {
        for (let sampleX = 0; sampleX < samplesPerAxis; sampleX += 1) {
          const unitX = (x + (sampleX + .5) / samplesPerAxis) / size;
          const unitY = (y + (sampleY + .5) / samplesPerAxis) / size;
          if (!insideRoundedRectangle(unitX, unitY, .06, .06, .94, .94, .2)) continue;

          const isMonogram = insideMonogram(unitX, unitY);
          const mix = Math.max(0, Math.min(1, unitY));
          red += isMonogram ? 255 : Math.round(215 + (168 - 215) * mix);
          green += isMonogram ? 255 : Math.round(25 + (14 - 25) * mix);
          blue += isMonogram ? 255 : Math.round(66 + (47 - 66) * mix);
          alpha += 255;
        }
      }

      const sampleCount = samplesPerAxis ** 2;
      const offset = (y * size + x) * 4;
      pixels[offset] = Math.round(red / sampleCount);
      pixels[offset + 1] = Math.round(green / sampleCount);
      pixels[offset + 2] = Math.round(blue / sampleCount);
      pixels[offset + 3] = Math.round(alpha / sampleCount);
    }
  }
  return pixels;
}

function encodePng(size, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;

  const scanlines = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (1 + size * 4);
    scanlines[rowStart] = 0;
    pixels.copy(scanlines, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

await mkdir(outputDirectory, { recursive: true });
for (const size of sizes) {
  await writeFile(resolve(outputDirectory, `icon-${size}.png`), encodePng(size, renderIcon(size)));
}

console.log(`Generated ${sizes.length} SecurePass extension icons.`);
