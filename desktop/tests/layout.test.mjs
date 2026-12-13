import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

globalThis.window = { chrome: { webview: { addEventListener() {} } } };
globalThis.location = { search: '' };
const bundle = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/editor.ts', import.meta.url))],
  bundle: true,
  write: false,
  format: 'esm',
}).outputFiles[0].contents;
const { build, recoverLayout, assignMedia, ready } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle).toString('base64')
);
const ref = {
  name: 'Happy birthday',
  duration: 25,
  ratio: 9 / 16,
  slots: 4,
  scenes: [
    { start: 0, duration: 24.8 },
    { start: 24.8, duration: 0.2 },
  ],
  layout: {
    end: 24.8,
    polys: Array.from({ length: 4 }, (_, i) => [
      [0, i / 4],
      [1, i / 4],
      [1, (i + 1) / 4],
      [0, (i + 1) / 4],
    ]),
  },
};

test('one selected photo replaces only its region and allows a partial preview', () => {
  const doc = build({ ...ref });
  assert.equal(ready(doc), false);
  const next = assignMedia(doc, [{ hash: 'third' }], 2);
  assert.equal(ready(next), true);
  assert.deepEqual(
    next.clips.map((c) => c.src),
    ['', '', 'third', ''],
  );
  assert.ok(
    next.clips.every(
      (c, i) => c.start === 0 && c.duration === 25 && c.layer === i && c.poly === ref.layout.polys[i],
    ),
  );
  assert.equal(next.clips[0], doc.clips[0]);
  next.clips[0].locked = true;
  const more = assignMedia(next, [{ hash: 'one' }, { hash: 'two' }, { hash: 'three' }]);
  assert.deepEqual(
    more.clips.map((c) => c.src),
    ['', 'one', 'third', 'two'],
  );
  assert.equal(more.library.length, 4);
  assert.equal(assignMedia(more, [{ hash: 'two' }], 0).clips[0].src, '');
});

test('recovering sequential edits preserves the old project and separates duplicate fills', () => {
  const old = build({ ...ref, layout: null });
  old.ref.layout = ref.layout;
  old.library = [{ hash: 'a' }, { hash: 'b' }];
  old.clips.forEach((c, i) => (c.src = i === 1 ? 'b' : 'a'));
  const copy = recoverLayout(old);
  assert.notEqual(copy.id, old.id);
  assert.equal(copy.backdrop, true);
  assert.deepEqual(
    copy.clips.map((c) => c.src),
    ['a', 'b', '', ''],
  );
  assert.ok(old.clips[3].start > 0 && !old.clips[3].poly);
  assert.equal(copy.preview, null);
});
