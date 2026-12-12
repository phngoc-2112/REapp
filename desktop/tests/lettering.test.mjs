import test from 'node:test';
import assert from 'node:assert/strict';
import { isolateInk } from '../src/lettering.ts';

test('white ink keeps thin strokes and ignores a smooth midtone', () => {
  const data = new Uint8ClampedArray(7 * 7 * 4).fill(90);
  data.fill(194, 4 * 24, 4 * 25);
  assert.equal(isolateInk({ data, width: 7, height: 7 }, '#ffffff', 95), 1);
  assert.equal(data[4 * 24], 255);
  assert.equal(data[0], 0);
});

test('dark ink produces a white mask on a black background', () => {
  const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
  assert.equal(isolateInk({ data, width: 2, height: 1 }, '#000000', 95), 1);
  assert.deepEqual([...data], [255, 255, 255, 255, 0, 0, 0, 255]);
});
