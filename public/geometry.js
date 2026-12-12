export const unit = () => [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
export const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
export function bounds(poly) {
  const xs = poly.map((p) => p[0]),
    ys = poly.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
export function cut(poly, axis, start, end) {
  const d = (p) => p[axis] - start - (end - start) * p[1 - axis];
  const a = [],
    b = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      u = d(p),
      v = d(q);
    if (u <= 0) a.push(p);
    if (u >= 0) b.push(p);
    if (u * v < 0) {
      const t = u / (u - v),
        point = p.map((x, j) => x + t * (q[j] - x));
      a.push(point);
      b.push(point);
    }
  }
  return [a, b];
}
export function splitGrid(n, ratio) {
  const rows = Math.max(1, Math.min(n, Math.round(Math.sqrt(n / ratio)))),
    out = [];
  for (let i = 0; i < rows; i++) {
    const count = Math.floor(n / rows) + (i < n % rows ? 1 : 0);
    for (let j = 0; j < count; j++)
      out.push([
        [j / count, i / rows],
        [(j + 1) / count, i / rows],
        [(j + 1) / count, (i + 1) / rows],
        [j / count, (i + 1) / rows],
      ]);
  }
  return out;
}
export function area(poly) {
  return (
    Math.abs(
      poly.reduce((sum, p, i) => {
        const q = poly[(i + 1) % poly.length];
        return sum + p[0] * q[1] - q[0] * p[1];
      }, 0),
    ) / 2
  );
}
export function scenes(count, duration, changes) {
  const points = [0, duration],
    gap = Math.min(0.32, (duration / count) * 0.6);
  for (const { time } of changes) {
    if (points.length > count) break;
    if (points.every((p) => Math.abs(time - p) >= gap)) points.push(time);
  }
  if (points.length === 2) return Array.from({ length: count }, (_, i) => (duration * (i + 1)) / count);
  points.sort((a, b) => a - b);
  // Subdivide the widest interval when the preview has fewer cuts than slots.
  while (points.length <= count) {
    let w = 1;
    for (let i = 2; i < points.length; i++) if (points[i] - points[i - 1] > points[w] - points[w - 1]) w = i;
    points.splice(w, 0, (points[w - 1] + points[w]) / 2);
  }
  return points.slice(1);
}
