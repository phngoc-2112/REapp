import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { clamp } from '../../public/geometry.js';
import { Choice, NumberBox } from './Inspector';
import { api } from './bridge';
import { isolateInk } from './lettering';
import type { Item, T } from './editor';

type Props = {
  sample: Item;
  duration: number;
  t: T;
  cancel: () => void;
  apply: (layer: Item) => void;
};

export function TitleFields({ value, set, t }: { value: Item; set: (v: Item) => void; t: T }) {
  return (
    <>
      <textarea
        rows={4}
        maxLength={300}
        aria-label={t('Nội dung chữ', 'Text content')}
        placeholder={t('Nhập hoặc sửa chữ tại đây', 'Enter or edit text here')}
        value={value.text}
        onChange={(e) => set({ ...value, text: e.target.value })}
      />
      <Choice
        label={t('Phông chữ', 'Font')}
        value={value.font}
        choices={['serif', 'sans', 'mono']}
        set={(font) => set({ ...value, font })}
      />
      <label className="field">
        {t('Màu hiển thị', 'Output color')}
        <input type="color" value={value.color} onChange={(e) => set({ ...value, color: e.target.value })} />
      </label>
    </>
  );
}

export function TitleEditor({ sample, duration, t, cancel, apply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const source = useRef<HTMLImageElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const drag = useRef<number[] | null>(null);
  const [region, setRegion] = useState<number[] | null>(sample.region);
  const [ready, loaded] = useState(false);
  const [hasInk, ink] = useState(false);
  const [color, setColor] = useState('#ffffff');
  const [tolerance, adjust] = useState(95);
  const [start, from] = useState(0),
    [end, to] = useState(duration);
  const [revision, restore] = useState(0);
  const [editable, edit] = useState(false);
  const [reading, read] = useState(false);
  const [message, notify] = useState('');
  const [fields, setFields] = useState<Item>({ text: '', font: 'serif', color: '#ffffff' });
  const mask = () => preview.current!.toDataURL('image/png').split(',')[1];
  async function recognize(retry = false) {
    edit(true);
    if ((!retry && fields.text) || !hasInk) return;
    if (
      retry &&
      fields.text &&
      !confirm(
        t(
          'Nhận diện lại sẽ thay thế chữ đã sửa. Tiếp tục?',
          'Replace edited text with a new recognition result?',
        ),
      )
    )
      return;
    read(true);
    notify('');
    try {
      const text = await api('recognizeTitle', { alpha: mask() });
      if (text) setFields({ ...fields, text, color: retry ? fields.color : color });
      if (!text) notify(t('Chưa đọc được chữ. Bạn có thể nhập tay.', 'No text found. Enter it manually.'));
    } catch {
      notify(
        t(
          'Windows OCR không khả dụng. Bạn có thể nhập tay.',
          'Windows OCR unavailable. Enter text manually.',
        ),
      );
    } finally {
      read(false);
    }
  }
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    const img = source.current!,
      canvas = preview.current!;
    ink(false);
    if (!ready || !region) return;
    const [x, y, r, b] = region.map((v, i) => Math.round(v * (i % 2 ? img.naturalHeight : img.naturalWidth)));
    canvas.width = Math.max(1, r - x);
    canvas.height = Math.max(1, b - y);
    canvas.style.setProperty('--mask-ratio', String(canvas.width / canvas.height));
    if (r - x < 4 || b - y < 4) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, -x, -y);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const count = isolateInk(pixels, color, tolerance);
    ctx.putImageData(pixels, 0, 0);
    ink(count > 3);
  }, [ready, region, color, tolerance, revision]);
  function point(e: React.PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  }
  function erase(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!(e.buttons & 1)) return;
    const canvas = e.currentTarget;
    const [x, y] = point(e);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'black';
    ctx.beginPath();
    ctx.arc(x * canvas.width, y * canvas.height, (8 * canvas.width) / canvas.clientWidth, 0, 2 * Math.PI);
    ctx.fill();
  }
  return (
    <dialog className="cropDialog" ref={dialog} aria-labelledby="titleHeading" onCancel={cancel}>
      <div className="modalhead">
        <strong id="titleHeading">{t('Giữ chữ mẫu', 'Keep reference lettering')}</strong>
        <button onClick={cancel} aria-label={t('Đóng', 'Close')}>
          <X />
        </button>
      </div>
      <div className="cropBody titleBody">
        <div className="titleFrame">
          <div
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary || reading) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = point(e);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const [a, b] = drag.current,
                [x, y] = point(e);
              setRegion([Math.min(a, x), Math.min(b, y), Math.max(a, x), Math.max(b, y)]);
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <img
              draggable={false}
              ref={source}
              src={'data:image/jpeg;base64,' + sample.image}
              onLoad={() => loaded(true)}
              alt={t('Khung hình mẫu', 'Reference frame')}
            />
            {region && (
              <div
                className="titleSelection"
                style={{
                  left: region[0] * 100 + '%',
                  top: region[1] * 100 + '%',
                  width: (region[2] - region[0]) * 100 + '%',
                  height: (region[3] - region[1]) * 100 + '%',
                }}
              />
            )}
          </div>
        </div>
        <div className="cropTools">
          <div className="flex gap-2">
            <button
              className={!editable ? 'active grow' : 'grow'}
              disabled={reading}
              onClick={() => edit(false)}
            >
              {t('Giữ nét gốc', 'Original')}
            </button>
            <button
              className={editable ? 'active grow' : 'grow'}
              disabled={reading || !region}
              onClick={() => recognize()}
            >
              {t('Sửa nội dung', 'Edit text')}
            </button>
          </div>
          {editable && (
            <>
              <small>
                {reading
                  ? t('Đang nhận diện trên máy…', 'Recognizing locally…')
                  : message ||
                    t(
                      'Kiểm tra lại chữ và dấu trước khi áp dụng. Chữ mới sẽ vừa vùng đã khoanh.',
                      'Check recognition before applying. Text will fit inside the selected area.',
                    )}
              </small>
              <fieldset disabled={reading}>
                <TitleFields t={t} value={fields} set={setFields} />
              </fieldset>
              <button disabled={reading || !hasInk} onClick={() => recognize(true)}>
                {t('Nhận diện lại', 'Recognize again')}
              </button>
            </>
          )}
          <div className="inkTools" hidden={editable}>
            <p>
              {t(
                'Kéo khoanh vùng chữ trên video mẫu. Chọn màu chữ rồi chỉnh đến khi nền biến mất.',
                'Drag around the lettering. Pick its color and adjust until the background disappears.',
              )}
            </p>
            <label className="field">
              {t('Màu chữ', 'Text color')}
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </label>
            <label htmlFor="inkRange">
              {t('Độ nhạy', 'Color tolerance')} · {tolerance}
            </label>
            <input
              id="inkRange"
              type="range"
              min="5"
              max="220"
              value={tolerance}
              onChange={(e) => adjust(+e.target.value)}
            />
            <div className="maskPreview">
              <canvas
                ref={preview}
                hidden={!region}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  erase(e);
                }}
                onPointerMove={erase}
              />
              {!hasInk && <small>{t('Chưa tìm thấy nét chữ', 'No lettering detected')}</small>}
            </div>
            <small>
              {t(
                'Nét trắng sẽ được giữ với màu đã chọn. Kéo trên bản đen trắng để xóa phần thừa.',
                'White areas use your chosen color. Drag on the mask to erase stray marks.',
              )}
            </small>
            <button onClick={() => restore(revision + 1)}>
              {t('Khôi phục nét đã xóa', 'Restore erased marks')}
            </button>
          </div>
          <NumberBox label={t('Từ giây', 'Start (s)')} value={start} max={duration} set={from} />
          <NumberBox label={t('Đến giây', 'End (s)')} value={end} max={duration} set={to} />
        </div>
      </div>
      <div className="actions">
        <span className="dim">
          {t('Chữ được giữ cố định tại vị trí đã chọn.', 'The lettering stays at its original position.')}
        </span>
        <button onClick={cancel}>{t('Hủy', 'Cancel')}</button>
        <button
          className="lime"
          disabled={!region || reading || (editable ? !fields.text.trim() : !hasInk) || start >= end}
          onClick={() => {
            apply({ start, end, region, ...(editable ? fields : { color, alpha: mask() }) });
          }}
        >
          <Check />
          {t('Áp dụng', 'Apply')}
        </button>
      </div>
    </dialog>
  );
}
