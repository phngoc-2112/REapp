import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadSource } from './lib/source.js';
import { inspect, render } from './lib/media.js';
const port = Number(process.env.PORT || 4317),
  host = '127.0.0.1:' + port;
const files = {
  '/': 'index.html',
  '/app.js': 'app.js',
  '/geometry.js': 'geometry.js',
  '/style.css': 'style.css',
  '/icons.svg': 'icons.svg',
};
let busy = false;
createServer(async (req, res) => {
  const send = (status, type, data) => {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'",
    });
    res.end(data);
  };
  const json = (status, body) => send(status, 'application/json; charset=utf-8', JSON.stringify(body));
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host))
    return json(403, { error: 'Chỉ xử lý trên máy này.' });
  const path = new URL(req.url, 'http://' + host).pathname;
  if (req.method === 'GET' && Object.hasOwn(files, path)) {
    const name = files[path],
      type = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }[
        name.split('.').at(-1)
      ];
    try {
      return send(
        200,
        type + '; charset=utf-8',
        await readFile(new URL('./public/' + name, import.meta.url)),
      );
    } catch {
      return json(404, {});
    }
  }
  if (req.method !== 'POST' || !['/analyze', '/export'].includes(path) || req.headers['x-khung'] !== '1')
    return json(404, {});
  if (busy) return json(429, { error: 'Máy đang xử lý một yêu cầu khác. Vui lòng thử lại sau.' });
  busy = true;
  try {
    const max = path === '/analyze' ? 8192 : 120e6;
    let n = 0;
    const chunks = [];
    for await (const chunk of req) {
      n += chunk.length;
      if (n > max) throw Error('Dữ liệu tải lên quá lớn.');
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    if (path === '/analyze') {
      const { link } = JSON.parse(body.toString('utf8'));
      json(200, await inspect(await loadSource(link)));
    } else {
      const form = await new Response(body, {
        headers: { 'content-type': req.headers['content-type'] },
      }).formData();
      send(200, 'video/mp4', await render(form));
    }
  } catch (e) {
    const msg =
      e.name === 'TimeoutError'
        ? 'Máy chủ video phản hồi quá chậm. Hãy thử lại.'
        : e.message === 'fetch failed'
          ? 'Không kết nối được máy chủ video. Hãy kiểm tra mạng.'
          : e.message;
    json(400, { error: msg });
  } finally {
    busy = false;
  }
}).listen(port, '127.0.0.1', () => console.log('Khung Studio  http://' + host));
