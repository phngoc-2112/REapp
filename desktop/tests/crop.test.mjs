import test from 'node:test';
import assert from 'node:assert/strict';
import { cropGeometry } from '../src/crop.ts';

const media = { w: 1200, h: 600, track: [{ x: 0.8, y: 0.35 }] };
const tile = {
  poly: [
    [0, 0],
    [0.5, 0],
    [0.5, 0.4],
    [0, 0.5],
  ],
};
const geometry = (patch = {}) => cropGeometry({ ...tile, ...patch }, media, 800, 800);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);

test('diagonal tile covers its bounding box and cannot be dragged past an edge', () => {
  const g = geometry();
  assert.deepEqual([g.w, g.h, g.iw, g.ih], [400, 400, 800, 400]);
  assert.deepEqual(g.pan(1200, 20), { zoom: 1, x: -0.25, y: 0 });
  assert.deepEqual(g.pan(-1200, -20), { zoom: 1, x: 0.25, y: 0 });
  assert.equal(g.scale(6).zoom, 5);
  assert.equal(g.scale(0).zoom, 1);
});

test('pointer zoom keeps the source point under the cursor', () => {
  const g = geometry();
  const z = geometry(g.scale(2.5, 320, 90));
  near((320 - g.cx - g.imageX) / g.iw, (320 - z.cx - z.imageX) / z.iw);
  near((90 - g.cy - g.imageY) / g.ih, (90 - z.cy - z.imageY) / z.ih);
});

test('pan starts from the visible subject position even when focus is clamped', () => {
  const c = { track: true };
  const g = geometry(c);
  const moved = geometry({ ...c, ...g.pan(16, 0) });
  near(moved.imageX - g.imageX, 16);
  near(moved.imageY, g.imageY);
});

test('mirrored and rotated photos follow screen direction', () => {
  near(geometry({ mirror: true, zoom: 2 }).pan(80, 0).x, 0.05);
  near(geometry({ rotation: 90, zoom: 2 }).pan(80, 0).y, -0.1);
});
