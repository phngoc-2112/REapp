import { unit, bounds, cut, area, clamp } from '../public/geometry.js';

// Score sharp changes that continue along a line. Compare with nearby texture
// so forests, lettering and compression noise do not dominate the score.
function gradients(frames, w, h, axis) {
  const stride = axis ? w : 1,
    size = w * h,
    raw = new Float32Array(size),
    out = new Float32Array(size);
  for (const data of frames) {
    for (let i = stride; i < size - stride; i++) {
      const a = (i - stride) * 3,
        b = (i + stride) * 3;
      const contrast =
        (Math.abs(data[a] - data[b]) +
          Math.abs(data[a + 1] - data[b + 1]) +
          Math.abs(data[a + 2] - data[b + 2])) /
        3;
      raw[i] += Math.min(1, contrast / 52) / frames.length;
    }
  }
  for (let i = stride * 5; i < size - stride * 5; i++) {
    const bg = (raw[i - 4 * stride] + raw[i - 3 * stride] + raw[i + 3 * stride] + raw[i + 4 * stride]) * 0.25;
    out[i] = raw[i] - 0.78 * bg;
  }
  return out;
}

function candidate(poly, maps, w, h) {
  const box = bounds(poly),
    total = area(poly);
  let best = { score: -1 };
  for (let axis = 0; axis < 2; axis++) {
    const map = maps[axis],
      u = 1 - axis,
      W = axis ? w : h,
      H = axis ? h : w;
    const L = Math.ceil(box[u] * W) + 2,
      R = Math.floor(box[u + 2] * W) - 2;
    const low = Math.ceil(box[axis] * H),
      high = Math.floor(box[axis + 2] * H);
    if (R - L < 15 || high - low < 24) continue;
    const columns = [];
    for (let x = L; x < R; x += 2) {
      let from = H,
        to = 0;
      for (let j = 0; j < poly.length; j++) {
        const p = poly[j],
          q = poly[(j + 1) % poly.length];
        if (p[u] * W <= x === q[u] * W <= x) continue;
        const y = H * (p[axis] + ((q[axis] - p[axis]) * (x / W - p[u])) / (q[u] - p[u]));
        from = Math.min(from, y);
        to = Math.max(to, y);
      }
      columns.push({ x, from: from + 4, to: to - 4 });
    }
    const span = R - L,
      maxTilt = Math.min(high - low - 12, Math.round(span * 0.7));
    for (let tilt = -maxTilt; tilt <= maxTilt; tilt++) {
      const m = tilt / span;
      for (let center = low + 9; center <= high - 9; center++) {
        const intercept = center - (m * (L + R)) / 2;
        let sum = 0,
          used = 0;
        for (const { x, from, to } of columns) {
          const y = Math.round(m * x + intercept);
          if (y < from || y > to) continue;
          const k = axis ? y * w + x : x * w + y;
          sum += map[k];
          used++;
        }
        if (used < columns.length * 0.6) continue;
        const score = (sum / columns.length) * Math.pow(span / 215, 0.24) * (tilt === 0 ? 1.055 : 1);
        if (score <= best.score) continue;
        const start = intercept / H,
          end = (intercept + m * W) / H;
        const parts = cut(poly, axis, start, end);
        if (parts.some((p) => area(p) < Math.max(0.012, total * 0.125))) continue;
        best = { parts, score, axis, start, end };
      }
    }
  }
  return best;
}

export function analyzeLines(frames, w, h, count) {
  const maps = [0, 1].map((axis) => gradients(frames, w, h, axis));
  const parts = [{ poly: unit() }],
    scores = [],
    lines = [];
  while (parts.length < Math.min(count, 12)) {
    for (const part of parts) part.next ??= candidate(part.poly, maps, w, h);
    const top = parts.reduce((a, b) => (a.next.score > b.next.score ? a : b));
    if (top.next.score < 0.2) break;
    scores.push(+top.next.score.toFixed(3));
    const { axis, start, end } = top.next;
    lines.push({ index: parts.indexOf(top), axis, start, end });
    parts.splice(parts.indexOf(top), 1, ...top.next.parts.map((poly) => ({ poly })));
  }
  return { polys: parts.map(({ poly }) => poly), scores, lines };
}
export function sceneChanges(frames, fps) {
  const diffs = [];
  for (let i = 1; i < frames.length; i++) {
    let value = 0,
      count = 0;
    for (let k = 0; k < frames[i].length; k += 39) {
      value += Math.abs(frames[i][k] - frames[i - 1][k]);
      count++;
    }
    diffs.push({ time: i / fps, value: value / count });
  }
  const median = diffs.map((d) => d.value).sort((a, b) => a - b)[Math.floor(diffs.length / 2)] || 0;
  return diffs
    .filter(
      (d, i) =>
        d.value > Math.max(17, median * 1.8) &&
        d.value >= (diffs[i - 1]?.value || 0) &&
        d.value > (diffs[i + 1]?.value || 0),
    )
    .sort((a, b) => b.value - a.value)
    .slice(0, 60);
}
export function analyze(frames, w, h, count, duration, fps, features = []) {
  const changes = sceneChanges(frames, fps);
  const samples = [0.11, 0.42, 0.77].map((t) => frames[Math.floor(frames.length * t)]);
  const hint = features.some((s) => /mask|pip|collage/i.test(s));
  const run = (count !== 1 || hint) && (!changes.length || hint || changes.length < Math.max(2, count / 2));
  const { polys, scores, lines } = run
    ? analyzeLines(samples, w, h, count || 9)
    : { polys: [unit()], scores: [], lines: [] };
  const n = clamp(count || Math.max(changes.length + 1, polys.length), 1, 60);
  const collage =
    n > 1 && n <= 12 && ((polys.length === n && scores.at(-1) > 0.28) || (hint && changes.length === 0));
  return { count: n, duration, changes, polys, scores, lines, mode: collage ? 'collage' : 'sequence' };
}
