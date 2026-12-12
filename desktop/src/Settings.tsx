import React, { useState } from 'react';
import { api, pick } from './bridge';
import { T, Item } from './editor';
import { Toggle, NumberBox } from './Inspector';
import { FolderOpen, HardDrive, KeyRound, Plus, Trash2, CheckCircle2, RefreshCcw } from 'lucide-react';
export const providers: Record<string, string> = {
  OpenAI: 'https://api.openai.com/v1',
  Gemini: 'https://generativelanguage.googleapis.com/v1beta',
  OpenRouter: 'https://openrouter.ai/api/v1',
  Xing: '',
  Custom: '',
};
export const newProfile = () => ({
  name: 'OpenAI',
  base: providers.OpenAI,
  model: '',
  key: '',
  gemini: false,
  fallback: false,
});
export function Settings({
  cfg,
  update,
  t,
  run,
  cacheSize,
  setSize,
  reload,
}: {
  cfg: Item;
  update: (n: Item) => void;
  t: T;
  run: (f: () => Promise<any>) => void;
  cacheSize: number;
  setSize: (n: number) => void;
  reload: () => void;
}) {
  const [profile, set] = useState<Item>(cfg.profiles.find((p: Item) => p.id === cfg.active) || newProfile());
  const [models, list] = useState<string[]>([]),
    [result, report] = useState('');
  const save = async () => {
    const data = await api('profile', { profile });
    update(data);
    set(data.profiles.find((p: Item) => p.id === data.active) || newProfile());
    return data;
  };
  const settings = async (values: Item) => {
    update(await api('settings', { values }));
    reload();
  };
  return (
    <div className="settings scroll">
      <h2>
        <KeyRound />
        {t('Nhà cung cấp AI', 'AI providers')}
      </h2>
      <div className="flex gap-2 flex-wrap">
        {cfg.profiles.map((p: Item) => (
          <button
            className={profile.id === p.id ? 'active' : ''}
            key={p.id}
            onClick={() => {
              set(p);
              list([]);
              report('');
            }}
          >
            {p.id === cfg.active ? '● ' : ''}
            {p.name} · {p.model}
          </button>
        ))}
        <button
          onClick={() => {
            set(newProfile());
            list([]);
            report('');
          }}
        >
          <Plus />
          {t('Thêm', 'Add')}
        </button>
      </div>
      <div className="formgrid mt-3">
        <label>
          API
          <select
            value={profile.name}
            onChange={(e) => {
              set({
                ...newProfile(),
                name: e.target.value,
                gemini: e.target.value === 'Gemini',
                base: providers[e.target.value],
              });
              report('');
              list([]);
            }}
          >
            {Object.keys(providers).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Base URL
          <input
            value={profile.base}
            type="url"
            onChange={(e) => set({ ...profile, base: e.target.value })}
          />
        </label>
        <label>
          API key
          <input
            autoComplete="off"
            type="password"
            value={profile.key || ''}
            placeholder={profile.hasKey ? '•••••••• (Windows DPAPI)' : ''}
            onChange={(e) => set({ ...profile, key: e.target.value })}
          />
        </label>
        <label>
          Model
          <input
            list="models"
            value={profile.model}
            onChange={(e) => set({ ...profile, model: e.target.value })}
          />
          <datalist id="models">
            {models.map((m) => (
              <option value={m} key={m} />
            ))}
          </datalist>
        </label>
      </div>
      <Toggle
        label={t('Cho phép dùng làm API dự phòng khi phân tích', 'Allow as fallback for vision requests')}
        value={profile.fallback}
        set={(v) => set({ ...profile, fallback: v })}
      />
      <div className="flex gap-2 flex-wrap">
        <button
          className="lime"
          onClick={() =>
            run(async () => {
              await save();
              report(t('Đã lưu và kích hoạt', 'Saved and active'));
            })
          }
        >
          {t('Lưu & sử dụng', 'Save & use')}
        </button>
        <button
          onClick={() =>
            run(async () => {
              await save();
              const models = await api('models');
              list(models);
              report(models.length + ' models');
            })
          }
        >
          <RefreshCcw />
          Models
        </button>
        <button
          onClick={() =>
            run(async () => {
              await save();
              const res = await api('test');
              update(res.settings);
              report(t('Đã xác minh ảnh thử', 'Image probe passed'));
            })
          }
        >
          <CheckCircle2 />
          Test vision
        </button>
        {profile.id && (
          <button
            onClick={() =>
              run(async () => {
                const c = await api('profile', { profile: { id: profile.id, delete: true } });
                update(c);
                set(newProfile());
                report('');
              })
            }
          >
            <Trash2 />
          </button>
        )}
      </div>
      <p>{result}</p>
      <p>
        {cfg.calls} requests · {cfg.tokens} tokens ·{' '}
        {cfg.cost ? '$' + cfg.cost.toFixed(5) : t('Chưa có dữ liệu chi phí', 'Cost not reported')}
      </p>
      <p>
        {t(
          'Kiểm tra gửi một ảnh màu tự tạo. Phân tích Vision chỉ gửi các khung được chọn khi bạn yêu cầu. Xing và Custom dùng chuẩn OpenAI.',
          'Test sends a generated color image. Vision sends selected frames only on request. Xing and Custom use the OpenAI protocol.',
        )}
      </p>
      <h2>
        <HardDrive />
        {t('Bộ nhớ & xử lý', 'Storage & processing')}
      </h2>
      {['Projects', 'Cache', 'Temp', 'Exports', 'Models'].map((key) => (
        <div key={key} className="pathrow">
          <b>{key}</b>
          <span>{cfg[key]}</span>
          <button
            onClick={() =>
              run(async () => {
                const path = await pick('folder');
                if (path) await settings({ [key]: path });
              })
            }
          >
            <FolderOpen />
          </button>
        </div>
      ))}
      <p>
        {t(
          'Chọn thư mục cha. Thao tác đổi cache yêu cầu phân tích lại để tạo proxy mới.',
          'Choose a parent folder. Changing cache requires regenerating proxies.',
        )}
      </p>
      <NumberBox
        label={t('Giới hạn cache (MB)', 'Cache limit (MB)')}
        value={cfg.limit}
        set={(limit) => run(() => settings({ limit }))}
        min={128}
        max={65536}
        step={128}
      />
      <NumberBox
        label={t('Số lần tối ưu tối đa', 'Max optimization passes')}
        min={1}
        max={5}
        step={1}
        value={cfg.maxPasses}
        set={(maxPasses) => run(() => settings({ maxPasses }))}
      />
      <button
        onClick={() =>
          run(async () => {
            if (
              confirm(
                t('Xóa proxy, ảnh thu nhỏ và bản xem thử?', 'Clear cached proxies, thumbnails and previews?'),
              )
            )
              setSize(await api('clear'));
          })
        }
      >
        <Trash2 />
        {t('Dọn cache', 'Clear cache')} · {cacheSize} MB
      </button>
    </div>
  );
}
export function Output({ value, set, t }: { value: Item; set: (o: Item) => void; t: T }) {
  return (
    <div className="settings">
      <div className="flex gap-2 flex-wrap">
        {['Facebook Story', 'Instagram Story', 'Reels', 'TikTok'].map((s, i) => (
          <button
            key={s}
            onClick={() =>
              set({
                ...value,
                ratio: '9:16',
                size: 1080,
                fps: 30,
                codec: 'h264',
                bitrate: [8, 10, 12, 14][i],
              })
            }
          >
            {s}
          </button>
        ))}
      </div>
      {Object.entries({
        ratio: ['9:16', '16:9', '1:1', '4:5'],
        codec: ['h264', 'hevc'],
        size: [720, 1080, 1440, 2160],
        fps: [24, 30, 60],
      }).map(([k, choices], i) => (
        <label key={k} className="field">
          {[t('Tỷ lệ', 'Aspect ratio'), 'Codec', t('Độ phân giải', 'Resolution'), 'FPS'][i]}
          <select
            value={value[k]}
            onChange={(e) => set({ ...value, [k]: i < 2 ? e.target.value : +e.target.value })}
          >
            {choices.map((v) => (
              <option value={v} key={v}>
                {v === 'hevc'
                  ? 'H.265'
                  : v === 'h264'
                    ? 'H.264'
                    : v === 1440
                      ? '1440p · 2K'
                      : v === 2160
                        ? '2160p · 4K'
                        : v}
              </option>
            ))}
          </select>
        </label>
      ))}
      <NumberBox
        label="Bitrate (Mbps)"
        value={value.bitrate}
        min={1}
        max={150}
        step={1}
        set={(bitrate) => set({ ...value, bitrate })}
      />
      <Toggle
        label="Intel Quick Sync • CPU fallback"
        value={value.gpu}
        set={(gpu) => set({ ...value, gpu })}
      />
    </div>
  );
}
