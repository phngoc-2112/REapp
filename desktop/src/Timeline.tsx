import React, { useState, useRef } from 'react';
import { Film, AudioLines, WandSparkles, Type, Diamond, Minus, Plus, Scissors, Layers3 } from 'lucide-react';
import { Doc, Clip, T, duration, clock } from './editor';
import { cache, uid } from './bridge';
export function Timeline({
  doc,
  sel,
  select,
  time,
  seek,
  change,
  t,
}: {
  doc: Doc;
  sel: number;
  select: (n: number) => void;
  time: number;
  seek: (v: number) => void;
  change: (d: Doc) => void;
  t: T;
}) {
  const [zoom, setZoom] = useState(1),
    body = useRef<HTMLDivElement>(null);
  const [moving, move] = useState<null | { id: string; start: number; duration: number }>(null);
  const total = duration(doc),
    pct = (v: number) => (100 * v) / total + '%',
    layers = [...new Set(doc.clips.map((c) => c.layer || 0))].sort((a, b) => b - a);
  const audio = doc.song || doc.ref;
  function drag(e: React.PointerEvent, i: number, resize = false) {
    e.stopPropagation();
    const clip = doc.clips[i];
    select(i);
    if (clip.locked) return;
    const origin = e.clientX,
      width = body.current!.clientWidth;
    let value = { id: clip.id, start: clip.start, duration: clip.duration };
    const f = (ev: PointerEvent) => {
      const delta = ((ev.clientX - origin) * total) / width;
      value = {
        id: clip.id,
        start: resize ? clip.start : Math.max(0, clip.start + delta),
        duration: resize ? Math.max(0.08, clip.duration + delta) : clip.duration,
      };
      move(value);
    };
    const up = () => {
      window.removeEventListener('pointermove', f);
      move(null);
      if (value.start !== clip.start || value.duration !== clip.duration)
        change({ ...doc, clips: doc.clips.map((c, j) => (j === i ? { ...c, ...value } : c)) });
    };
    window.addEventListener('pointermove', f);
    window.addEventListener('pointerup', up, { once: true });
  }
  const split = () => {
    const clips = [...doc.clips],
      c = clips[sel],
      cut = time - c.start;
    if (!c || c.locked || cut <= 0.05 || cut >= c.duration - 0.05) return;
    const right = {
      ...c,
      id: uid(),
      start: time,
      duration: c.duration - cut,
      offset: (c.offset || 0) + cut * (c.speed || 1),
      fx: c.fx
        .filter((f) => f.end > cut)
        .map((f) => ({ ...f, start: Math.max(0, f.start - cut), end: f.end - cut })),
      keys: c.keys.filter((k) => k.t >= cut).map((k) => ({ ...k, t: k.t - cut })),
    };
    clips.splice(
      sel,
      1,
      {
        ...c,
        duration: cut,
        transition: 'cut',
        fx: c.fx.filter((f) => f.start < cut).map((f) => ({ ...f, end: Math.min(cut, f.end) })),
      },
      right,
    );
    change({ ...doc, clips });
  };
  const active = doc.clips[sel];
  const waveform: number[] = audio.wave || [];
  return (
    <div className="timeline">
      <div className="timelinebar flex items-center gap-3">
        <b>Timeline</b>
        <span className="dim">{doc.clips.length} clips</span>
        <button
          className="quiet"
          disabled={
            !active ||
            active.locked ||
            time <= active.start + 0.05 ||
            time >= active.start + active.duration - 0.05
          }
          onClick={split}
        >
          <Scissors />
          {t('Tách', 'Split')}
        </button>
        <span className="grow" />
        <code>
          {clock(time)} / {clock(total)}
        </code>
        <button disabled={zoom <= 1} onClick={() => setZoom(Math.max(1, zoom - 0.5))}>
          <Minus />
        </button>
        <button onClick={() => setZoom(1)}>{zoom}×</button>
        <button disabled={zoom >= 12} onClick={() => setZoom(zoom + 0.5)}>
          <Plus />
        </button>
      </div>
      <div className="trackscroll">
        <div className="trackgrid" style={{ width: 'calc(' + zoom * 100 + '% - ' + (zoom - 1) * 94 + 'px)' }}>
          <div className="labels">
            <div className="ticks" />
            {layers.map((l) => (
              <div className="vrow" key={l}>
                <Film /> V{l + 1}
              </div>
            ))}
            <div>
              <WandSparkles />
              FX
            </div>
            <div>
              <Type />
              {t('Chữ', 'Text')}
            </div>
            <div>
              <Diamond />
              Keys
            </div>
            <div className="arow">
              <AudioLines />
              A1
            </div>
          </div>
          <div
            className="tracks"
            ref={body}
            onPointerDown={(e) => {
              const r = body.current!.getBoundingClientRect();
              seek(Math.max(0, Math.min(total, ((e.clientX - r.left) / r.width) * total)));
            }}
          >
            <div className="ticks">
              {Array.from({ length: Math.ceil(9 * zoom) }, (_, i) => (
                <span key={i} style={{ left: (100 * i) / (9 * zoom) + '%' }}>
                  {((i * total) / (9 * zoom)).toFixed(1)}s
                </span>
              ))}
            </div>
            {layers.map((l) => (
              <div className="track vrow" key={l}>
                {doc.clips.map((clip, i) => {
                  if ((clip.layer || 0) !== l) return null;
                  const c = moving?.id === clip.id ? { ...clip, ...moving } : clip;
                  const m = doc.library.find((x) => x.hash === c.src);
                  return (
                    <div
                      key={c.id}
                      className={'block ' + (sel === i ? 'chosen' : '')}
                      style={{
                        left: pct(c.start),
                        width: pct(c.duration),
                        backgroundImage: m
                          ? 'linear-gradient(90deg,#192e39a6,#17233780),url("' + cache(m.thumb) + '")'
                          : undefined,
                      }}
                      onPointerDown={(e) => drag(e, i)}
                    >
                      <span>
                        {c.locked ? '● ' : ''}
                        {i + 1} · {c.duration.toFixed(2)}s {c.transition !== 'cut' ? c.transition : ''}
                      </span>
                      <em onPointerDown={(e) => drag(e, i, true)} />
                    </div>
                  );
                })}
              </div>
            ))}
            <div className="track">
              {doc.clips.map((c, i) =>
                c.fx.map((f, j) => (
                  <div
                    className="stripe fx"
                    key={c.id + j}
                    onClick={() => select(i)}
                    style={{
                      left: pct(c.start + f.start),
                      width: pct(Math.max(0.04, Math.min(c.duration, f.end) - f.start)),
                    }}
                  >
                    {f.id}
                  </div>
                )),
              )}
            </div>
            <div className="track">
              {doc.clips.map(
                (c, i) =>
                  c.text && (
                    <div
                      className="stripe text"
                      key={c.id}
                      onClick={() => select(i)}
                      style={{
                        left: pct(c.start + (c.textStart || 0)),
                        width: pct((c.textEnd ?? c.duration) - (c.textStart || 0)),
                      }}
                    >
                      {c.text}
                    </div>
                  ),
              )}
              {doc.titles?.map((cue: any, i: number) => (
                <div
                  key={'title' + i}
                  className="stripe text"
                  style={{ left: pct(cue.start), width: pct(cue.end - cue.start) }}
                >
                  {cue.text || t('Chữ mẫu', 'Reference title') + ' ' + (i + 1)}
                </div>
              ))}
              {doc.captions?.map((cue: any, i: number) => (
                <div
                  key={i}
                  className="stripe text"
                  style={{ left: pct(cue.start), width: pct(cue.end - cue.start) }}
                >
                  {cue.text}
                </div>
              ))}
            </div>
            <div className="track">
              {doc.clips.map(
                (c) =>
                  c.useKeys &&
                  c.keys.map(
                    (k, j) =>
                      k.t <= c.duration && (
                        <i className="key" key={c.id + j} style={{ left: pct(c.start + k.t) }} />
                      ),
                  ),
              )}
            </div>
            <div className="track arow">
              {(doc.music || doc.original) && (
                <svg viewBox="0 0 400 40" preserveAspectRatio="none" className="wave">
                  {waveform.map((v, i) => (
                    <path
                      stroke="#69d6c5"
                      strokeWidth=".8"
                      key={i}
                      d={'M' + i + ' ' + (20 - 19 * v) + 'v' + 38 * v}
                    />
                  ))}
                  {audio.beats?.map((b: number, i: number) => (
                    <path
                      stroke="#ffe39f"
                      strokeWidth=".65"
                      key={'b' + i}
                      d={'M' + (b / total) * 400 + ' 0v8'}
                    />
                  ))}
                </svg>
              )}
            </div>
            <div className="needle" style={{ left: pct(time) }} />
          </div>
        </div>
      </div>
    </div>
  );
}
