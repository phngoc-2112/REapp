import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import ffmpeg from 'ffmpeg-static';
import { analyze } from './detect.js';
import { scenes } from '../public/geometry.js';

async function temp(run) {
  const dir = await mkdtemp(join(tmpdir(), 'khung-'));
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
function processMedia(dir, args, max = 90e6) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      ['-nostdin', '-hide_banner', '-threads', '3', '-protocol_whitelist', 'file,pipe', ...args],
      { cwd: dir, windowsHide: true, timeout: 100000 },
    );
    const chunks = [];
    let size = 0,
      log = '';
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size <= max) chunks.push(chunk);
      else child.kill();
    });
    child.stderr.on('data', (chunk) => {
      log = (log + chunk.toString()).slice(-12000);
    });
    child.on('error', () => reject(Error('Không khởi động được FFmpeg. Hãy chạy npm install lại.')));
    child.on('close', (code) => {
      if (code !== 0 || size > max) {
        console.error(log.slice(-520));
        reject(Error('Không đọc được tệp hoặc quá thời gian xử lý. Hãy kiểm tra định dạng và thời lượng.'));
      } else resolve({ data: Buffer.concat(chunks), log });
    });
  });
}
export async function inspect({ info, bytes }) {
  return temp(async (dir) => {
    await writeFile(join(dir, 'input.mp4'), bytes);
    const ratio = info.width / info.height;
    if (!Number.isFinite(ratio) || ratio < 0.22 || ratio > 4) throw Error('Tỷ lệ video chưa được hỗ trợ.');
    const w = ratio >= 1 ? 384 : Math.round(384 * ratio),
      h = ratio >= 1 ? Math.round(384 / ratio) : 384;
    const fps = Math.max(1, Math.min(8, Math.floor(200 / (info.duration || 120))));
    const { data, log } = await processMedia(
      dir,
      [
        '-f',
        'mov',
        '-i',
        'input.mp4',
        '-an',
        '-sn',
        '-t',
        '120',
        '-vf',
        'fps=' + fps + ',scale=' + w + ':' + h + ':flags=area',
        '-pix_fmt',
        'rgb24',
        '-f',
        'rawvideo',
        'pipe:1',
      ],
      110e6,
    );
    const time = log.match(/Duration: (\d+):(\d+):([\d.]+)/);
    const step = w * h * 3,
      frames = [];
    for (let i = 0; i + step <= data.length; i += step) frames.push(data.subarray(i, i + step));
    if (!frames.length) throw Error('Video xem trước không có khung hình.');
    const duration = time
      ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3])
      : info.duration || frames.length / fps;
    if (duration > 120.5) throw Error('Mẫu dài quá 2 phút.');
    const result = analyze(frames, w, h, info.count, duration, fps, info.features);
    const times = scenes(result.count, duration, result.changes);
    const pictures = times.map((end, i) => {
      const t = ((times[i - 1] || 0) + end) * 0.5;
      return frames[Math.min(frames.length - 1, Math.floor(t * fps))].toString('base64');
    });
    return {
      ...result,
      w,
      h,
      ratio,
      title: info.title,
      author: info.author,
      times,
      pictures,
      reported: info.count,
    };
  });
}
export async function render(form) {
  const images = form.getAll('frame'),
    times = JSON.parse(form.get('times') || '[]'),
    song = form.get('song');
  const length = Array.isArray(times) ? times.reduce((a, b) => a + b, 0) : 0;
  if (
    !images.length ||
    images.length > 60 ||
    images.length !== times.length ||
    times.some((t) => !Number.isFinite(t) || t < 1 / 60) ||
    !Number.isFinite(length) ||
    length > 121
  )
    throw Error('Thời lượng hoặc số cảnh không hợp lệ.');
  return temp(async (dir) => {
    const manifest = [];
    let end = 0,
      last = 0;
    for (const [i, file] of images.entries()) {
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes[0] !== 255 || bytes[1] !== 216 || bytes.length > 8e6) throw Error('Khung hình không hợp lệ.');
      await writeFile(join(dir, i + '.jpg'), bytes);
      end += times[i];
      const frame = Math.max(last + 1, Math.round(end * 30));
      manifest.push(
        'file ' + i + '.jpg',
        'option framerate 30',
        'duration ' + ((frame - last) / 30).toFixed(8),
      );
      last = frame;
    }
    manifest.push('file ' + (images.length - 1) + '.jpg', 'option framerate 30');
    await writeFile(join(dir, 'frames.txt'), manifest.join('\n') + '\n');
    const args = ['-f', 'concat', '-safe', '0', '-i', 'frames.txt'];
    if (song) {
      const audio = Buffer.from(await song.arrayBuffer());
      if (audio.length > 40e6) throw Error('Nhạc nền tối đa 40 MB.');
      await writeFile(join(dir, 'music'), audio);
      args.push(
        '-protocol_whitelist',
        'file,pipe',
        '-format_whitelist',
        'mp3,wav,mov,ogg,flac,aac,matroska,webm',
        '-stream_loop',
        '-1',
        '-i',
        'music',
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
      );
    }
    args.push(
      '-vf',
      'fps=30,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-tune',
      'stillimage',
      '-threads',
      '4',
      '-crf',
      '17',
      '-t',
      String(last / 30),
      '-movflags',
      '+faststart',
      'output.mp4',
    );
    await processMedia(dir, args);
    return readFile(join(dir, 'output.mp4'));
  });
}
