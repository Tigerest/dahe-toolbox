import { crc32, deflateSync, inflateSync } from 'node:zlib';

/** Reads and writes the kind of PNG that Chromium produces: 8 bits per channel, RGB or RGBA, not interlaced. */

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS_BY_COLOR_TYPE = { 2: 3, 6: 4 };

function* readChunks(file) {
  for (let offset = SIGNATURE.length; offset < file.length;) {
    const length = file.readUInt32BE(offset);
    const start = offset + 8;
    yield { type: file.toString('latin1', offset + 4, start), data: file.subarray(start, start + length) };
    offset = start + length + 4;
  }
}

function paeth(left, up, upLeft) {
  const estimate = left + up - upLeft;
  const [toLeft, toUp, toUpLeft] = [left, up, upLeft].map((value) => Math.abs(estimate - value));
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

const PREDICTORS = [
  () => 0,
  (left) => left,
  (left, up) => up,
  (left, up) => (left + up) >> 1,
  paeth,
];

/** Undoes the per-row prediction that PNG applies before compression. */
function unfilter(raw, stride, channels) {
  const rows = raw.length / (stride + 1);
  const bytes = Buffer.alloc(rows * stride);
  for (let row = 0; row < rows; row++) {
    const source = row * (stride + 1);
    const target = row * stride;
    const predict = PREDICTORS[raw[source]];
    for (let index = 0; index < stride; index++) {
      const left = index >= channels ? bytes[target + index - channels] : 0;
      const up = row ? bytes[target + index - stride] : 0;
      const upLeft = row && index >= channels ? bytes[target + index - stride - channels] : 0;
      bytes[target + index] = raw[source + 1 + index] + predict(left, up, upLeft);
    }
  }
  return bytes;
}

/** Returns the picture as RGB bytes. */
export function decodePng(file) {
  let header;
  const compressed = [];
  for (const { type, data } of readChunks(file)) {
    if (type === 'IHDR') header = data;
    if (type === 'IDAT') compressed.push(data);
  }
  const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  const channels = CHANNELS_BY_COLOR_TYPE[header[9]];
  if (header[8] !== 8 || !channels || header[12]) throw new Error('Unsupported PNG format');
  const bytes = unfilter(inflateSync(Buffer.concat(compressed)), width * channels, channels);
  if (channels === 3) return { width, height, rgb: bytes };

  const rgb = Buffer.alloc(width * height * 3);
  for (let pixel = 0; pixel < width * height; pixel++) bytes.copy(rgb, pixel * 3, pixel * 4, pixel * 4 + 3);
  return { width, height, rgb };
}

function chunk(type, data) {
  const content = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const result = Buffer.alloc(content.length + 8);
  result.writeUInt32BE(data.length, 0);
  content.copy(result, 4);
  result.writeUInt32BE(crc32(content), content.length + 4);
  return result;
}

export function encodePng({ width, height, rgb }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let row = 0; row < height; row++) rgb.copy(raw, row * (stride + 1) + 1, row * stride, (row + 1) * stride);
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
}
