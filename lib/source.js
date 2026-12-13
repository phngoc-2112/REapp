const webHosts = ['capcut.com', 'capcut.net'];
const tiktokPages = ['www.tiktok.com', 'tiktok.com', 'm.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'];
const mediaHosts = [
  'capcutvod.com',
  'capcut.com',
  'byteoversea.com',
  'bytevcloud.com',
  'ibytedtos.com',
  'capcutstatic.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'tiktokv.com',
  'byteicdn.com',
];
export function safeURL(input, media = false) {
  let u;
  try {
    u = new URL(input);
  } catch {
    throw Error('Hãy nhập liên kết đầy đủ, bắt đầu bằng https://');
  }
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    !(
      (media ? mediaHosts : webHosts).some((h) => u.hostname === h || u.hostname.endsWith('.' + h)) ||
      (media ? /^v\d+[-a-z0-9]*\.tiktok\.com$/.test(u.hostname) : tiktokPages.includes(u.hostname))
    )
  )
    throw Error(
      media ? 'Máy chủ video này chưa được hỗ trợ.' : 'Chỉ hỗ trợ liên kết HTTPS của CapCut và TikTok.',
    );
  return u;
}
async function download(input, media, session) {
  const limit = media ? 90 * 1024 * 1024 : 6 * 1024 * 1024;
  const signal = AbortSignal.timeout(media ? 45000 : 22000);
  let url = safeURL(input, media);
  for (let i = 0; i < 7; i++) {
    const headers = { 'accept-language': 'vi,en;q=0.8' };
    if (session) {
      headers['user-agent'] =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
      if (media) headers.referer = 'https://www.tiktok.com/';
      if (url.hostname.endsWith('.tiktok.com') && session.cookie) headers.cookie = session.cookie;
    }
    const r = await fetch(url, { redirect: 'manual', signal, headers });
    if (session && !media && tiktokPages.includes(url.hostname)) {
      session.page = url;
      session.cookie = r.headers
        .getSetCookie()
        .filter((c) => /;\s*domain=\.?tiktok\.com(;|$)/i.test(c) && /;\s*path=\/(;|$)/i.test(c))
        .map((c) => c.split(';')[0])
        .join('; ');
    }
    if (r.status >= 300 && r.status < 400 && r.headers.has('location')) {
      await r.body?.cancel();
      url = safeURL(new URL(r.headers.get('location'), url), media);
      continue;
    }
    if (!r.ok || (media && /text\/html|application\/json/i.test(r.headers.get('content-type')))) {
      await r.body?.cancel();
      throw Error(
        (session ? 'TikTok' : 'CapCut') +
          ' không cho tải ' +
          (media ? 'video xem trước' : 'trang mẫu') +
          ' (HTTP ' +
          r.status +
          '). Hãy thử một mẫu công khai khác.',
      );
    }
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
export function parsePage(html, page) {
  if (page && tiktokPages.includes(page.hostname)) {
    const raw = html.match(
      /<script[^>]*\bid=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i,
    )?.[1];
    const error = Error('Không đọc được video TikTok. Hãy kiểm tra liên kết và quyền xem công khai.');
    let item;
    try {
      item = JSON.parse(raw).__DEFAULT_SCOPE__['webapp.video-detail'].itemInfo.itemStruct;
    } catch {
      throw error;
    }
    const id = page.pathname.match(/\/video\/(\d+)/)?.[1];
    const v = item?.video;
    if (!v || item.privateItem || (id && String(item.id) !== id) || !(v.playAddr || v.downloadAddr))
      throw error;
    if (v.duration > 120.5) throw Error('Bản này hỗ trợ tối đa 2 phút.');
    return {
      video: safeURL(v.playAddr || v.downloadAddr, true).href,
      title: String(item.desc || 'TikTok ' + item.id)
        .trim()
        .slice(0, 120),
      author: String(item.author?.uniqueId || '').slice(0, 60),
      width: Number(v.width),
      height: Number(v.height),
      duration: Number(v.duration),
      count: 0,
      features: [],
    };
  }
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
  const session = tiktokPages.includes(safeURL(link).hostname) ? {} : null;
  const html = (await download(link, false, session)).toString('utf8');
  const info = parsePage(html, session?.page);
  const bytes = await download(info.video, true, session);
  return { info, bytes };
}
