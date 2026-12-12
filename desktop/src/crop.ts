import type { Clip, Item } from './editor';
import { bounds, clamp, unit } from '../../public/geometry.js';

// Match render.rectangle and render.tile before animation and effects.
export function cropGeometry(c: Clip, media: Item, width: number, height: number) {
  const points = (c.poly || unit()).map(([x, y]: number[]) => [
    Math.round(clamp(x) * width),
    Math.round(clamp(y) * height),
  ]);
  const [left, top, right, bottom] = bounds(points);
  const w = Math.max(1, right - left),
    h = Math.max(1, bottom - top);
  const cx = left + w / 2,
    cy = top + h / 2;
  const focus = c.track ? media.track?.[0] : undefined;
  const baseX = focus?.x ?? 0.5,
    baseY = focus?.y ?? 0.5;
  const zoom = clamp(c.zoom ?? 1, 1, 5);
  const cover = Math.max(w / media.w, h / media.h);
  const iw = media.w * cover * zoom,
    ih = media.h * cover * zoom;
  const limit = (v: number, fraction: number) => clamp(v, fraction / 2, 1 - fraction / 2);
  const x = limit(baseX + (c.x ?? 0), w / iw),
    y = limit(baseY + (c.y ?? 0), h / ih);
  const angle = ((c.rotation || 0) * Math.PI) / 180;
  // Invert the renderer's horizontal flip and rotation for pointer deltas.
  function local(dx: number, dy: number) {
    if (c.mirror) dx = -dx;
    return [
      (dx * Math.cos(angle) - dy * Math.sin(angle)) / iw,
      (dx * Math.sin(angle) + dy * Math.cos(angle)) / ih,
    ];
  }
  function position(u: number, v: number, z: number) {
    return {
      zoom: z,
      x: limit(u, w / (media.w * cover * z)) - baseX,
      y: limit(v, h / (media.h * cover * z)) - baseY,
    };
  }
  return {
    points,
    cx,
    cy,
    w,
    h,
    zoom,
    iw,
    ih,
    imageX: -x * iw,
    imageY: -y * ih,
    pan(dx: number, dy: number) {
      const [u, v] = local(dx, dy);
      return position(x - u, y - v, zoom);
    },
    scale(value: number, px = cx, py = cy) {
      const z = clamp(value, 1, 5);
      const [u, v] = local(px - cx, py - cy);
      return position(x + u * (1 - zoom / z), y + v * (1 - zoom / z), z);
    },
  };
}
