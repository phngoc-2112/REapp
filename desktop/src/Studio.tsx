import React, { useEffect, useRef, useState } from 'react';
import { api, cache, check, uid, pick, nameOf, watch, Progress } from './bridge';
import {
  Doc,
  Item,
  Clip,
  T,
  build,
  defaults,
  duration,
  clock,
  nice,
  preset,
  snap,
  style,
  measuredStyle,
  assignMedia,
  recoverLayout,
  ready,
} from './editor';
import { LayoutPicker } from './LayoutPicker';
import { MusicLibrary } from './MusicLibrary';
import { Timeline } from './Timeline';
import { CropEditor } from './CropEditor';
import { TitleEditor, TitleFields } from './TitleEditor';
import { Inspector, Toggle, NumberBox } from './Inspector';
import { Settings, Output } from './Settings';
import {
  FolderOpen,
  Film,
  Images,
  WandSparkles,
  AudioLines,
  Settings2,
  ScanLine,
  Layers3,
  ChartNoAxesCombined,
  ListVideo,
  ArrowUpFromLine,
  FolderPlus,
  Plus,
  Play,
  Pause,
  Undo2,
  Redo2,
  Save,
  Trash2,
  Link2,
  ChevronRight,
  RotateCcw,
  Cloud,
  HardDrive,
  Lock,
  Check,
  X,
  SkipBack,
  Languages,
  RefreshCcw,
  Shuffle,
  PanelRight,
  FileJson2,
  ArrowRight,
  Scissors,
  SlidersHorizontal,
  ImagePlus,
  Clapperboard,
  Crop,
  Type,
  Maximize,
  LoaderCircle,
  Sparkles,
  Download,
} from 'lucide-react';
import './style.css';
type Row = { id: string; name: string; updated: number };
type View = 'projects' | 'media' | 'effects' | 'music' | 'analysis' | 'styles' | 'queue';
const initCatalog: Record<string, Row[]> = { project: [], style: [], music: [] };
function Logo() {
  return (
    <div className="brand">
      <svg width="29" height="29" viewBox="0 0 32 32">
        <path fill="#b6f77c" d="M3 4h15L28 13 20 21 27 29H18L10 20 18 13 15 10H3z" />
        <path fill="white" d="M3 14H9V29H3z" />
      </svg>
      REEDIT <span>AI</span>
    </div>
  );
}
function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="shade">
      <section className="modal">
        <div className="modalhead">
          <strong>{title}</strong>
          <button onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Studio() {
  const [cfg, config] = useState<Item>(),
    [catalog, setList] = useState(initCatalog),
    [cacheMB, setMB] = useState(0);
  const [doc, setDoc] = useState<Doc | null>(null),
    [view, setView] = useState<View>('projects'),
    [modal, show] = useState('');
  const [link, setLink] = useState(''),
    [progress, status] = useState<Progress | null>(null),
    [notice, say] = useState(''),
    [error, fail] = useState('');
  const [history, back] = useState<Doc[]>([]),
    [redo, forward] = useState<Doc[]>([]);
  const [index, select] = useState(0),
    [time, at] = useState(0),
    [playing, play] = useState(false),
    [still, setStill] = useState(''),
    [fxPics, thumbnails] = useState<Item>({});
  const [queue, enqueue] = useState<Item[]>([]),
    [out, options] = useState<Item>(defaults()),
    [avoid, setAvoid] = useState(false);
  const [compare, side] = useState(true),
    [inspector, inspect] = useState(true);
  const [titleFrame, setTitleFrame] = useState<Item>();
  const [editingTitle, editTitle] = useState<{ index: number; layer: Item }>();
  const ref = useRef<HTMLVideoElement>(null),
    res = useRef<HTMLVideoElement>(null),
    latest = useRef<Doc | null>(null),
    busy = useRef(false);
  const t: T = (vi, en) => (cfg?.language === 'en' ? en : vi);
  const tabs: [View, any, string][] = [
    ['projects', FolderOpen, t('Dự án', 'Projects')],
    ['media', Images, 'Media'],
    ['effects', WandSparkles, t('Hiệu ứng', 'Effects')],
    ['music', AudioLines, t('Âm thanh', 'Audio')],
    ['analysis', ChartNoAxesCombined, t('Phân tích', 'Analysis')],
    ['styles', Layers3, t('Thư viện', 'Styles')],
    ['queue', ListVideo, t('Hàng đợi', 'Queue')],
  ];
  const c = doc?.clips[index],
    complete = !!doc && ready(doc),
    collage = !!doc && doc.clips.length > 1 && doc.clips.every((s) => s.poly && s.start === 0);
  const photos = new Set(doc?.library.filter((m) => m.photo).map((m) => m.hash));
  const canCrop = (clip: Clip) => !clip.locked && photos.has(clip.src);
  const cropIndex = c && canCrop(c) ? index : (doc?.clips.findIndex(canCrop) ?? -1);
  function openCrop() {
    stop();
    show('crop');
  }
  function applyCrop(next: Doc, i: number, frameTime: number) {
    show('');
    select(i);
    seek(frameTime);
    if (next.clips === doc?.clips) return;
    changeAndRender(next, frameTime);
  }
  function changeAndRender(next: Doc, frameTime: number) {
    change(next);
    if (ready(next))
      run(async () => {
        setStill(await api('still', { doc: next, time: frameTime }));
      });
  }
  const reload = async () => setList(await api('list'));
  const stop = () => {
    ref.current?.pause();
    res.current?.pause();
    play(false);
  };
  const seek = (v: number) => {
    at(v);
    for (const player of [ref.current, res.current])
      if (player?.src && Number.isFinite(player.duration)) player.currentTime = Math.min(v, player.duration);
  };
  function choose(i: number) {
    select(i);
    if (doc?.clips[i]) seek(doc.clips[i].start);
  }
  async function run(f: () => Promise<any>) {
    if (busy.current) return;
    busy.current = true;
    stop();
    fail('');
    say('');
    status({ stage: t('Đang xử lý', 'Working'), done: 0, total: 0 });
    try {
      await f();
    } catch (e) {
      fail((e as Error).message);
      if (check) api('verify', { failure: String(e) });
    } finally {
      status(null);
      busy.current = false;
    }
  }
  function reset(next: Doc | null, tab: View = 'media') {
    stop();
    setDoc(next);
    latest.current = next;
    setStill('');
    select(0);
    at(0);
    back([]);
    forward([]);
    setView(next ? tab : 'projects');
    thumbnails({});
    show('');
  }
  function change(d: Doc, keep = false) {
    if (doc) back((h) => [...h.slice(-34), doc]);
    forward([]);
    stop();
    const next = { ...d, preview: keep ? d.preview : null };
    latest.current = next;
    setDoc(next);
    setStill('');
  }
  function undo(reverse = false) {
    const stack = reverse ? redo : history;
    const next = stack.at(-1);
    if (!doc || !next) return;
    if (reverse) {
      back([...history, doc]);
      forward(redo.slice(0, -1));
    } else {
      back(history.slice(0, -1));
      forward([...redo, doc]);
    }
    latest.current = next;
    setDoc(next);
    stop();
    select(0);
    seek(0);
    setStill('');
  }
  async function save(d = latest.current) {
    if (!d) return;
    await api('save', { kind: 'project', doc: d });
    await reload();
  }
  useEffect(() => {
    watch(status);
    run(async () => {
      const data = await api('init');
      config(data.settings);
      setList(data.catalog);
      setMB(data.cache);
      if (check) {
        const d =
          location.search === '?verify=home' ? null : await api('load', { kind: 'project', key: 'real' });
        status(null);
        if (d) {
          const source = await api('reference', { path: d.ref.path });
          source.name = d.name;
          const fresh = build(source);
          fresh.library = d.library;
          const matched = await api('match', { doc: fresh });
          matched.preview = await api('preview', { doc: matched, passes: 1 });
          status(null);
          reset(matched);
          await new Promise((resolve) => setTimeout(resolve, 1600));
          if (ref.current && res.current) {
            ref.current.muted = true;
            res.current.muted = true;
            await Promise.race([
              Promise.all([ref.current.play(), res.current.play()]),
              new Promise((resolve) => setTimeout(resolve, 3500)),
            ]);
            await new Promise((resolve) => setTimeout(resolve, 850));
            stop();
          }
        }
        await api('verify', {
          projects: data.catalog.project.length,
          count: latest.current?.clips.length,
          reference: ref.current?.videoWidth,
          result: res.current?.videoWidth,
          played: res.current?.currentTime,
          mediaError: res.current?.error?.message,
          thumbnail: document.querySelector('img')?.naturalWidth,
        });
      }
    });
  }, []);
  useEffect(() => {
    if (!doc || check) return;
    const timer = setTimeout(() => {
      save(doc).catch((e) => fail(e.message));
    }, 950);
    return () => clearTimeout(timer);
  }, [doc]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => say(''), 4500);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (modal === 'music') {
        if (e.key === 'Escape' && !busy.current) show('');
        return;
      }
      if (modal === 'crop' || modal === 'title' || modal === 'editTitle') {
        if (e.key === 'Escape' && modal === 'editTitle') show('');
        if ((e.target as Element).tagName === 'TEXTAREA') return;
        if (e.ctrlKey && ['KeyZ', 'KeyY', 'KeyS'].includes(e.code)) e.preventDefault();
        return;
      }
      if (busy.current || ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as Element).tagName)) return;
      if (e.key === 'Escape') {
        show('');
        fail('');
      }
      if (e.ctrlKey && e.code === 'KeyZ') {
        e.preventDefault();
        undo(e.shiftKey);
      }
      if (e.ctrlKey && e.code === 'KeyY') {
        e.preventDefault();
        undo(true);
      }
      if (e.code === 'Space' && doc && !modal) {
        e.preventDefault();
        togglePlay();
      }
      if (e.ctrlKey && e.code === 'KeyS') {
        e.preventDefault();
        run(() => save());
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  async function importRef(path = '', url = '', hybrid = false) {
    if (!path && !url) {
      path = (await pick('reference'))[0];
      if (!path) return;
    }
    await save();
    const ref = await api('reference', { path, link: url });
    if (hybrid && doc) {
      const clips = doc.clips.map((c, i) => {
        if (c.locked) return c;
        const s = ref.scenes[i % ref.scenes.length];
        const measured = measuredStyle(s, c.duration, c.fx.length);
        return {
          ...c,
          ...(measured.useKeys && !c.useKeys ? measured : {}),
          color: s.color,
          grade: 0.52,
          fx: [...c.fx, ...measured.fx],
        };
      });
      change({
        ...doc,
        clips,
        music: ref.audio ? ref.path : doc.music,
        song: ref.audio ? { name: ref.name, wave: ref.wave, beats: ref.beats } : doc.song,
      });
      say(
        t('Đã kết hợp màu, hiệu ứng nhận diện được và nhạc', 'Combined colors, detected effects and audio'),
      );
      return;
    }
    const d = build(ref);
    reset(d);
    if (ref.scenes.some((s: Item) => s.signals?.length || s.movement?.length)) {
      say(
        t(
          'Đã áp dụng hiệu ứng ước tính. Xem từng cảnh trong Phân tích.',
          'Estimated effects applied. See Analysis for details.',
        ),
      );
    }
    await save(d);
  }
  async function loadProject(kind: string, key: string) {
    await save();
    let d = await api('load', { kind, key });
    if (!d) throw Error('Project unavailable');
    if (kind === 'style') {
      d = { ...d, id: uid(), name: d.name + ' · Copy' };
      await save(d);
    } else d = await api('restore', { doc: d });
    reset(d, d.song?.expired ? 'music' : 'media');
    if (d.song?.expired) say(t('Nhạc tạm đã hết hạn. Hãy chọn lại nhạc trước khi xuất.', 'Session audio expired. Choose music again before export.'));
  }
  async function draft() {
    const path = (await pick('project'))[0];
    if (!path) return;
    await save();
    const v = await api('importDraft', { path }),
      d = { ...v, id: uid(), original: false, output: defaults() };
    reset(d, 'analysis');
    await save(d);
  }
  function updateClip(patch: Item) {
    if (!doc || !c || c.locked) return;
    change({ ...doc, clips: doc.clips.map((x, i) => (i === index ? { ...x, ...patch } : x)) });
  }
  async function replaceSlot(i: number, media?: Item, paths?: string[]) {
    if (!doc || !doc.clips[i] || doc.clips[i].locked) return;
    stop();
    select(i);
    setView('media');
    let items: Item[] = media ? [media] : [];
    if (!media) {
      const files = paths || (await pick('media'));
      if (!files.length) return;
      items = await api('media', { paths: files });
    }
    if (!items.length) return;
    const next = assignMedia(doc, items, i);
    const clip = next.clips[i];
    const end = Math.min(clip.start + clip.duration, doc.ref.layout?.end ?? Infinity);
    const when = time >= clip.start && time < end ? time : clip.start;
    seek(when);
    change(next);
    if (ready(next)) setStill(await api('still', { doc: next, time: when }));
    if (items.length > 1)
      say(
        t(
          'Đã đặt ảnh đầu tiên vào ô. Các ảnh khác nằm trong Media.',
          'First item placed. The others are in Media.',
        ),
      );
  }
  async function addMedia(paths?: string[], quick = false) {
    if (!doc) return;
    const items = paths || (await pick('media'));
    if (!items.length) return;
    const list: Item[] = await api('media', { paths: items });
    if (collage) {
      const next = assignMedia(doc, list, list.length === 1 ? index : undefined);
      change(next);
      setView('media');
      if (ready(next)) setStill(await api('still', { doc: next, time }));
      return;
    }
    let d = {
      ...doc,
      library: [...doc.library, ...list.filter((m) => !doc.library.some((i) => i.hash === m.hash))],
    };
    d = await api('match', { doc: d, avoid });
    change(d);
    setView('media');
    if (quick) await preview(d);
  }
  async function preview(d: Doc) {
    const result = await api('preview', { doc: d, passes: cfg?.maxPasses || 1 });
    const next = { ...d, preview: result, correction: result.correction };
    change(next, true);
    seek(0);
    await save(next);
    setView('analysis');
  }
  async function music() {
    const files = await pick('music');
    if (!files.length) return;
    const data = await api('music', { paths: files });
    await reload();
    if (doc) change({ ...doc, music: data[0].path, song: data[0] });
  }
  async function tab(v: View) {
    setView(v);
    if (v === 'effects' && !Object.keys(fxPics).length) {
      const thumb = doc?.library[0]?.thumb || doc?.ref.thumb;
      if (thumb) thumbnails(await api('fx', { thumb }));
    }
  }
  async function processQueue(tasks: Item[]) {
    const list = [...tasks];
    for (let i = 0; i < list.length; i++) {
      if (list[i].status !== 'pending') continue;
      const task = list[i];
      list[i] = { ...task, status: 'rendering' };
      enqueue([...list]);
      try {
        const r = await api('export', { doc: task.doc });
        list[i] = { ...task, status: 'done', ...r };
      } catch (e) {
        list[i] = { ...task, status: 'error', message: (e as Error).message };
        enqueue([...list]);
        throw e;
      }
      enqueue([...list]);
    }
  }
  function addJob(now: boolean) {
    if (!doc) return;
    const d = { ...doc, output: out };
    change(d, true);
    const list = [...queue, { doc: d, status: 'pending', id: uid() }];
    enqueue(list);
    show('');
    setView('queue');
    if (now) run(() => processQueue(list));
  }
  async function vision() {
    if (
      !doc ||
      !confirm(
        t(
          'Gửi 3 ảnh mỗi cảnh tới API đã lưu và API dự phòng được bật? Có thể phát sinh phí.',
          'Send three frames per scene to the saved API and enabled fallback providers? Charges may apply.',
        ),
      )
    )
      return;
    const r = await api('vision', { doc });
    config(r.settings);
    change({
      ...doc,
      vision: r.results,
      clips: doc.clips.map((c, i) => {
        const info =
          r.results.find(
            (_: any, j: number) =>
              c.start >= doc.ref.scenes[j].start &&
              c.start < doc.ref.scenes[j].start + doc.ref.scenes[j].duration,
          ) || r.results[0];
        if (c.locked || !info || info.effect === 'none') return c;
        return {
          ...c,
          fx: [
            ...c.fx,
            preset(info.effect, c.duration, {
              strength: info.strength,
              direction: info.direction,
              layer: c.fx.length,
            }),
          ],
        };
      }),
    });
  }
  async function semanticMatch() {
    if (!cfg?.active) {
      show('settings');
      return;
    }
    if (
      !doc ||
      !confirm(
        t(
          'AI Match gửi một hình tham chiếu và tối đa 8 ảnh thu nhỏ cá nhân cho mỗi clip chưa khóa tới API đã chọn và API dự phòng được bật. Có thể phát sinh phí. Tiếp tục?',
          'AI Match sends one reference frame and up to 8 personal thumbnails per unlocked clip to the selected API and any enabled fallbacks. Charges may apply. Continue?',
        ),
      )
    )
      return;
    const data = await api('smartMatch', { doc });
    change(data.doc);
    config(data.settings);
  }
  function togglePlay() {
    if (playing) {
      stop();
      return;
    }
    const players = [ref.current, res.current].filter((v): v is HTMLVideoElement => !!v?.src);
    if (!players.length) return;
    if (doc && time >= duration(doc) - 0.04) seek(0);
    play(true);
    for (const player of players) {
      player.currentTime = time;
      player.play().catch((e) => {
        fail(e.message);
        stop();
      });
    }
  }
  async function drop(e: React.DragEvent) {
    e.preventDefault();
    if (!e.dataTransfer.files.length || modal) return;
    const target = (e.target as Element).closest('[data-slot]')?.getAttribute('data-slot');
    const paths: string[] = await api('drop', {}, Array.from(e.dataTransfer.files));
    if (!paths.length) return;
    if (paths[0].toLowerCase().endsWith('.json')) {
      const v = await api('importDraft', { path: paths[0] });
      reset({ ...v, id: uid(), output: defaults() }, 'analysis');
    } else if (doc && collage && target != null) await replaceSlot(+target, undefined, paths);
    else if (doc) await addMedia(paths);
    else await importRef(paths[0]);
  }
  const list = (kind: string) => (
    <div className="saved">
      {catalog[kind].map((r) => (
        <div className={'savedrow ' + (doc?.id === r.id ? 'current' : '')} key={r.id}>
          <button
            onClick={() =>
              run(async () => {
                if (kind === 'music' && doc) {
                  const song = await api('load', { kind, key: r.id });
                  change({ ...doc, music: song.path, song });
                } else await loadProject(kind, r.id);
              })
            }
          >
            <span>{r.name}</span>
            <small>{new Date(r.updated * 1000).toLocaleString('vi-VN')}</small>
          </button>
          <button
            title={t('Xóa', 'Delete')}
            onClick={() =>
              run(async () => {
                if (confirm(t('Xóa khỏi thư viện?', 'Remove from library?'))) {
                  if (doc?.id === r.id) reset(null);
                  setList(await api('delete', { kind, key: r.id }));
                }
              })
            }
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </div>
  );
  const section = () => {
    if (!doc) return null;
    const a = doc.ref;
    const gallery = () => (
      <>
        <p className="hint">
          {collage
            ? t('Chọn ảnh bên dưới cho ô ', 'Choose an item below for slot ') + (index + 1)
            : t(
                'Chọn clip trên timeline, rồi chọn ảnh để thay.',
                'Select a timeline clip, then click media to replace it.',
              )}
        </p>
        <div className="mediaGrid">
          {doc.library.map((m) => (
            <button
              key={m.hash}
              title={m.path}
              className={c?.src === m.hash ? 'selected' : ''}
              disabled={c?.locked}
              onClick={() =>
                collage
                  ? run(() => replaceSlot(index, m))
                  : updateClip({ src: m.hash, offset: 0, track: true })
              }
            >
              <img src={cache(m.thumb)} />
              <span>{m.name}</span>
              <small>
                {m.photo ? m.w + '×' + m.h : m.duration.toFixed(1) + 's'} {m.face ? '· Face' : ''}
              </small>
            </button>
          ))}
        </div>
      </>
    );
    switch (view) {
      case 'projects':
        return (
          <>
            <button
              className="wide"
              onClick={() =>
                run(async () => {
                  await save();
                  reset(null);
                })
              }
            >
              <Plus />
              {t('Dự án mới', 'New project')}
            </button>
            {list('project')}
          </>
        );
      case 'media':
        return (
          <>
            {doc.ref.layout && !doc.backdrop && (
              <button
                className="wide lime"
                onClick={() =>
                  run(async () => {
                    const copy = recoverLayout(doc);
                    await save(copy);
                    reset(copy);
                  })
                }
              >
                <Layers3 />
                {t('Khôi phục bố cục trên bản sao', 'Restore layout in a copy')}
              </button>
            )}
            {collage && (
              <>
                <div className="slotList">
                  {doc.clips.map((clip, i) => (
                    <button key={clip.id} data-slot={i} aria-pressed={index === i} onClick={() => choose(i)}>
                      {clip.locked ? <Lock /> : clip.src ? <Check /> : <Plus />}
                      {t('Ô', 'Slot')} {i + 1}
                    </button>
                  ))}
                </div>
                <button
                  className="wide lime"
                  disabled={!c || c.locked}
                  onClick={() => run(() => replaceSlot(index))}
                >
                  <ImagePlus />
                  {t('Chọn ảnh cho ô ', 'Choose media for slot ')}
                  {index + 1}
                </button>
                {doc.backdrop && c?.src && (
                  <button
                    className="wide"
                    disabled={c.locked}
                    onClick={() => {
                      const clips = doc.clips.map((clip, i) => (i === index ? { ...clip, src: '' } : clip));
                      changeAndRender({ ...doc, clips }, time);
                    }}
                  >
                    <RotateCcw />
                    {t('Trả ô này về ảnh gốc', 'Restore original photo')}
                  </button>
                )}
                <p className="hint">
                  {doc.backdrop
                    ? t(
                        'Bấm vào từng ô trên mẫu để thay ảnh. Ô chưa thay sẽ giữ ảnh gốc.',
                        'Click a slot to replace its photo. Untouched slots keep the original.',
                      )
                    : t(
                        'Bấm từng ô để chọn ảnh hoặc chọn số ô rồi bấm ảnh trong Media.',
                        'Click a slot to choose a file or select its number and click an item in Media.',
                      )}
                </p>
              </>
            )}
            <button className={collage ? 'wide' : 'dropzone'} onClick={() => run(() => addMedia())}>
              <ImagePlus />
              <b>
                {collage
                  ? t('Thêm nhiều ảnh', 'Add multiple photos')
                  : t('Thêm ảnh & video', 'Add photos & videos')}
              </b>
              {!collage && <small>{t('Thả file để tự ghép', 'Drop files to auto-match')}</small>}
            </button>
            {collage && doc.library.length > 0 && gallery()}
            <Toggle label={t('Ưu tiên đoạn rõ nét', 'Prefer sharp sections')} value={avoid} set={setAvoid} />
            {doc.ref.path && (
              <button
                className="wide active"
                onClick={() =>
                  run(async () => {
                    setTitleFrame(await api('titleFrame', { ref: doc.ref, time }));
                    show('title');
                  })
                }
              >
                <Type />
                {t('Giữ chữ mẫu', 'Keep reference lettering')}
              </button>
            )}
            {doc.titles?.map((layer: Item, i: number) => (
              <div className="savedrow" key={i}>
                <button
                  onClick={() => {
                    stop();
                    seek(layer.start);
                    editTitle({ index: i, layer });
                    show('editTitle');
                  }}
                >
                  {layer.text ? t('Sửa chữ', 'Edit text') : t('Chữ mẫu', 'Reference title')} {i + 1}
                  <small>
                    {clock(layer.start)} – {clock(layer.end)}
                  </small>
                </button>
                <button
                  title={t('Bỏ lớp chữ', 'Remove title')}
                  onClick={() =>
                    changeAndRender(
                      { ...doc, titles: doc.titles.filter((_: Item, j: number) => i !== j) },
                      time,
                    )
                  }
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            {doc.ref.path && doc.library.length > 1 && (
              <button className="wide" onClick={() => run(semanticMatch)}>
                <Cloud />
                AI Match
              </button>
            )}
            <div className="flex gap-2">
              <button
                className="grow"
                disabled={!doc.library.length}
                onClick={() => run(async () => change(await api('match', { doc, avoid })))}
              >
                <Sparkles />
                {t('Ghép lại', 'Match')}
              </button>
              <button
                disabled={doc.library.length < 2}
                title={t('Tạo phiên bản mới', 'Create a remix')}
                onClick={() =>
                  run(async () => {
                    await save();
                    const d = structuredClone(doc);
                    d.id = uid();
                    d.name += ' · Remix';
                    const m = d.library;
                    const shift = 1 + Math.floor(Math.random() * (m.length - 1));
                    d.clips.forEach((c, i) => {
                      if (!c.locked)
                        c.src =
                          m[
                            (Math.max(
                              0,
                              m.findIndex((v) => v.hash === c.src),
                            ) +
                              shift) %
                              m.length
                          ].hash;
                    });
                    d.preview = null;
                    reset(d);
                    await save(d);
                  })
                }
              >
                <Shuffle />
                Remix
              </button>
            </div>
            {!collage && gallery()}
            <button className="wide" onClick={() => run(() => importRef('', '', true))}>
              <Layers3 />
              Hybrid Style
            </button>
            <p className="hint">
              {t(
                'Kết hợp màu, nhạc và hiệu ứng từ video thứ hai.',
                'Blend color, audio and effects from another reference.',
              )}
            </p>
          </>
        );
      case 'effects':
        return (
          <>
            <p className="hint">
              {t(
                'Thêm vào clip đang chọn. Chỉnh thông số ở bảng bên phải.',
                'Add to the selected clip. Adjust in the inspector.',
              )}
            </p>
            {!Object.keys(fxPics).length && <p>{t('Hãy thêm ảnh hoặc video.', 'Add photos or videos.')}</p>}
            <div className="mediaGrid fxGrid">
              {Object.entries(fxPics).map(([id, b]) => (
                <button
                  key={id}
                  disabled={c?.locked}
                  onClick={() => {
                    if (c) {
                      updateClip({ fx: [...c.fx, preset(id, c.duration, { layer: c.fx.length })] });
                      inspect(true);
                      setTimeout(() => {
                        const a = document.querySelector('.inspect');
                        if (a) a.scrollTop = a.scrollHeight;
                      }, 80);
                    }
                  }}
                >
                  <img src={'data:image/jpeg;base64,' + b} />
                  <span>{nice(id)}</span>
                </button>
              ))}
            </div>
          </>
        );
      case 'music':
        return (
          <>
            <button className="wide lime" onClick={() => { stop(); show('music'); }}>
              <Cloud />
              {t('Kho nhạc online', 'Online music')}
            </button>
            <button className="wide" onClick={() => run(music)}>
              <Plus />
              {t('Nhập âm thanh', 'Import audio')}
            </button>
            <button
              className="wide"
              onClick={() =>
                run(async () => {
                  if (doc.captions?.length) {
                    change({ ...doc, captions: [] });
                    return;
                  }
                  const path = (await pick('captions'))[0];
                  if (path) change({ ...doc, captions: await api('captions', { path }) });
                })
              }
            >
              {doc.captions?.length
                ? t('Bỏ phụ đề', 'Remove captions') + ' · ' + doc.captions.length
                : t('Nhập phụ đề SRT', 'Import SRT')}
            </button>
            {doc.music && (
              <button className="wide" onClick={() => change({ ...doc, music: '', song: null })}>
                <X />
                {doc.song?.name || nameOf(doc.music)}
              </button>
            )}
            {doc.song?.temporary && <p className="hint">
              {doc.song.expired ? t('Nhạc tạm đã hết hạn. Chọn lại hoặc gỡ nhạc để tiếp tục.', 'Session audio expired. Replace or remove it to continue.')
              : t('Nhạc chỉ giữ trong RAM. Hãy xuất video trước khi thoát.', 'Music is in memory only. Export before exiting.')}
            </p>}
            {doc.song?.credit && (
              <div className="musicCredit">
                <b>{t('Ghi công khi đăng video', 'Credit when publishing')}</b>
                <p>{doc.song.credit}</p>
                <small>{t('Ghi thêm nếu bạn đã cắt, lặp hoặc sửa nhạc.', 'Mention any trimming, looping or edits.')}</small>
              </div>
            )}
            {a.audio && !doc.music && (
              <Toggle
                label={t('Âm thanh tham chiếu', 'Reference audio')}
                value={doc.original}
                set={(original) => change({ ...doc, original })}
              />
            )}
            <NumberBox
              label={t('Âm lượng', 'Volume')}
              min={0}
              max={2}
              value={doc.volume ?? 1}
              set={(volume) => change({ ...doc, volume })}
            />
            <NumberBox
              label="Fade (s)"
              min={0}
              max={10}
              value={doc.fade ?? 0}
              set={(fade) => change({ ...doc, fade })}
            />
            <button
              className="wide"
              disabled={!(doc.song || a).beats?.length}
              onClick={() => change(snap(doc, (doc.song || a).beats))}
            >
              <AudioLines />
              {t('Căn theo nhịp', 'Snap to beats')}
            </button>
            <p className="hint">{(doc.song || a).bpm || '—'} BPM</p>
            {list('music')}
          </>
        );
      case 'analysis':
        return (
          <>
            <div className="metrics">
              {[
                ['Frames', a.frames],
                ['FPS', a.fps?.toFixed(2)],
                ['BPM', a.bpm],
                [t('Cảnh', 'Scenes'), a.scenes.length],
                ['Beats', a.beats.length],
                ['Onsets', a.onsets.length],
              ].map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <b>{v ?? '—'}</b>
                </div>
              ))}
            </div>
            {a.grid && (
              <p>{t('Dùng lưới ước tính do đường chia chưa rõ.', 'Uncertain seams. Using a grid.')}</p>
            )}
            {a.version && <p>CapCut · {a.version}</p>}
            {a.scenes.length > 0 && <h3>{t('Hiệu ứng từ video mẫu', 'Reference effects')}</h3>}
            {a.scenes.map((s: Item, i: number) => {
              const labels: Record<string, string> = {
                mono: t('Đen trắng', 'Monochrome'),
                gaussian: t('Làm mờ', 'Blur'),
                black: t('Chớp tối', 'Dark pulse'),
                flash: t('Chớp sáng', 'Flash'),
                zoom: t('Thu phóng', 'Zoom'),
                rotation: t('Xoay', 'Rotation'),
                pan: t('Dịch chuyển', 'Pan'),
                fade: t('Mờ dần', 'Fade'),
              };
              const ids = new Set<string>([
                ...(s.movement || []),
                ...(s.signals || []).map((f: Item) => f.id),
              ]);
              if (s.transition === 'fade') ids.add('fade');
              return (
                <div className="metricCard" key={i}>
                  <button
                    className="scene"
                    onClick={() => {
                      stop();
                      seek(s.start);
                      const j = doc.clips.findIndex(
                        (c) => c.start <= s.start && c.start + c.duration > s.start + 0.0001,
                      );
                      if (j >= 0) select(j);
                    }}
                  >
                    <i style={{ background: 'rgb(' + [...s.color].reverse().join(',') + ')' }} />
                    {t('Cảnh', 'Scene')} {i + 1} · {clock(s.start)}
                    <small>{s.duration.toFixed(2)}s</small>
                  </button>
                  <p>
                    {Array.from(ids, (id) => labels[id] || nice(id)).join(' · ') ||
                      t('Chưa nhận diện được hiệu ứng', 'No effect detected')}
                  </p>
                </div>
              );
            })}
            {a.warnings?.map((v: string) => (
              <p key={v}>⚠ {v}</p>
            ))}
            <p className="hint">
              {t(
                'Chuyển động, nhịp và hiệu ứng là ước tính từ video.',
                'Motion, beat and effects are estimates.',
              )}
            </p>
            {a.path && (
              <button className="wide" onClick={() => (cfg?.active ? run(vision) : show('settings'))}>
                <Cloud />
                {cfg?.active ? 'Vision AI' : t('Cấu hình API', 'Set up API')}
              </button>
            )}
            {doc.vision?.map((s: Item, i: number) => (
              <p key={i} className="hint">
                {i + 1} · {s.model} · {s.subject} · {s.effect} · {s.text}
              </p>
            ))}
            {doc.preview?.metrics?.map((s: Item, i: number) => (
              <div className="metricCard" key={i}>
                <b>
                  {t('Lần', 'Pass')} {i + 1}
                </b>
                <p>Δ BGR · {s.colorMAE} / 255</p>
                <p>Δ Motion · {s.motionDelta}</p>
                <p>Cuts · {s.cuts.join(' → ')}</p>
                <p>Δ Cut · {s.timingMs == null ? '—' : s.timingMs + ' ms'}</p>
                <p>Δ Time · {s.durationMs} ms</p>
              </div>
            ))}
          </>
        );
      case 'styles':
        return (
          <>
            <button
              className="wide"
              onClick={() =>
                run(async () => {
                  await api('save', { kind: 'style', doc: style(doc) });
                  await reload();
                })
              }
            >
              <Save />
              {t('Lưu phong cách', 'Save style')}
            </button>
            <p className="hint">
              {t(
                'Lưu bố cục và hiệu ứng, bỏ liên kết tới tệp gốc.',
                'Save layout and effects without source file links.',
              )}
            </p>
            {list('style')}
          </>
        );
      case 'queue':
        return (
          <>
            <button
              className="wide"
              disabled={!queue.some((q) => q.status === 'pending')}
              onClick={() => run(() => processQueue(queue))}
            >
              <Play />
              {t('Xuất hàng đợi', 'Render queue')}
            </button>
            {queue.map((q) => (
              <div key={q.id} className="metricCard">
                <b>{q.doc.name}</b>
                <p>
                  {q.status} · {q.doc.output.size}p · {q.doc.output.fps} fps
                </p>
                {q.message && <p>{q.message}</p>}
                {q.path && (
                  <button onClick={() => api('show', { path: q.path })}>
                    <FolderOpen />
                    {q.encoder}
                  </button>
                )}
                <button onClick={() => enqueue(queue.filter((v) => v.id !== q.id))}>
                  <X />
                </button>
              </div>
            ))}
          </>
        );
    }
  };
  if (!cfg)
    return (
      <div className="loading">
        <Logo />
        {error || <LoaderCircle className="spin" />}
      </div>
    );
  const current = tabs.find((x) => x[0] === view)!;
  const hasRef = doc?.ref.proxy && (compare || !doc.preview);
  return (
    <div
      className="app"
      onDrop={(e) => {
        e.persist();
        run(() => drop(e));
      }}
      onDragOver={(e) => e.preventDefault()}
    >
      <header>
        <button
          className="bare"
          onClick={() =>
            run(async () => {
              await save();
              reset(null);
            })
          }
        >
          <Logo />
        </button>
        <div className="divider" />
        {doc ? (
          <>
            <input
              className="projectName"
              value={doc.name}
              onChange={(e) => change({ ...doc, name: e.target.value }, true)}
            />
            <button
              title="Ctrl+S"
              onClick={() =>
                run(async () => {
                  await save();
                  say(t('Đã lưu dự án', 'Project saved'));
                })
              }
            >
              <Save />
            </button>
            <button disabled={!history.length} onClick={() => undo()}>
              <Undo2 />
            </button>
            <button disabled={!redo.length} onClick={() => undo(true)}>
              <Redo2 />
            </button>
          </>
        ) : (
          <span className="dim">Reference Studio</span>
        )}
        <span className="grow" />
        <button
          className="quiet"
          onClick={() =>
            run(async () =>
              config(await api('settings', { values: { language: cfg.language === 'en' ? 'vi' : 'en' } })),
            )
          }
        >
          <Languages />
          {cfg.language.toUpperCase()}
        </button>
        <button title={t('Cài đặt', 'Settings')} onClick={() => show('settings')}>
          <Settings2 />
        </button>
        {doc && (
          <>
            <button disabled={!complete} onClick={() => run(() => preview(doc))}>
              <Clapperboard />
              {t('Dựng thử', 'Preview')}
            </button>
            <button
              className="lime"
              disabled={!complete}
              onClick={() => {
                options(doc.output);
                show('export');
              }}
            >
              <ArrowUpFromLine />
              {t('Xuất video', 'Export')}
            </button>
          </>
        )}
      </header>
      {!doc ? (
        <main className="home scroll">
          <div className="homeinner">
            <div className="hero">
              <div className="heroText">
                <div className="eyebrow">
                  <i />
                  REFERENCE CLONE
                </div>
                <h1>{t('Dựng theo video mẫu', 'Start with a reference')}</h1>
                <p>
                  {t(
                    'Chọn video để phân tích nhịp cắt, chuyển động và màu sắc. Sau đó thêm ảnh hoặc clip của bạn.',
                    'Analyze cuts, motion and color. Then add your own photos or clips.',
                  )}
                </p>
                <div className="flex gap-2 flex-wrap">
                  <button className="lime" onClick={() => run(() => importRef())}>
                    <FolderPlus />
                    {t('Chọn video', 'Open video')}
                  </button>
                  <button onClick={() => run(draft)}>
                    <FileJson2 />
                    CapCut JSON
                  </button>
                </div>
              </div>
              <div className="art" aria-hidden>
                <div className="film">
                  <div />
                  <div />
                  <div />
                </div>
                <div className="cursors">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                <div className="bar" />
              </div>
            </div>
            <form
              className="url"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => importRef('', link.trim()));
              }}
            >
              <Link2 />
              <input
                type="url"
                required
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder={t(
                  'Dán link TikTok, mẫu CapCut công khai hoặc link video',
                  'Paste a public TikTok, CapCut template or video file URL',
                )}
              />
              <button disabled={!link.trim()}>
                <ScanLine />
                {t('Phân tích', 'Analyze')}
              </button>
            </form>
            <p className="under">
              {t(
                'Nếu trang yêu cầu đăng nhập hoặc chặn tải, hãy chọn tệp MP4 bạn được phép sử dụng.',
                'If the page requires sign-in or blocks downloads, select an authorized MP4.',
              )}
            </p>
            <div className="homegrid">
              <section>
                <h2>
                  <FolderOpen />
                  {t('Dự án gần đây', 'Recent projects')}
                </h2>
                {catalog.project.length ? (
                  list('project')
                ) : (
                  <div className="empty">
                    <Film />
                    {t(
                      'Dự án sẽ tự lưu khi bạn nhập video.',
                      'Projects are saved automatically after import.',
                    )}
                  </div>
                )}
              </section>
              <section>
                <h2>
                  <Layers3 />
                  {t('Phong cách đã lưu', 'Saved styles')}
                </h2>
                {catalog.style.length ? (
                  list('style')
                ) : (
                  <div className="empty">
                    <Layers3 />
                    {t(
                      'Lưu bố cục từ trình chỉnh sửa để dùng lại.',
                      'Save a layout from the editor to reuse it.',
                    )}
                  </div>
                )}
              </section>
            </div>
            <div className="footer">
              <HardDrive />
              {cfg.Projects}
              <span className="grow" />
              <button className="quiet" onClick={() => show('settings')}>
                <Cloud />
                {cfg.profiles.find((p: Item) => p.id === cfg.active)?.model ||
                  t('Cấu hình AI', 'Configure AI')}
              </button>
            </div>
          </div>
        </main>
      ) : (
        <div className="workspace">
          <nav>
            {tabs.map(([key, Icon, title]) => (
              <button className={view === key ? 'on' : ''} key={key} onClick={() => run(() => tab(key))}>
                <Icon />
                {title}
              </button>
            ))}
          </nav>
          <div className="desk">
            <div className="upper">
              <aside className="library scroll">
                <div className="sectionTitle">
                  <strong>{current[2]}</strong>
                  <small>{view === 'media' ? doc.library.length + ' files' : ''}</small>
                </div>
                {section()}
              </aside>
              <main className="monitor">
                <div className="monitorHead">
                  <div className="flex gap-2 items-center">
                    <span className="live" />
                    {doc.output.ratio} · {doc.output.fps} fps
                  </div>
                  <div className="flex gap-1">
                    <button
                      className="cropOpen"
                      disabled={cropIndex < 0}
                      onClick={openCrop}
                      title={t('Chọn và căn từng ảnh chưa khóa', 'Reframe individual unlocked photos')}
                    >
                      <Crop />
                      {t('Cắt ảnh', 'Crop')}
                    </button>
                    <button
                      className={compare ? 'active' : ''}
                      onClick={() => side(!compare)}
                      title={t('So sánh', 'Compare')}
                    >
                      <Layers3 />
                    </button>
                    <button title="Inspector" onClick={() => inspect(!inspector)}>
                      <PanelRight />
                    </button>
                  </div>
                </div>
                <div className="screens">
                  {hasRef && (
                    <section>
                      <video
                        ref={ref}
                        src={cache(doc.ref.proxy)}
                        muted={!!doc.preview}
                        playsInline
                        onTimeUpdate={(e) => {
                          if (playing && !doc.preview) at(e.currentTarget.currentTime);
                        }}
                        onEnded={() => {
                          if (!doc.preview) stop();
                        }}
                      />
                      <span>Reference</span>
                    </section>
                  )}
                  <section>
                    {doc.preview ? (
                      <video
                        ref={res}
                        src={cache(doc.preview.file)}
                        playsInline
                        onTimeUpdate={(e) => {
                          if (playing) at(e.currentTarget.currentTime);
                        }}
                        onEnded={stop}
                        onError={() =>
                          fail(
                            t(
                              'Thiếu proxy. Hãy bấm Dựng thử để tạo lại.',
                              'Missing proxy. Render a new preview.',
                            ),
                          )
                        }
                      />
                    ) : still ? (
                      <img src={'data:image/jpeg;base64,' + still} />
                    ) : collage ? null : (
                      <div className="frameEmpty">
                        <button
                          onClick={() => run(() => (complete ? preview(doc) : addMedia(undefined, true)))}
                        >
                          <ImagePlus />
                          <b>{complete ? t('Dựng thử', 'Render preview') : 'Quick Edit'}</b>
                          <small>
                            {complete
                              ? t('Xem toàn bộ timeline', 'Preview the timeline')
                              : t('Chọn media và tự dựng', 'Add media & auto-edit')}
                          </small>
                        </button>
                      </div>
                    )}
                    {collage && (!playing || (!doc.preview && !still)) && (
                      <LayoutPicker
                        doc={doc}
                        selected={index}
                        pick={(i) => run(() => replaceSlot(i))}
                        overlay={!!(doc.preview || still)}
                        t={t}
                      />
                    )}
                    <span>
                      {still && !doc.preview
                        ? t('Khung hình', 'Still')
                        : collage && !doc.preview
                          ? t('Chọn từng ô', 'Pick a slot')
                          : 'Result'}
                    </span>
                  </section>
                </div>
                <div className="controls">
                  <button
                    onClick={() => {
                      stop();
                      seek(0);
                    }}
                  >
                    <SkipBack />
                  </button>
                  <button disabled={!hasRef && !doc.preview} className="play" onClick={togglePlay}>
                    {playing ? <Pause /> : <Play />}
                  </button>
                  <input
                    aria-label="Time"
                    type="range"
                    min={0}
                    max={duration(doc)}
                    step={0.01}
                    value={time}
                    onChange={(e) => {
                      stop();
                      seek(+e.target.value);
                    }}
                  />
                  <button
                    title={t('Xem khung hình tại con trỏ', 'Render current frame')}
                    disabled={!complete}
                    onClick={() =>
                      run(async () => {
                        const data = await api('still', { doc, time });
                        if (doc.preview) change({ ...doc, preview: null });
                        setStill(data);
                      })
                    }
                  >
                    <ScanLine />
                  </button>
                </div>
              </main>
              {inspector && (
                <Inspector
                  doc={doc}
                  index={index}
                  change={change}
                  t={t}
                  time={time}
                  select={select}
                  crop={c && photos.has(c.src) ? openCrop : undefined}
                />
              )}
            </div>
            <Timeline doc={doc} time={time} seek={seek} change={change} select={choose} sel={index} t={t} />
          </div>
        </div>
      )}
      {modal === 'editTitle' && doc && editingTitle && (
        <Dialog title={t('Chỉnh lớp chữ', 'Edit title')} onClose={() => show('')}>
          <div className="settings">
            {editingTitle.layer.text !== undefined && (
              <TitleFields
                t={t}
                value={editingTitle.layer}
                set={(layer) => editTitle({ ...editingTitle, layer })}
              />
            )}
            {['start', 'end'].map((k, i) => (
              <NumberBox
                key={k}
                label={i ? t('Đến giây', 'End (s)') : t('Từ giây', 'Start (s)')}
                value={editingTitle.layer[k]}
                max={duration(doc)}
                set={(v) => editTitle({ ...editingTitle, layer: { ...editingTitle.layer, [k]: v } })}
              />
            ))}
          </div>
          <div className="actions">
            <button onClick={() => show('')}>{t('Hủy', 'Cancel')}</button>
            <button
              className="lime"
              disabled={
                editingTitle.layer.start >= editingTitle.layer.end || editingTitle.layer.text?.trim() === ''
              }
              onClick={() => {
                const { index, layer } = editingTitle;
                show('');
                seek(layer.start);
                changeAndRender(
                  { ...doc, titles: doc.titles.map((s: Item, i: number) => (i === index ? layer : s)) },
                  layer.start,
                );
              }}
            >
              {t('Áp dụng', 'Apply')}
            </button>
          </div>
        </Dialog>
      )}
      {modal === 'title' && doc && titleFrame && (
        <TitleEditor
          sample={titleFrame}
          duration={duration(doc)}
          t={t}
          cancel={() => show('')}
          apply={(layer) => {
            show('');
            const at = time >= layer.start && time < layer.end ? time : layer.start;
            seek(at);
            changeAndRender({ ...doc, titles: [...(doc.titles || []), layer] }, at);
          }}
        />
      )}
      {modal === 'crop' && doc && cropIndex >= 0 && (
        <CropEditor
          doc={doc}
          initial={cropIndex}
          time={time}
          t={t}
          cancel={() => show('')}
          apply={applyCrop}
        />
      )}
      {modal === 'music' && doc && (
        <Dialog title={t('Kho nhạc online', 'Online music')} onClose={() => show('')}>
          <MusicLibrary t={t} reference={doc.ref.audio ? doc.ref.path : undefined} onImport={(selection) => run(async () => {
            const song = await api('key' in selection ? 'musicImport' : 'musicInsert', { ...selection, confirmed: true });
            change({ ...doc, song, music: song.path });
            show('');
            say(t('Đã chọn nhạc. Bấm Dựng thử để nghe cùng video.', 'Music applied. Render a preview to listen.'));
            await reload();
          })} />
        </Dialog>
      )}
      {modal === 'settings' && (
        <Dialog title={t('Cài đặt', 'Settings')} onClose={() => show('')}>
          <Settings
            cfg={cfg}
            update={config}
            t={t}
            run={run}
            cacheSize={cacheMB}
            setSize={setMB}
            reload={reload}
          />
        </Dialog>
      )}
      {modal === 'export' && (
        <Dialog title={t('Xuất MP4', 'Export MP4')} onClose={() => show('')}>
          <Output value={out} set={options} t={t} />
          <div className="actions">
            <span className="dim">{cfg.Exports}</span>
            <button onClick={() => addJob(false)}>
              <Plus />
              {t('Xếp hàng', 'Queue')}
            </button>
            <button className="lime" onClick={() => addJob(true)}>
              <Download />
              {t('Xuất ngay', 'Render')}
            </button>
          </div>
        </Dialog>
      )}
      {progress && (
        <div className="shade top">
          <div className="progress">
            <LoaderCircle className="spin" />
            <div className="grow">
              <b>{progress.stage}</b>
              {progress.total > 0 && (
                <>
                  <progress value={progress.done} max={progress.total} />
                  <small>
                    {progress.done} / {progress.total}
                  </small>
                </>
              )}
            </div>
            <button onClick={() => api('cancel')}>{t('Hủy', 'Cancel')}</button>
          </div>
        </div>
      )}
      {(notice || error) && (
        <div role="status" className={'toast ' + (error ? 'err' : '')}>
          {error || notice}
          <button
            onClick={() => {
              fail('');
              say('');
            }}
          >
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
