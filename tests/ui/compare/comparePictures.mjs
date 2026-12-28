import { decodePng, encodePng } from './png.mjs';

const GAP = 8;

function samePixel(before, after, x, y) {
  if (x >= before.width || y >= before.height || x >= after.width || y >= after.height) return false;
  const first = (y * before.width + x) * 3;
  const second = (y * after.width + x) * 3;
  return before.rgb[first] === after.rgb[second]
    && before.rgb[first + 1] === after.rgb[second + 1]
    && before.rgb[first + 2] === after.rgb[second + 2];
}

/** Compares two PNG files pixel by pixel. Returns undefined when they show the same picture. */
export function comparePictures(beforeFile, afterFile) {
  if (beforeFile.equals(afterFile)) return undefined;
  const [before, after] = [decodePng(beforeFile), decodePng(afterFile)];
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  const box = { left: width, top: height, right: -1, bottom: -1 };
  const changed = Buffer.alloc(width * height);
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (samePixel(before, after, x, y)) continue;
      changed[y * width + x] = 1;
      count += 1;
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
  }
  return count ? { count, share: count / changed.length, box, before, after, changed, width, height } : undefined;
}

/** A PNG with before, after and the changed pixels in red, side by side. */
export function drawSideBySide({ before, after, changed, width, height }) {
  const total = { width: width * 3 + GAP * 2, height, rgb: Buffer.alloc((width * 3 + GAP * 2) * height * 3, 0x80) };
  const copyRows = (picture, left) => {
    for (let y = 0; y < picture.height; y++) {
      picture.rgb.copy(total.rgb, (y * total.width + left) * 3, y * picture.width * 3, (y + 1) * picture.width * 3);
    }
  };
  copyRows(before, 0);
  copyRows(after, width + GAP);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const target = (y * total.width + (width + GAP) * 2 + x) * 3;
      const isChanged = changed[y * width + x] === 1;
      const inside = x < after.width && y < after.height;
      const shade = inside ? after.rgb[(y * after.width + x) * 3 + 1] >> 2 : 0;
      total.rgb.set(isChanged ? [255, 48, 48] : [shade, shade, shade], target);
    }
  }
  return encodePng(total);
}
