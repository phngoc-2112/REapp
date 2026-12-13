import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, LoaderCircle, Play, Plus, Sparkles } from 'lucide-react';
import { api } from './bridge';
import type { T } from './editor';

export type Track = { key: string; source: 'viet' | 'free' | 'local' | 'tiktok' };
export type Selection = { token: string; start: number; length: number };
type Detail = {
  token: string;
  title: string;
  wave: number[];
  duration: number;
  suggestions: Record<number, number>;
};
const stamp = (s: number) => Math.floor(s / 60) + ':' + (s % 60).toFixed(2).padStart(5, '0');

export function MusicHighlight({
  track,
  t,
  back,
  insert,
}: {
  track: Track;
  t: T;
  back: () => void;
  insert: (selection: Selection) => Promise<void>;
}) {
  const [info, setInfo] = useState<Detail>();
  const [start, setStart] = useState(0);
  const [seconds, setSeconds] = useState(15);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const version = useRef(0);
  const length = Math.min(seconds, info?.duration ?? seconds);

  function resetPreview() {
    version.current++;
    audio.current?.pause();
    audio.current?.removeAttribute('src');
    audio.current?.load();
    setError('');
    setLoading(false);
  }
  async function preview(selection: Selection) {
    resetPreview();
    const id = version.current;
    setLoading(true);
    try {
      const data = await api('musicExcerpt', selection);
      if (version.current !== id || !audio.current) return;
      audio.current.src = 'data:audio/mpeg;base64,' + data;
      await audio.current.play().catch(() => {}); // Native play control remains available.
    } catch {
      if (id === version.current)
        setError(t('Không đọc được đoạn này. Hãy chọn mốc khác.', 'Try another starting point.'));
    } finally {
      if (id === version.current) setLoading(false);
    }
  }
  useEffect(() => {
    let closed = false;
    let token = '';
    const player = audio.current;
    api('musicPrepare', { ...track, consent: true })
      .then((detail: Detail) => {
        token = detail.token;
        if (closed) {
          api('musicRelease', { token });
          return;
        }
        setInfo(detail);
        const start = detail.suggestions[15];
        setStart(start);
        preview({ token, start, length: Math.min(15, detail.duration) });
      })
      .catch((reason: Error) => {
        if (!closed)
          setError(
            track.source === 'tiktok'
              ? reason.message === 'TikTok size'
                ? t('Video vượt 64 MB. Hãy chọn tệp trên máy.', 'Video exceeds 64 MB. Choose a local file.')
                : t(
                    'Không đọc được tiếng từ link này. Kiểm tra link video, quyền tải và âm thanh, hoặc chọn tệp bạn có quyền dùng.',
                    'Cannot read audio. Check the video link, download permissions and audio, or select an authorized file.',
                  )
              : t(
                  'Chưa đọc được nhạc. Hãy kiểm tra mạng, tệp hoặc chọn bài khác.',
                  'Could not read music. Check your connection or try another track.',
                ),
          );
      });
    return () => {
      closed = true;
      version.current++;
      player?.pause();
      if (token) api('musicRelease', { token });
    };
  }, [track]);
  function choose(next: number) {
    resetPreview();
    setSeconds(next);
    setStart(info!.suggestions[next]);
  }
  function save() {
    if (!info) return;
    audio.current?.pause();
    if (
      confirm(
        t(
          'Chèn đoạn này vào video? Nhạc chỉ giữ trong RAM. Hãy xuất video trước khi thoát ứng dụng.',
          'Insert this excerpt? Music stays in memory. Export your video before exiting the app.',
        ) +
          '\n\n' +
          info.title +
          ' · ' +
          stamp(start) +
          ' – ' +
          stamp(start + length),
      )
    )
      insert({ token: info.token, start, length });
  }
  return (
    <section className="musicCut scroll">
      <button className="quiet" onClick={back}>
        <ArrowLeft />
        {t('Trở lại kho nhạc', 'Back to music')}
      </button>
      {!info && !error && (
        <p className="musicEmpty">
          <LoaderCircle className="spin" />
          {track.source === 'tiktok'
            ? t('Đang đọc video TikTok và tìm đoạn nổi bật…', 'Reading TikTok video and finding a highlight…')
            : t('Đang tìm đoạn nổi bật…', 'Finding a highlight…')}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {info && (
        <>
          <h2>{info.title}</h2>
          <p className="dim">
            {t(
              'Gợi ý dựa trên độ lớn âm thanh. Kéo thanh trượt để chọn đúng đoạn bạn thích.',
              'Suggested by audio energy. Drag the slider to choose another section.',
            )}
          </p>
          <div className="musicTools">
            {[15, 30, 60].map((n) => (
              <button
                key={n}
                disabled={n > 15 && info.duration < n}
                className={seconds === n ? 'active' : ''}
                onClick={() => choose(n)}
              >
                {n === 15 ? Math.min(n, info.duration) : n}s
              </button>
            ))}
            <button className="quiet" onClick={() => choose(seconds)}>
              <Sparkles />
              {t('Đoạn gợi ý', 'Suggested start')}
            </button>
          </div>
          <div
            className="cutWave"
            onClick={(e) => {
              const bounds = e.currentTarget.getBoundingClientRect();
              resetPreview();
              setStart(
                Math.max(
                  0,
                  Math.min(
                    info.duration - length,
                    Math.round(((e.clientX - bounds.left) / bounds.width) * info.duration * 4) / 4,
                  ),
                ),
              );
            }}
          >
            {info.wave.map((v, i) => (
              <i key={i} style={{ height: Math.max(3, v * 100) + '%' }} />
            ))}
            <span
              style={{
                left: (start / info.duration) * 100 + '%',
                width: (length / info.duration) * 100 + '%',
              }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={info.duration - length}
            step={0.25}
            value={start}
            aria-label={t('Bắt đầu đoạn nhạc', 'Start of excerpt')}
            onChange={(e) => {
              resetPreview();
              setStart(+e.target.value);
            }}
          />
          <div className="musicMeta">
            <strong>
              {stamp(start)} – {stamp(start + length)}
            </strong>
            <small>
              {t('Nguồn', 'Source')} · {stamp(info.duration)}
            </small>
          </div>
        </>
      )}
      <audio controls ref={audio} hidden={!info} />
      {info && (
        <>
          <div className="musicTools">
            <button disabled={loading} onClick={() => preview({ token: info.token, start, length })}>
              {loading ? <LoaderCircle className="spin" /> : <Play />}
              {t('Nghe đoạn đã chọn', 'Play excerpt')}
            </button>
            <button className="lime" onClick={save}>
              <Plus />
              {t('Chèn đoạn này', 'Insert excerpt')}
            </button>
          </div>
          <p className="dim">
            {track.source === 'local' || track.source === 'tiktok'
              ? t(
                  'Chỉ dùng nhạc bạn có quyền sử dụng. Phân tích tối đa 10 phút đầu.',
                  'Use music you have rights to. Analysis covers the first 10 minutes.',
                )
              : t(
                  'CC BY 4.0 · Ghi công tác giả và nêu các chỉnh sửa khi đăng video. Thông tin ghi công sẽ hiện ở mục Âm thanh.',
                  'CC BY 4.0 · Credit the artist and mention edits when publishing. See Audio for credits.',
                )}
          </p>
        </>
      )}
    </section>
  );
}
