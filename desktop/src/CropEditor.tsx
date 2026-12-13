import React, { useEffect, useRef, useState } from 'react';
import { Check, Lock, RotateCcw, X } from 'lucide-react';
import { cache } from './bridge';
import type { Doc, T } from './editor';
import { cropGeometry } from './crop';

type Props = {
  doc: Doc;
  initial: number;
  time: number;
  t: T;
  cancel: () => void;
  apply: (next: Doc, index: number, time: number) => void;
};
type Crop = { x: number; y: number; zoom: number };

export function CropEditor({ doc, initial, time, t, cancel, apply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [clips, setClips] = useState(doc.clips);
  const [selected, select] = useState(initial);
  const [at, seek] = useState(() => {
    const c = doc.clips[initial];
    return c.start <= time && time < c.start + c.duration ? time : c.start;
  });
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    pan: (x: number, y: number) => Crop;
  } | null>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [a, b] = doc.output.ratio.split(':').map(Number);
  const short = doc.output.size;
  const width = Math.round((short * Math.max(1, a / b)) / 2) * 2;
  const height = Math.round((short * Math.max(1, b / a)) / 2) * 2;
  const library = new Map(doc.library.map((m) => [m.hash, m]));
  const current = clips[selected];
  const visible = (i: number) => clips[i].start <= at && at < clips[i].start + clips[i].duration;
  const tiles = clips
    .flatMap((c, i) => {
      const m = library.get(c.src);
      return m && visible(i) ? [{ c, i, m }] : [];
    })
    .sort((a, b) => a.c.layer - b.c.layer);
  const active = cropGeometry(current, library.get(current.src)!, width, height);
  function patch(i: number, value: Crop) {
    setClips((old) => old.map((c, j) => (j === i && !c.locked ? { ...c, ...value } : c)));
  }
  function point(e: React.MouseEvent<SVGGElement>) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
  }
  return (
    <dialog ref={dialog} className="cropDialog" aria-labelledby="cropTitle" onCancel={cancel}>
      <div className="modalhead">
        <strong id="cropTitle">{t('Cắt ảnh trong bố cục', 'Crop photos in layout')}</strong>
        <button aria-label={t('Đóng', 'Close')} onClick={cancel}>
          <X />
        </button>
      </div>
      <div className="cropBody">
        <svg className="cropCanvas" viewBox={`0 0 ${width} ${height}`}>
          {doc.backdrop && (
            <image
              href={cache(doc.ref.thumb)}
              width={width}
              height={height}
              preserveAspectRatio="none"
              pointerEvents="none"
            />
          )}
          {tiles.map(({ c, i, m }) => {
            const g = cropGeometry(c, m, width, height);
            const editable = m.photo && !c.locked;
            const shape =
              c.mask === 'circle' ? (
                <ellipse cx={g.cx} cy={g.cy} rx={g.w / 2} ry={g.h / 2} />
              ) : (
                <polygon points={g.points.join(' ')} />
              );
            return (
              <g
                key={c.id}
                className={editable ? 'cropTile' : ''}
                data-clip={i}
                onPointerDown={(e) => {
                  if (!editable || e.button !== 0 || !e.isPrimary) return;
                  select(i);
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const { x, y } = point(e);
                  drag.current = { id: e.pointerId, x, y, pan: g.pan };
                }}
                onPointerMove={(e) => {
                  const start = drag.current;
                  if (!start || start.id !== e.pointerId) return;
                  const p = point(e);
                  patch(i, start.pan(p.x - start.x, p.y - start.y));
                }}
                onLostPointerCapture={() => {
                  drag.current = null;
                }}
                onWheel={(e) => {
                  if (!editable || drag.current || !e.deltaY) return;
                  const p = point(e);
                  select(i);
                  patch(i, g.scale(g.zoom - Math.sign(e.deltaY) * 0.1, p.x, p.y));
                }}
              >
                <defs>
                  <clipPath id={'cell' + i}>{shape}</clipPath>
                </defs>
                <g clipPath={`url(#cell${i})`} opacity={c.opacity ?? 1}>
                  <g
                    transform={`translate(${g.cx} ${g.cy}) scale(${c.mirror ? -1 : 1} 1) rotate(${-c.rotation || 0})`}
                  >
                    <image
                      href={cache(m.thumb)}
                      x={g.imageX}
                      y={g.imageY}
                      width={g.iw}
                      height={g.ih}
                      preserveAspectRatio="none"
                      pointerEvents="none"
                    />
                  </g>
                </g>
                <g fill="transparent" stroke="#ffffff88" pointerEvents="fill">
                  {shape}
                </g>
              </g>
            );
          })}
          <g fill="none" stroke="var(--lime)" pointerEvents="none">
            {current.mask === 'circle' ? (
              <ellipse cx={active.cx} cy={active.cy} rx={active.w / 2} ry={active.h / 2} />
            ) : (
              <polygon points={active.points.join(' ')} />
            )}
          </g>
        </svg>
        <div className="cropTools">
          <strong>
            {t('Ảnh', 'Photo')} {selected + 1}
          </strong>
          <p>
            {t(
              'Kéo ảnh để căn lại. Nếu ảnh vừa khít ô, hãy phóng to trước bằng con lăn chuột hoặc thanh bên dưới.',
              'Drag to reposition. If the photo fits the cell exactly, zoom in first with the wheel or slider.',
            )}
          </p>
          <label className="field" htmlFor="cropZoom">
            {t('Thu phóng', 'Zoom')} <b>{Math.round(active.zoom * 100)}%</b>
          </label>
          <input
            id="cropZoom"
            type="range"
            min="1"
            max="5"
            step="0.01"
            value={active.zoom}
            onChange={(e) => patch(selected, active.scale(+e.target.value))}
          />
          <button onClick={() => patch(selected, { x: 0, y: 0, zoom: 1 })}>
            <RotateCcw />
            {t('Đặt lại ảnh này', 'Reset this photo')}
          </button>
          <div className="cropPhotos scroll">
            {clips.map((c, i) => {
              const m = library.get(c.src);
              return (
                m?.photo && (
                  <button
                    key={c.id}
                    disabled={c.locked}
                    aria-pressed={selected === i}
                    title={m.name}
                    onClick={() => {
                      select(i);
                      seek(visible(i) ? at : c.start);
                    }}
                  >
                    <img src={cache(m.thumb)} alt="" />
                    {c.locked && <Lock />}
                    {t('Ảnh', 'Photo')} {i + 1}
                  </button>
                )
              );
            })}
          </div>
          <small>
            {t(
              'Ảnh thu nhỏ chưa có hiệu ứng và chuyển động. Áp dụng để xem khung hình đã dựng.',
              'Thumbnails omit effects and motion. Apply to see the rendered frame.',
            )}
          </small>
        </div>
      </div>
      <div className="actions">
        <button onClick={cancel}>{t('Hủy', 'Cancel')}</button>
        <button className="lime" onClick={() => apply({ ...doc, clips }, selected, at)}>
          <Check />
          {t('Áp dụng', 'Apply')}
        </button>
      </div>
    </dialog>
  );
}
