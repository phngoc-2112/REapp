const webHosts = ['capcut.com', 'capcut.net'];
const mediaHosts = [
  'capcutvod.com',
  'capcut.com',
  'byteoversea.com',
  'bytevcloud.com',
  'ibytedtos.com',
  'capcutstatic.com',
  'tiktokcdn.com',
  'byteicdn.com',
];
export function safeURL(input, media = false) {
  let u;
  try {
    u = new URL(input);
  } catch {
    throw Error('Hãy nhập liên kết CapCut đầy đủ, bắt đầu bằng https://');
  }
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    !(media ? mediaHosts : webHosts).some((h) => u.hostname === h || u.hostname.endsWith('.' + h))
  )
    throw Error(media ? 'Máy chủ video này chưa được hỗ trợ.' : 'Chỉ hỗ trợ liên kết HTTPS của CapCut.');
  return u;
}
async function download(input, media) {
  const limit = media ? 90 * 1024 * 1024 : 6 * 1024 * 1024;
  const signal = AbortSignal.timeout(media ? 45000 : 22000);
  let url = safeURL(input, media);
  for (let i = 0; i < 7; i++) {
    const r = await fetch(url, { redirect: 'manual', signal, headers: { 'accept-language': 'vi,en;q=0.8' } });
    if (r.status >= 300 && r.status < 400 && r.headers.has('location')) {
      await r.body?.cancel();
      url = safeURL(new URL(r.headers.get('location'), url), media);
      continue;
    }
    if (!r.ok)
      throw Error(
        'CapCut không cho tải ' +
          (media ? 'video xem trước' : 'trang mẫu') +
          ' (HTTP ' +
          r.status +
          '). Hãy thử một mẫu công khai khác.',
      );
    const data = [];
    let size = 0;
    for await (const chunk of r.body) {
      size += chunk.length;
      if (size > limit) throw Error('Nội dung vượt giới hạn tải xuống.');
      data.push(chunk);
    }
    return Buffer.concat(data);
  }
  throw Error('Liên kết chuyển hướng quá nhiều lần.');
}
const entities = (s) => s.replaceAll('&amp;', '&').replaceAll('&#39;', "'").replaceAll('&quot;', '"');
export function parsePage(html) {
  const raw = html.match(/<script[^>]*\bid=["']__MODERN_ROUTER_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  let detail;
  if (raw) {
    const loaders = JSON.parse(raw).loaderData || {};
    detail = Object.values(loaders).find((obj) => obj?.templateDetail)?.templateDetail;
  }
  const og = (name) =>
    entities(html.match(new RegExp('property="og:' + name + '"\\s+content="([^"]+)', 'i'))?.[1] || '');
  const video = detail?.videoUrl || og('video:url');
  if (!video)
    throw Error('Không tìm thấy video xem trước công khai. Hãy kiểm tra link mẫu hoặc thử mẫu khác.');
  const count = Number(detail?.segmentAmount || 0);
  if (count > 60) throw Error('Bản này hỗ trợ tối đa 60 ảnh.');
  if (detail?.templateDuration > 120500) throw Error('Bản này hỗ trợ tối đa 2 phút.');
  return {
    video,
    count: Number.isInteger(count) && count > 0 ? count : 0,
    features: detail?.capabilityName || [],
    title: (detail?.title || og('title').replace(/^CapCut template: */i, '') || 'Mẫu mới')
      .trim()
      .slice(0, 120),
    author: String(detail?.author?.name || '').slice(0, 60),
    width: Number(detail?.videoWidth || og('video:width') || 720),
    height: Number(detail?.videoHeight || og('video:height') || 1280),
    duration: (Number(detail?.templateDuration) || 0) / 1000,
  };
}
export async function loadSource(link) {
  const info = parsePage((await download(link, false)).toString('utf8'));
  const bytes = await download(info.video, true);
  return { info, bytes };
}
