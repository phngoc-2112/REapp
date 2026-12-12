import { uid } from './bridge';
import { analyzeLines } from '../../lib/detect.js';
import { scenes, splitGrid } from '../../public/geometry.js';
export type T = (vi: string, en: string) => string;
export type Item = Record<string, any>;
export type Clip = Item & {
  id: string;
  start: number;
  duration: number;
  layer: number;
  src: string;
  fx: Item[];
  keys: Item[];
};
export type Doc = Item & {
  id: string;
  name: string;
  ref: Item;
  clips: Clip[];
  library: Item[];
  output: Item;
};
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + (n % 60).toFixed(2).padStart(5, '0');
export const duration = (d: Doc) => Math.max(0.1, ...d.clips.map((c) => c.start + c.duration));
export const nice = (s: string) => s.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
export const defaults = () => ({ ratio: '9:16', size: 1080, fps: 30, codec: 'h264', bitrate: 12, gpu: true });
export const preset = (id: string, duration: number, extra: Item = {}) => ({
  id,
  start: 0,
  end: duration,
  strength: 0.55,
  direction: 0,
  ease: 'smooth',
  blend: 'normal',
  layer: 0,
  keys: ['zoom', 'pan', 'spin', 'zoom3d'].includes(id)
    ? [
        [0, 0],
        [1, 1],
      ]
    : id === 'zoomOut'
      ? [
          [0, 1],
          [1, 0],
        ]
      : ['black', 'flash', 'white'].includes(id)
        ? [
            [0, 0],
            [0.5, 1],
            [1, 0],
          ]
        : [
            [0, 1],
            [1, 1],
          ],
  ...extra,
});
export function build(ref: Item): Doc {
  let polys: number[][][] = [];
  if (ref.samples?.length && ref.slots !== 1) {
    const sources = ref.samples.map((s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
    const detection = analyzeLines(sources, ref.sw, ref.sh, ref.slots || 8);
    if (
      detection.polys.length > 1 &&
      detection.scores.every((x: number) => x > 0.31) &&
      (!ref.slots || ref.slots === detection.polys.length)
    )
      polys = detection.polys;
    else if (ref.slots > 1 && ref.slots <= 12) {
      polys = splitGrid(ref.slots, ref.ratio);
      ref.grid = true;
    }
  }
  delete ref.samples;
  let sections = ref.scenes;
  if (!polys.length && ref.slots > 1 && ref.slots !== sections.length && ref.slots <= 120) {
    const ends = scenes(
      ref.slots,
      ref.duration,
      sections.slice(1).map((s: Item) => ({ time: s.start })),
    );
    sections = ends.map((end: number, i: number) => {
      const start = ends[i - 1] || 0;
      const scene = ref.scenes.findLast((s: Item) => s.start <= start) || ref.scenes[0];
      return { ...scene, start, duration: end - start };
    });
  }
  const clips = (polys.length ? polys.map(() => ref.scenes[0]) : sections).map((s: Item, i: number) => ({
    id: uid(),
    start: s.start,
    duration: s.duration,
    src: '',
    layer: polys.length ? i : 0,
    poly: polys[i],
    locked: false,
    offset: 0,
    speed: 1,
    zoom: 1,
    x: 0,
    y: 0,
    rotation: 0,
    grade: 0.25,
    track: true,
    keys: s.keys || [],
    useKeys: s.motion > 0.012 && s.motion < 0.5,
    color: s.color,
    motion: s.motion,
    transition: s.transition,
    fx: (s.signals || [])
      .slice(0, 16)
      .map((f: Item, j: number) => preset(f.id, s.duration, { ...f, layer: j })),
  }));
  return {
    id: uid(),
    name: ref.name.replace(/\.[a-z0-9]{2,5}$/i, ''),
    ref,
    clips,
    library: [],
    output: {
      ...defaults(),
      ratio: ref.ratio > 1.2 ? '16:9' : ref.ratio > 0.93 ? '1:1' : ref.ratio > 0.7 ? '4:5' : '9:16',
    },
    volume: 1,
    fade: 0,
    original: !!ref.audio,
  };
}
export function style(doc: Doc) {
  return {
    ...doc,
    id: uid(),
    ref: { ...doc.ref, path: '', proxy: '', thumb: '', audio: null },
    original: false,
    library: [],
    music: '',
    song: null,
    preview: null,
    clips: doc.clips.map((c) => ({ ...c, src: '', locked: false, offset: 0 })),
  };
}
export function snap(doc: Doc, beats: number[]) {
  const clips = structuredClone(doc.clips);
  const order = clips.filter((c) => c.layer === 0).sort((a, b) => a.start - b.start);
  for (let i = 1; i < order.length; i++) {
    const prev = order[i - 1],
      cur = order[i];
    if (prev.locked || cur.locked || !beats.length) continue;
    const b = beats.reduce((a, v) => (Math.abs(v - cur.start) < Math.abs(a - cur.start) ? v : a));
    if (b > prev.start + 0.08 && b < cur.start + cur.duration - 0.08 && Math.abs(b - cur.start) < 0.4) {
      prev.duration = b - prev.start;
      cur.duration += cur.start - b;
      cur.start = b;
    }
  }
  return { ...doc, clips };
}
