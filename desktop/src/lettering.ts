import { clamp } from '../../public/geometry.js';

// Keep solid ink and thin contrasting strokes, suppress smooth background highlights.
export function isolateInk({ data, width, height }: ImageData, color: string, tolerance: number) {
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const stride = width + 1;
  const sums = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const d = Math.max(
        Math.abs(data[i] - rgb[0]),
        Math.abs(data[i + 1] - rgb[1]),
        Math.abs(data[i + 2] - rgb[2]),
      );
      data[i] = d;
      row += d;
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row;
    }
  }
  let count = 0;
  for (let y = 0; y < height; y++) {
    const top = Math.max(y - 2, 0),
      bottom = Math.min(y + 3, height);
    for (let x = 0; x < width; x++) {
      const left = Math.max(x - 2, 0),
        right = Math.min(x + 3, width);
      const sum =
        sums[bottom * stride + right] -
        sums[bottom * stride + left] -
        sums[top * stride + right] +
        sums[top * stride + left];
      const i = (y * width + x) * 4;
      const distance = data[i];
      const contrast = sum / ((right - left) * (bottom - top)) - distance;
      const strength = Math.max(tolerance * 0.54 - distance, Math.min(tolerance - distance, contrast - 18));
      const alpha = 255 * clamp(strength / Math.min(28, tolerance / 2));
      data[i] = data[i + 1] = data[i + 2] = alpha;
      if (alpha > 64) count++;
    }
  }
  return count;
}
