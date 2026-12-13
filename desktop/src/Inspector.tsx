import React from 'react';
import { Lock, Unlock, Trash2, Copy, Diamond, ChevronUp, ChevronDown, Plus, Crop } from 'lucide-react';
import { Doc, Clip, T, Item, nice } from './editor';
import { uid } from './bridge';
type NProps = {
  label: string;
  value: number;
  set: (x: number) => void;
  min?: number;
  max?: number;
  step?: number;
};
export function NumberBox({ label, value, set, min = 0, max = 99999, step = 0.05 }: NProps) {
  return (
    <label className="field">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        key={String(value)}
        defaultValue={+value.toFixed(4)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = Math.max(min, Math.min(max, Number(e.target.value)));
          if (Number.isFinite(v) && v !== value) set(v);
          e.target.value = String(v);
        }}
      />
    </label>
  );
}
export function Choice({
  label,
  value,
  choices,
  set,
}: {
  label: string;
  value: string;
  choices: string[];
  set: (s: string) => void;
}) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {choices.map((s) => (
          <option key={s} value={s}>
            {nice(s)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Toggle({ label, value, set }: { label: string; value: boolean; set: (x: boolean) => void }) {
  return (
    <label className="field">
      {label}
      <input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} />
    </label>
  );
}
const blends = ['normal', 'screen', 'multiply', 'add', 'lighten'];
export function Inspector({
  doc,
  index,
  change,
  t,
  time,
  select,
  crop,
}: {
  doc: Doc;
  index: number;
  change: (v: Doc) => void;
  t: T;
  time: number;
  select: (n: number) => void;
  crop?: () => void;
}) {
  const c = doc.clips[index];
  const [showMotion, setShowMotion] = React.useState(false);
  if (!c) return null;
  const patch = (args: Item) =>
    change({ ...doc, clips: doc.clips.map((x, i) => (i === index ? { ...x, ...args } : x)) });
  const num = (key: string, label: string, defaultVal = 0, min = 0, max = 9999, step = 0.05) => (
    <NumberBox
      label={label}
      value={c[key] ?? defaultVal}
      min={min}
      max={max}
      step={step}
      set={(v) => patch({ [key]: v })}
    />
  );
  const tick = (key: string, label: string) => (
    <Toggle label={label} value={c[key]} set={(v) => patch({ [key]: v })} />
  );
  const effects = (list: Item[]) => patch({ fx: list.map((f, i) => ({ ...f, layer: i })) });
  const at = Math.max(0, Math.min(c.duration, time - c.start));
  return (
    <aside className="inspect scroll">
      <div className="sectionTitle">
        <strong>Clip {String(index + 1).padStart(2, '0')}</strong>
        <div className="flex gap-1">
          <button
            title={t('Khóa', 'Lock')}
            className={c.locked ? 'active' : ''}
            onClick={() => patch({ locked: !c.locked })}
          >
            {c.locked ? <Lock /> : <Unlock />}
          </button>
          <button
            title={t('Nhân bản', 'Duplicate')}
            onClick={() => {
              change({
                ...doc,
                clips: [...doc.clips, { ...c, id: uid(), start: c.start + c.duration, locked: false }],
              });
              select(doc.clips.length);
            }}
          >
            <Copy />
          </button>
          <button
            disabled={c.locked || doc.clips.length === 1}
            title={t('Xóa clip', 'Delete clip')}
            onClick={() => {
              change({ ...doc, clips: doc.clips.filter((_, i) => i !== index) });
              select(0);
            }}
          >
            <Trash2 />
          </button>
        </div>
      </div>
      <fieldset disabled={c.locked}>
        <details open>
          <summary>{t('Thời gian & lớp', 'Time & layer')}</summary>
          {num('start', t('Bắt đầu (s)', 'Start (s)'))}
          {num('duration', t('Thời lượng', 'Duration'), 1, 0.05)}
          {num('layer', 'Layer', 0, 0, 99, 1)}
          {num('offset', t('Điểm vào', 'Source in'))}
          <Choice
            label={t('Chuyển cảnh', 'Transition')}
            value={c.transition || 'cut'}
            choices={['cut', 'fade', 'cross', 'slide', 'flash']}
            set={(v) => patch({ transition: v })}
          />
          {c.transition !== 'cut' &&
            num('transitionDuration', t('Độ dài (s)', 'Time (s)'), 0.35, 0.05, c.duration / 2)}
        </details>
        <details open>
          <summary>{t('Khung hình', 'Transform')}</summary>
          {crop && (
            <button className="active w-full" onClick={crop}>
              <Crop />
              {t('Cắt ảnh trong bố cục', 'Crop photo in layout')}
            </button>
          )}
          {num('zoom', 'Zoom', 1, 1, 5)}
          {num('x', 'X', 0, -1, 1, 0.01)}
          {num('y', 'Y', 0, -1, 1, 0.01)}
          {num('rotation', t('Góc xoay', 'Rotation'), 0, -360, 360, 1)}
          {tick('track', t('Bám chủ thể', 'Subject focus'))}
          {tick('mirror', t('Lật ngang', 'Flip horizontal'))}
        </details>
        <details>
          <summary>{t('Tốc độ & thời gian', 'Speed & time')}</summary>
          {num('speed', t('Tốc độ đầu', 'Start speed'), 1, 0.05, 8)}
          {num('speedEnd', t('Tốc độ cuối', 'End speed'), c.speed ?? 1, 0.05, 8)}
          {tick('reverse', t('Đảo ngược', 'Reverse'))}
          {tick('freeze', t('Đóng băng', 'Freeze'))}
          {tick('loop', t('Lặp', 'Loop'))}
        </details>
        <details>
          <summary>{t('Màu & mặt nạ', 'Color & masks')}</summary>
          {num('grade', t('Khớp màu', 'Match color'), 0, 0, 1)}
          {num('brightness', t('Độ sáng', 'Brightness'), 0, -100, 100, 1)}
          {num('opacity', t('Độ đục', 'Opacity'), 1, 0, 1)}
          <Choice
            label="Blend"
            value={c.blend || 'normal'}
            choices={blends}
            set={(v) => patch({ blend: v })}
          />
          <Choice
            label="Mask"
            value={c.mask || 'rectangle'}
            choices={['rectangle', 'circle']}
            set={(v) => patch({ mask: v })}
          />
          {num('feather', 'Feather', 0, 0, 1)}
          {c.poly?.map((p: number[], i: number) => (
            <div className="pair" key={i}>
              {p.map((v, j) => (
                <NumberBox
                  key={j}
                  label={['X', 'Y'][j] + (i + 1)}
                  value={v}
                  min={0}
                  max={1}
                  step={0.01}
                  set={(n) => {
                    const poly = structuredClone(c.poly);
                    poly[i][j] = n;
                    patch({ poly });
                  }}
                />
              ))}
            </div>
          ))}
        </details>
        <details>
          <summary>{t('Chữ & chuyển động', 'Text & motion')}</summary>
          <textarea
            value={c.text || ''}
            maxLength={300}
            rows={3}
            placeholder={t('Nhập chữ', 'Caption')}
            onChange={(e) => patch({ text: e.target.value })}
          />
          {c.text && (
            <>
              <Choice
                label="Font"
                value={c.font || 'sans'}
                choices={['sans', 'serif', 'mono']}
                set={(v) => patch({ font: v })}
              />
              <label className="field">
                {t('Màu chữ', 'Ink')}
                <input
                  type="color"
                  value={c.ink || '#ffffff'}
                  onChange={(e) => patch({ ink: e.target.value })}
                />
              </label>
              {num('size', t('Cỡ', 'Size'), 0.07, 0.015, 0.25, 0.005)}
              {num('tx', 'X', 0.5, 0, 1)}
              {num('ty', 'Y', 0.75, 0, 1)}
              {num('textStart', 'In', 0, 0, c.duration)}
              {num('textEnd', 'Out', c.duration, 0, c.duration)}
              {tick('animated', t('Hiện dần & trượt', 'Fade & slide'))}
            </>
          )}
        </details>
        <details onToggle={(e) => setShowMotion(e.currentTarget.open)}>
          <summary>Keyframes · {c.keys?.length || 0}</summary>
          {tick('useKeys', t('Dùng keyframe', 'Enable'))}
          <button
            onClick={() =>
              patch({
                useKeys: true,
                keys: [
                  ...(c.keys || []).filter((k) => Math.abs(k.t - at) > 0.01),
                  { t: at, x: 0, y: 0, zoom: 0, rotation: 0 },
                ].sort((a, b) => a.t - b.t),
              })
            }
          >
            <Diamond />+ {at.toFixed(2)}s
          </button>
          <div className="keylist">
            {showMotion &&
              c.keys?.map((k, i) => (
                <details key={i}>
                  <summary>{k.t.toFixed(2)}s</summary>
                  {['zoom', 'x', 'y', 'rotation'].map((key) => (
                    <NumberBox
                      key={key}
                      label={key}
                      min={-360}
                      max={360}
                      step={0.01}
                      value={k[key] ?? 0}
                      set={(v) =>
                        patch({ keys: c.keys.map((item, j) => (j === i ? { ...item, [key]: v } : item)) })
                      }
                    />
                  ))}
                  <button onClick={() => patch({ keys: c.keys.filter((_, j) => i !== j) })}>
                    <Trash2 />
                  </button>
                </details>
              ))}
          </div>
        </details>
        {c.fx.map((f, i) => {
          const update = (v: Item) => effects(c.fx.map((a, j) => (i === j ? { ...a, ...v } : a)));
          const move = (n: number) => {
            const list = [...c.fx];
            list.splice(i, 1);
            list.splice(i + n, 0, f);
            effects(list);
          };
          return (
            <details open={f.keys.length <= 8} key={f.id + i}>
              <summary>FX · {nice(f.id)}</summary>
              <div className="flex gap-1">
                <button disabled={!i} onClick={() => move(-1)}>
                  <ChevronUp />
                </button>
                <button disabled={i === c.fx.length - 1} onClick={() => move(1)}>
                  <ChevronDown />
                </button>
                <button onClick={() => effects(c.fx.filter((_, j) => j !== i))}>
                  <Trash2 />
                </button>
              </div>
              <NumberBox
                label={t('Cường độ', 'Strength')}
                value={f.strength}
                max={1}
                set={(v) => update({ strength: v })}
              />
              <NumberBox
                label={t('Hướng', 'Direction')}
                value={f.direction ?? 0}
                min={-360}
                max={360}
                step={5}
                set={(v) => update({ direction: v })}
              />
              <NumberBox
                label="In"
                value={f.start}
                max={Math.max(0, f.end - 0.01)}
                set={(v) => update({ start: v })}
              />
              <NumberBox
                label="Out"
                value={f.end}
                min={f.start + 0.01}
                max={c.duration}
                set={(v) => update({ end: v })}
              />
              <Choice label="Blend" value={f.blend} choices={blends} set={(v) => update({ blend: v })} />
              <Choice
                label="Easing"
                value={f.ease}
                choices={['linear', 'smooth', 'in', 'out']}
                set={(v) => update({ ease: v })}
              />
              <button
                onClick={() =>
                  update({
                    keys: [...f.keys, [Math.max(0, Math.min(1, (at - f.start) / (f.end - f.start))), 1]].sort(
                      (a, b) => a[0] - b[0],
                    ),
                  })
                }
              >
                <Plus />
                Keyframe
              </button>
              {f.keys.map((k: number[], j: number) => (
                <div className="pair" key={j}>
                  {k.map((val, z) => (
                    <NumberBox
                      key={z}
                      label={z ? 'V' : 'T'}
                      max={1}
                      value={val}
                      set={(v) => {
                        const keys = structuredClone(f.keys);
                        keys[j][z] = v;
                        update({ keys });
                      }}
                    />
                  ))}
                  <button
                    disabled={f.keys.length <= 2}
                    onClick={() => update({ keys: f.keys.filter((_: any, n: number) => j !== n) })}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </details>
          );
        })}
      </fieldset>
    </aside>
  );
}
