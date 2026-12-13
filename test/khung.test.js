import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { analyze, sceneChanges } from '../lib/detect.js';
import { parsePage, safeURL } from '../lib/source.js';
import { area, scenes, splitGrid } from '../public/geometry.js';
import { render } from '../lib/media.js';

test('Resolve public template data without taking a recommended video', () => {
  const detail = {
    videoUrl: 'https://v1.capcutvod.com/main',
    templateDuration: 13969,
    segmentAmount: 5,
    title: ' 5 pics ',
    author: { name: 'Fik.' },
  };
  const html =
    '<script id="__MODERN_ROUTER_DATA__">' +
    JSON.stringify({
      loaderData: { $: { recommendList: [{ videoUrl: 'other' }], templateDetail: detail } },
    }) +
    '</script>';
  const result = parsePage(html);
  assert.equal(result.count, 5);
  assert.equal(result.title, '5 pics');
  assert.equal(result.duration, 13.969);
  assert.equal(result.video, detail.videoUrl);
  assert.equal(
    parsePage('<meta property="og:video:url" content="https://v.capcutvod.com/a?b=1&amp;c=2">').video,
    'https://v.capcutvod.com/a?b=1&c=2',
  );
  assert.throws(() => parsePage('<html>no public video</html>'));
});
test('Resolve only the requested public TikTok video and validate its CDN', () => {
  const page = safeURL(
    'https://www.tiktok.com/@_example.98_/video/1234567890123456789?is_from_webapp=1&sender_device=pc',
  );
  const stream = 'https://v16-webapp-prime.tiktok.com/video/x?x=1&y=2';
  const item = {
    id: '1234567890123456789',
    desc: 'Video mẫu',
    video: { playAddr: stream, width: 576, height: 1024, duration: 21 },
  };
  const parse = () =>
    parsePage(
      '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">' +
        JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: item } } } }) +
        '</script>',
      page,
    );
  assert.equal(parse().video, stream);
  assert.equal(parse().duration, 21);
  assert.equal(parse().count, 0);
  assert.throws(() => safeURL(page, true));
  assert.throws(() => safeURL('https://vt.tiktok.com.example.org/'));
  item.privateItem = true;
  assert.throws(parse);
  item.privateItem = false;
  item.video.playAddr = 'https://v16.tiktok.com.badhost.test/x';
  assert.throws(parse);
  item.video.playAddr = stream;
  item.id = '123';
  assert.throws(parse);
});
test('Restrict downloads to HTTPS and known hosts', () => {
  assert.equal(safeURL('https://www.capcut.com/tv2/example/').hostname, 'www.capcut.com');
  assert.equal(safeURL('https://v16-vod.capcutvod.com/video/', true).pathname, '/video/');
  for (const url of [
    'https://localhost/',
    'http://www.capcut.com/',
    'https://capcut.com.example.org/',
    'https://capcut.com@localhost/',
    'file:///example',
    'https://www.capcut.com:4430/',
  ])
    assert.throws(() => safeURL(url));
});
test('Recover five regions divided by two oblique seams without a template identifier', () => {
  const w = 144,
    h = 256,
    frame = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h;
      const level =
        v < 0.28 + 0.13 * u ? (u < 0.43 ? 12 : 100) : v > 0.73 - 0.1 * u ? (u < 0.56 ? 90 : 16) : 230;
      frame.fill(level, (y * w + x) * 3, (y * w + x + 1) * 3);
    }
  const r = analyze([frame, frame], w, h, 5, 14, 4);
  assert.equal(r.mode, 'collage');
  assert.equal(r.polys.length, 5);
  assert.equal(r.lines.length, 4);
  assert.ok(Math.abs(r.polys.reduce((n, p) => n + area(p), 0) - 1) < 1e-6);
  assert.ok(r.lines.some((l) => l.axis === 1 && Math.abs(l.end - l.start - 0.13) < 0.02));
  assert.ok(r.lines.some((l) => l.axis === 1 && Math.abs(l.end - l.start + 0.1) < 0.02));
});
test('Timed scenes follow frame differences and fill missing boundaries', () => {
  const frames = [0, 0, 0, 255, 255, 255, 30, 30, 30, 30].map((n) => Buffer.alloc(300, n));
  const changes = sceneChanges(frames, 2);
  assert.deepEqual(scenes(3, 5, changes), [1.5, 3, 5]);
  assert.deepEqual(scenes(4, 8, []), [2, 4, 6, 8]);
  assert.equal(scenes(7, 10, changes).length, 7);
  for (let count = 1; count <= 60; count++) {
    const parts = splitGrid(count, 9 / 16);
    assert.equal(parts.length, count);
    assert.ok(Math.abs(parts.reduce((s, p) => s + area(p), 0) - 1) < 1e-6);
  }
});
test('Export two distinct frames in order, to the expected total duration', async () => {
  const form = new FormData();
  form.append('times', '[0.4,0.6]');
  for (const color of ['red', 'blue']) {
    const jpeg = execFileSync(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=' + color + ':size=160x288',
      '-frames:v',
      '1',
      '-f',
      'mjpeg',
      'pipe:1',
    ]);
    form.append('frame', new Blob([jpeg]), color + '.jpg');
  }
  const file = await render(form),
    dir = await mkdtemp(join(tmpdir(), 'khung-test-'));
  try {
    await writeFile(join(dir, 'check.mp4'), file);
    const video = execFileSync(ffmpeg, [
      '-v',
      'error',
      '-i',
      join(dir, 'check.mp4'),
      '-vf',
      'scale=1:1',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      'pipe:1',
    ]);
    assert.equal(video.length, 90);
    assert.ok(video[0] > 200 && video[2] < 50);
    assert.ok(video[11 * 3] > 200 && video[12 * 3 + 2] > 200);
    assert.ok(video.at(-1) > 200 && video.at(-3) < 50);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
