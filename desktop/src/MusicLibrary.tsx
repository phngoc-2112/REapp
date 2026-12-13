import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  ExternalLink,
  FileAudio,
  Link2,
  LoaderCircle,
  Play,
  RefreshCcw,
  Search,
  Square,
} from 'lucide-react';
import { api, pick } from './bridge';
import { MusicHighlight, type Track, type Selection } from './MusicHighlight';
import type { T } from './editor';

type Source = 'tiktok' | 'viet' | 'free';
type Song = { key: string; title: string; detail: string };
type Catalog = { stale: boolean; songs: Song[] };
const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim();

export function MusicLibrary({
  t,
  reference,
  onImport,
}: {
  t: T;
  reference?: string;
  onImport: (selection: { key: string } | Selection) => Promise<void>;
}) {
  const [source, setSource] = useState<Source>('tiktok');
  const [track, select] = useState<Track>();
  const [link, setLink] = useState('');
  const [keyword, setKeyword] = useState('');
  const [catalog, setCatalog] = useState<Catalog>();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(50);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sample, setSample] = useState('');
  const [waiting, setWaiting] = useState(false);
  const player = useRef<HTMLAudioElement>(null);
  const request = useRef(0);
  const playback = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const needle = fold(query);
  const matches = (catalog?.songs ?? []).filter(
    (s) => !needle || fold(s.title + ' ' + s.detail).includes(needle),
  );

  function stop() {
    playback.current++;
    player.current?.pause();
    player.current?.removeAttribute('src');
    player.current?.load();
    setSample('');
    setWaiting(false);
  }
  function search(value: string) {
    stop();
    setQuery(value);
    setLimit(50);
    list.current?.scrollTo(0, 0);
  }
  async function load(next: Source, refresh = false) {
    const id = ++request.current;
    if (!refresh) {
      setCatalog(undefined);
      search('');
    } else stop();
    setSource(next);
    setError('');
    setLoading(next !== 'tiktok');
    if (next === 'tiktok') return;
    try {
      const data = await api('musicCatalog', { source: next, refresh });
      if (request.current === id) setCatalog(data);
    } catch {
      if (request.current === id)
        setError(
          t(
            'Chưa lấy được danh sách. Kiểm tra mạng và thử lại.',
            'Cannot load music. Check your connection and retry.',
          ),
        );
    } finally {
      if (request.current === id) setLoading(false);
    }
  }
  useEffect(() => {
    const audio = player.current;
    return () => {
      request.current++;
      playback.current++;
      audio?.pause();
      audio?.removeAttribute('src');
      audio?.load();
    };
  }, [track]);
  async function open(source: string, key?: string) {
    stop();
    setError('');
    try {
      await api('musicLink', { source, key });
    } catch {
      setError(t('Không mở được liên kết.', 'Cannot open this link.'));
    }
  }
  function sampleError() {
    stop();
    setError(
      t(
        'Không phát được bài này. Hãy thử lại hoặc chọn bài khác.',
        'Cannot play this sample. Retry or choose another track.',
      ),
    );
  }
  async function listen(key: string) {
    stop();
    if (sample === key) return;
    const id = playback.current;
    setSample(key);
    setWaiting(true);
    setError('');
    try {
      const data = await api('musicSample', { key });
      if (id !== playback.current || !player.current) return;
      player.current.src = 'data:audio/mpeg;base64,' + data;
      await player.current.play();
      if (id === playback.current) setWaiting(false);
    } catch {
      if (id === playback.current) sampleError();
    }
  }
  async function local() {
    stop();
    const files = await pick('music');
    if (files.length) select({ source: 'local', key: files[0] });
  }
  function choose(song: Song, full = false) {
    stop();
    const action = full ? t('Dùng cả bài', 'Use the full song') : t('Tìm đoạn nổi bật', 'Find a highlight');
    if (
      !confirm(
        action +
          ' · ' +
          song.title +
          '\n\n' +
          t(
            'Cho phép đọc nhạc qua mạng vào RAM (tệp tối đa 20 MB)? Không lưu tệp nhạc. Hãy ghi công khi đăng video.',
            'Stream music into memory (up to 20 MB)? No music file is saved. Credit the artist when publishing.',
          ),
      )
    )
      return;
    if (full) onImport({ key: song.key });
    else select({ source, key: song.key });
  }
  function fromTikTok() {
    const url = link.match(/https:\/\/(?:(?:www|m|vm|vt)\.)?tiktok\.com\/[^\s]+/i)?.[0];
    if (!url) {
      setError(
        t(
          'Dán liên kết video TikTok bắt đầu bằng https://',
          'Paste a TikTok video link starting with https://',
        ),
      );
      return;
    }
    setError('');
    if (
      confirm(
        t(
          'Bạn có quyền dùng âm thanh này và cho phép đọc video TikTok qua mạng vào RAM (tối đa 64 MB)? Không lưu video gốc hay tệp nhạc. Đoạn đã chọn sẽ mất khi thoát ứng dụng.',
          'Do you have rights to the audio and allow reading this TikTok video into memory (up to 64 MB)? No source video or audio file will be saved. The clip expires when you exit.',
        ) +
          '\n\n' +
          url.split('?')[0],
      )
    )
      select({ source: 'tiktok', key: url });
  }

  if (track)
    return (
      <div className="onlineMusic">
        <MusicHighlight t={t} track={track} back={() => select(undefined)} insert={onImport} />
      </div>
    );

  return (
    <div className="onlineMusic">
      <audio
        ref={player}
        onEnded={stop}
        onError={(e) => {
          if (e.currentTarget.hasAttribute('src')) sampleError();
        }}
      />
      <div className="musicTabs">
        {(['tiktok', 'viet', 'free'] as const).map((id) => (
          <button key={id} aria-pressed={source === id} disabled={source === id} onClick={() => load(id)}>
            {id === 'tiktok'
              ? 'TikTok'
              : id === 'viet'
                ? t('Nhạc Việt', 'Vietnamese')
                : t('Quốc tế', 'International')}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {source === 'tiktok' ? (
        <div className="tikAudio scroll">
          <section>
            <h2>{t('Chèn âm thanh từ video TikTok', 'Add audio from a TikTok video')}</h2>
            <p className="dim">
              {t(
                'Dán link video công khai có bật tải và bạn có quyền dùng âm thanh. Đoạn trích giữ cả nhạc, lời thoại và tiếng nền.',
                'Paste a public video link with downloads enabled and audio you can reuse. The clip includes speech and background sounds.',
              )}
            </p>
            <form
              className="musicTools"
              onSubmit={(e) => {
                e.preventDefault();
                fromTikTok();
              }}
            >
              <label>
                <Link2 />
                <input
                  aria-label="TikTok URL"
                  type="text"
                  value={link}
                  autoComplete="off"
                  maxLength={4096}
                  placeholder="https://www.tiktok.com/@…/video/…"
                  onChange={(e) => {
                    setLink(e.target.value);
                    setError('');
                  }}
                />
              </label>
              <button className="lime" disabled={!link.trim()}>
                <Play />
                {t('Chọn đoạn', 'Choose clip')}
              </button>
            </form>
            <div className="tikNote">
              <AudioLines />
              {t(
                'Nghe thử 15, 30 hoặc 60 giây. Chỉ giữ nhạc trong RAM đến khi thoát ứng dụng.',
                'Preview 15, 30 or 60 seconds. Music stays in memory until you exit.',
              )}
            </div>
          </section>
          <section>
            <h2>{t('Tìm nhạc trên TikTok', 'Find music on TikTok')}</h2>
            <p className="dim">
              {t(
                'Mở TikTok trong trình duyệt, sao chép link video rồi dán vào ô trên.',
                'Open TikTok in your browser and paste a video link above.',
              )}
            </p>
            <form
              className="musicTools"
              onSubmit={(e) => {
                e.preventDefault();
                open('tiktok', keyword.trim());
              }}
            >
              <label>
                <Search />
                <input
                  type="search"
                  value={keyword}
                  maxLength={100}
                  aria-label={t('Từ khóa', 'Keywords')}
                  placeholder={t('Tên bài, ca sĩ hoặc đoạn lời…', 'Song, artist or lyrics…')}
                  onChange={(e) => setKeyword(e.target.value)}
                />
              </label>
              <button disabled={!keyword.trim()}>
                {t('Tìm trên TikTok', 'Search TikTok')} <ExternalLink />
              </button>
            </form>
            <div className="musicChips">
              {['Nhạc trend Việt', 'Remix Việt', 'V-Pop', 'Lofi Việt'].map((label) => (
                <button key={label} onClick={() => open('tiktok', label)}>
                  {label}
                  <ExternalLink />
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>{t('Âm thanh có sẵn', 'Audio you already have')}</h2>
            <div className="musicTools">
              {reference && (
                <button onClick={() => select({ source: 'local', key: reference })}>
                  <AudioLines />
                  {t('Dùng tiếng video mẫu', 'Use reference audio')}
                </button>
              )}
              <button onClick={local}>
                <FileAudio />
                {t('Chọn video hoặc nhạc', 'Choose video or audio')}
              </button>
            </div>
          </section>
        </div>
      ) : (
        <>
          <div className="musicTools">
            <label>
              <Search />
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder={
                  source === 'viet'
                    ? t('Tên bài, V-Pop, Acoustic, Ballad…', 'Title, V-Pop, Acoustic, Ballad…')
                    : t('Tên bài, BPM, tâm trạng…', 'Title, BPM, mood…')
                }
              />
            </label>
            <button disabled={loading} onClick={() => load(source, true)}>
              {loading ? <LoaderCircle className="spin" /> : <RefreshCcw />}
              {t('Làm mới', 'Refresh')}
            </button>
          </div>
          <div className="musicMeta">
            <strong>
              {source === 'viet' ? 'Linh Hương Linux · CC BY 4.0' : 'Incompetech · Kevin MacLeod'}
            </strong>
            <small>{catalog && matches.length + t(' bài', ' tracks')}</small>
          </div>
          <p className="dim">
            {t(
              'Chọn Highlight để nghe và chèn đoạn nhạc. Nhạc chỉ có trong phiên này. Khi đăng video, hãy ghi công tác giả.',
              'Preview and insert a highlight for this session. Credit the artist when publishing.',
            )}
          </p>
          {catalog?.stale && (
            <p role="status">
              {t(
                'Chưa cập nhật được. Đang hiển thị danh sách cũ.',
                'Refresh failed. Showing previous results.',
              )}
            </p>
          )}
          <div className="musicResults scroll" ref={list}>
            {loading && !catalog && (
              <div className="musicEmpty" role="status">
                {t('Đang lấy danh sách…', 'Loading music…')}
              </div>
            )}
            {!loading && catalog && !matches.length && (
              <div className="musicEmpty">{t('Không tìm thấy bài phù hợp.', 'No matching tracks.')}</div>
            )}
            {matches.slice(0, limit).map((song) => (
              <div key={song.key} className="musicRow">
                {source === 'free' && (
                  <button
                    className="musicListen"
                    aria-label={
                      (sample === song.key ? t('Dừng ', 'Stop ') : t('Nghe thử ', 'Preview ')) + song.title
                    }
                    onClick={() => listen(song.key)}
                  >
                    {sample === song.key ? (
                      waiting ? (
                        <LoaderCircle className="spin" />
                      ) : (
                        <Square />
                      )
                    ) : (
                      <Play />
                    )}
                  </button>
                )}
                <div>
                  <strong>{song.title}</strong>
                  <small>{song.detail}</small>
                </div>
                <button onClick={() => choose(song)}>
                  <Play /> Highlight
                </button>
                {source === 'viet' ? (
                  <button title="Internet Archive" onClick={() => open('viet', song.key)}>
                    <ExternalLink />
                  </button>
                ) : (
                  <button onClick={() => choose(song, true)}>{t('Cả bài', 'Full song')}</button>
                )}
              </div>
            ))}
            {matches.length > limit && (
              <button className="wide" onClick={() => setLimit(limit + 50)}>
                {t('Xem thêm', 'Show more')}
              </button>
            )}
          </div>
        </>
      )}
      <div className="musicFooter">
        {source === 'tiktok' ? (
          <>
            <button className="quiet" onClick={() => open('trends')}>
              {t('Xu hướng TikTok Việt Nam', 'TikTok trends in Vietnam')}
              <ExternalLink />
            </button>
            <button className="quiet" onClick={() => open('youtube')}>
              YouTube Audio Library
              <ExternalLink />
            </button>
          </>
        ) : (
          <>
            <button onClick={local}>{t('Chọn highlight từ tệp', 'Clip a local file')}</button>
            {source === 'free' && (
              <button className="quiet" onClick={() => open('credits')}>
                {t('Cách ghi công', 'How to credit')}
                <ExternalLink />
              </button>
            )}
            <button className="quiet" onClick={() => open('license')}>
              CC BY 4.0
              <ExternalLink />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
