import { unit, clamp, bounds, splitGrid, cut, area } from './geometry.js';
const $ = (id) => document.getElementById(id);
const paths = {
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 1 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 1 0 7 7l2-2',
  x: 'M6 6l12 12M6 18 18 6',
  scan: 'M3 9V5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2h-4m-6 0H5a2 2 0 0 1-2-2v-4M3 12h18',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  upload: 'M12 16V3M7 8l5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  grid: 'M3 3h18v18H3zM3 11h18M13 3v8M9 11v10',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  photo: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h1v1h-1z',
  plus: 'M5 12h14M12 5v14',
  reset: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  eye: 'M2 12Q12 -4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  play: 'M7 4v16l13-8z',
  pause: 'M8 5v14M16 5v14',
  type: 'M4 7V4h16v3M12 4v16M8 20h8',
  music: 'M9 17V5l12-2v12M9 17c0 5-7 5-7 1 0-3 4-4 7-3M21 15c0 5-7 5-7 1 0-3 4-4 7-3',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
};
const icon = (k) =>
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="' +
  (k === 'play' ? 'currentColor' : 'none') +
  '" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8" aria-hidden="true"><path d="' +
  paths[k] +
  '"/></svg>';
for (const i of document.querySelectorAll('[data-i]')) i.innerHTML = icon(i.dataset.i);
const sample = 'https://www.capcut.com/tv2/ZSGM1GMKp/';
const ctx = $('preview').getContext('2d'),
  audio = new Audio();
audio.loop = true;
let project,
  refs = [],
  slots = [],
  polys = [],
  edits = [],
  idx = 0,
  time = 0,
  playing = false,
  compare = false,
  marks = true,
  drag = null,
  target = null,
  song = null,
  caption = [0.5, 0.5],
  textBox,
  notifyTimer,
  anim,
  base = 0,
  guide = null,
  guideTimer;
const empty = () => ({ zoom: 1, x: 0, y: 0 });
const sequence = () => $('mode').value === 'sequence';
const format = (t) =>
  String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const current = () => {
  const n = project.times.findIndex((t) => time < t);
  return n < 0 ? slots.length - 1 : n;
};
const size = (r, s) => (r >= 1 ? [s, Math.round(s / r / 2) * 2] : [Math.round((s * r) / 2) * 2, s]);
const message = (text, error = false) => {
  clearTimeout(notifyTimer);
  $('notice').hidden = false;
  $('notice').textContent = text;
  $('notice').classList.toggle('error', error);
  notifyTimer = setTimeout(() => ($('notice').hidden = true), error ? 9000 : 4000);
};
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'x-khung': '1' }, body });
  if (!r.ok) throw Error((await r.json()).error || 'Không xử lý được yêu cầu.');
  return r;
}
function reference(base64, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d'),
    image = c.createImageData(w, h),
    data = atob(base64);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    image.data[j] = data.charCodeAt(i);
    image.data[j + 1] = data.charCodeAt(i + 1);
    image.data[j + 2] = data.charCodeAt(i + 2);
    image.data[j + 3] = 255;
  }
  c.putImageData(image, 0, 0);
  return canvas;
}
function resetMusic() {
  audio.pause();
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.removeAttribute('src');
  song = null;
  $('audio').querySelector('span').textContent = 'Chọn tệp nhạc';
  $('removeSong').hidden = true;
  $('song').value = '';
}
async function analyze() {
  if ($('analyze').disabled) return;
  pause();
  if (slots.some((s) => s.image) || song || $('caption').value) {
    $('confirm').showModal();
    const yes = await new Promise(
      (resolve) => ($('confirm').onclose = () => resolve($('confirm').returnValue === 'ok')),
    );
    if (!yes) return;
  }
  const link = $('url').value.trim();
  $('editor').hidden = true;
  $('start').hidden = false;
  $('start').classList.add('busy');
  $('notice').hidden = true;
  $('analyze').disabled =
    $('url').disabled =
    $('clear').disabled =
    $('export').disabled =
    $('example').hidden =
      true;
  $('welcome').textContent = 'Đang đọc video mẫu…';
  $('loadingText').textContent = 'Tìm đường chia ảnh và thời điểm chuyển cảnh';
  try {
    const data = await (await post('/analyze', JSON.stringify({ link }))).json();
    const pictures = data.pictures.map((p) => reference(p, data.w, data.h));
    delete data.pictures;
    slots.forEach((s) => s.image?.close());
    refs = pictures;
    project = data;
    guide = null;
    slots = Array.from({ length: data.count }, empty);
    edits = data.lines.map(() => [0, 0]);
    time = idx = 0;
    compare = false;
    marks = true;
    resetMusic();
    caption = [0.5, 0.5];
    $('caption').value = '';
    $('fonts').hidden = true;
    $('title').textContent = data.title;
    $('author').textContent = data.author ? 'bởi ' + data.author : '';
    $('duration').textContent = Number(data.duration.toFixed(2)) + ' giây';
    $('ratio').textContent =
      { 0.5625: '9:16', 1.7778: '16:9', '1.0000': '1:1', '0.8000': '4:5' }[data.ratio.toFixed(4)] ||
      data.w + ' × ' + data.h;
    $('seek').max = data.duration;
    $('total').textContent = format(data.duration);
    [$('preview').width, $('preview').height] = size(data.ratio, 1280);
    $('mode').replaceChildren();
    if (data.polys.length === data.count && data.count > 1)
      $('mode').add(new Option('Ghép ảnh theo mẫu', 'collage'));
    if (data.count > 1) $('mode').add(new Option('Lưới đều', 'grid'));
    $('mode').add(new Option(data.count === 1 ? 'Một ảnh toàn khung' : 'Ảnh nối tiếp', 'sequence'));
    $('mode').value = data.mode === 'collage' && data.polys.length !== data.count ? 'grid' : data.mode;
    $('line').replaceChildren(
      ...data.lines.map((l, i) => new Option((l.axis ? 'Ngang ' : 'Dọc ') + (i + 1), i)),
    );
    $('confidence').textContent =
      data.count === 1
        ? 'Một vùng ảnh toàn khung.'
        : data.mode === 'sequence'
          ? 'Mốc chuyển ảnh ước tính từ video. Chọn từng ảnh để chỉnh mốc.'
          : data.polys.length === data.count
            ? 'Đã nhận diện ' + data.count + ' vùng. Có thể chỉnh từng đường chia.'
            : 'Chưa xác định đủ đường chia. Đang gợi ý lưới đều.';
    setLayout();
  } catch (e) {
    message(e.message + (project ? ' Đang giữ bản dựng trước.' : ''), true);
    $('welcome').textContent = 'Chưa đọc được mẫu';
    $('loadingText').textContent = 'Dán link TikTok hoặc CapCut công khai khác hoặc thử mẫu bên dưới.';
  } finally {
    $('start').classList.remove('busy');
    $('start').hidden = !!project;
    $('editor').hidden = !project;
    $('analyze').disabled = $('url').disabled = $('clear').disabled = $('example').hidden = false;
    if (project) {
      resize();
      refresh();
    }
  }
}
function rebuild(highlight = -1) {
  if (sequence()) return slots.map(unit);
  if ($('mode').value === 'grid') return splitGrid(slots.length, project.ratio);
  const parts = [unit()];
  for (const [i, l] of project.lines.entries()) {
    const [shift, tilt] = edits[i],
      p = parts[l.index];
    const pieces = cut(p, l.axis, l.start + shift - tilt / 2, l.end + shift + tilt / 2);
    if (pieces.some((piece) => piece.length < 3 || area(piece) < 0.009)) return null;
    if (i === highlight) guide = pieces[0].filter((point) => pieces[1].includes(point));
    parts.splice(l.index, 1, ...pieces);
  }
  return parts;
}
function setLayout() {
  guide = null;
  polys = rebuild();
  pause();
  $('lineTools').hidden = $('mode').value !== 'collage';
  readLine();
  for (const s of slots) {
    s.x = s.y = 0;
    s.zoom = 1;
  }
  select(0);
  refresh();
}
function readLine() {
  if (!edits.length) return;
  const values = edits[Number($('line').value)];
  $('offset').value = values[0] * 100;
  $('angle').value = values[1] * 100;
}
function editLine() {
  const i = Number($('line').value),
    old = edits[i];
  edits[i] = [+$('offset').value / 100, +$('angle').value / 100];
  const next = rebuild(i);
  if (!next) {
    edits[i] = old;
    readLine();
    guide = null;
    draw();
    return;
  }
  clearTimeout(guideTimer);
  guideTimer = setTimeout(() => {
    guide = null;
    draw();
  }, 1500);
  compare = false;
  polys = next;
  refresh();
}
function resize() {
  if (!project) return;
  const rect = $('stage').getBoundingClientRect(),
    width = Math.min(rect.width - 24, (rect.height - 8) * project.ratio);
  $('surface').style.width = width + 'px';
  $('surface').style.height = width / project.ratio + 'px';
}
new ResizeObserver(resize).observe($('stage'));
function pathOf(poly, w, h) {
  const p = new Path2D();
  poly.forEach(([x, y], i) => (i ? p.lineTo(x * w, y * h) : p.moveTo(x * w, y * h)));
  p.closePath();
  return p;
}
function paint(c, index, output = false) {
  const { width: w, height: h } = c.canvas;
  const showRef = compare && !output;
  c.fillStyle = '#111416';
  c.fillRect(0, 0, w, h);
  if (!output) c.drawImage(refs[sequence() ? index : 0], 0, 0, w, h);
  textBox = null;
  if (showRef) return;
  for (const [i, slot] of slots.entries()) {
    if (sequence() && i !== index) continue;
    const p = pathOf(polys[i], w, h);
    if (slot.image) {
      const [l, t, r, b] = bounds(polys[i]),
        im = slot.image;
      const scale = Math.max((w * (r - l)) / im.width, (h * (b - t)) / im.height) * slot.zoom;
      const sw = im.width * scale,
        sh = im.height * scale;
      const x = clamp(((l + r) * w) / 2 - sw / 2 + slot.x * w, r * w - sw, l * w),
        y = clamp(((t + b) * h) / 2 - sh / 2 + slot.y * h, b * h - sh, t * h);
      slot.x = (x + sw / 2) / w - (l + r) / 2;
      slot.y = (y + sh / 2) / h - (t + b) / 2;
      c.save();
      c.clip(p);
      c.fillStyle = '#111416';
      c.fillRect(0, 0, w, h);
      c.drawImage(im, x, y, sw, sh);
      c.restore();
    }
    if (!output && !playing && marks && idx === i && !sequence()) {
      c.strokeStyle = '#adffda';
      c.lineWidth = w * 0.008;
      c.stroke(p);
    }
  }
  if (!output && !playing && guide?.length === 2) {
    c.strokeStyle = '#ffdc88';
    c.lineWidth = w * 0.008;
    c.stroke(pathOf(guide, w, h));
  }
  const text = $('caption').value.trim();
  if (text) {
    c.save();
    const lines = text.split('\n'),
      sz = (Math.min(w, h) * Number($('fontSize').value)) / 100;
    c.font = 'bold ' + sz + 'px ' + $('family').value;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = $('color').value;
    c.shadowColor = '#0008';
    c.shadowBlur = sz * 0.12;
    c.shadowOffsetY = sz * 0.05;
    const longest = Math.min(0.96, Math.max(...lines.map((line) => c.measureText(line).width / w))),
      height = (lines.length * sz * 1.1) / h;
    const cx = clamp(caption[0], longest / 2, 1 - longest / 2),
      cy = clamp(caption[1], height / 2, 1 - height / 2);
    lines.forEach((line, i) =>
      c.fillText(line, w * cx, h * cy + (i - (lines.length - 1) / 2) * sz * 1.1, w * 0.96),
    );
    textBox = [cx, cy, longest, height];
    c.restore();
  }
}
function draw() {
  if (!project) return;
  paint(ctx, current());
  $('numbers').hidden = compare || !marks || playing;
  $('compare').classList.toggle('active', compare);
  $('compare').querySelector('span').textContent = compare ? 'Về bản dựng' : 'Đối chiếu ảnh mẫu';
  $('markers').querySelector('span').textContent = marks ? 'Ẩn số ảnh' : 'Hiện số ảnh';
  $('now').textContent = format(time);
  $('seek').value = time;
}
function updateControls() {
  const s = slots[idx];
  $('selected').textContent = 'Ảnh ' + (idx + 1);
  $('zoom').disabled = $('recenter').disabled = !s.image;
  $('zoom').value = Math.round(s.zoom * 100);
  $('scale').textContent = $('zoom').value + '%';
  $('timing').hidden = !sequence() || idx === slots.length - 1;
  $('end').value = project.times[idx].toFixed(2);
  for (const [i, node] of [...$('slots').children].entries()) node.classList.toggle('active', i === idx);
  for (const [i, node] of [...$('numbers').children].entries()) {
    node.classList.toggle('active', i === idx);
    node.hidden = sequence() && i !== idx;
  }
}
function select(i, seek = true) {
  idx = i;
  if (seek && sequence()) {
    pause();
    time = project.times[i - 1] || 0;
  }
  updateControls();
  draw();
}
function refresh() {
  const count = slots.filter((s) => s.image).length;
  $('counter').textContent = count + ' / ' + slots.length;
  $('export').disabled = count !== slots.length;
  $('replaceHint').textContent =
    count === slots.length
      ? 'Đã thay đủ ảnh. Bạn có thể xuất MP4.'
      : 'Ảnh mẫu chỉ dùng để đối chiếu. Thay đủ ' + slots.length + ' ảnh để xuất video.';
  $('slots').replaceChildren();
  $('numbers').replaceChildren();
  slots.forEach((s, i) => {
    const [l, t, r, b] = bounds(polys[i]),
      row = document.createElement('div'),
      thumb = document.createElement('canvas');
    thumb.width = 96;
    thumb.height = 106;
    const c = thumb.getContext('2d'),
      im = s.image || refs[sequence() ? i : 0];
    if (!s.image)
      c.drawImage(im, l * im.width, t * im.height, (r - l) * im.width, (b - t) * im.height, 0, 0, 96, 106);
    else {
      const scale = Math.max(96 / im.width, 106 / im.height);
      c.drawImage(
        im,
        (96 - im.width * scale) / 2,
        (106 - im.height * scale) / 2,
        im.width * scale,
        im.height * scale,
      );
    }
    row.className = 'slot' + (s.image ? ' filled' : '');
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    const info = document.createElement('div'),
      name = document.createElement('span'),
      desc = document.createElement('small');
    name.textContent = 'Ảnh ' + (i + 1);
    desc.textContent =
      s.name ||
      (sequence()
        ? (project.times[i - 1] || 0).toFixed(1) + ' – ' + project.times[i].toFixed(1) + ' giây'
        : 'Chưa thay ảnh');
    info.append(name, desc);
    row.append(thumb, info);
    const btn = document.createElement('button');
    btn.innerHTML = icon(s.image ? 'reset' : 'plus');
    btn.title = 'Chọn ảnh ' + (i + 1);
    btn.onclick = (e) => {
      e.stopPropagation();
      pick(i);
    };
    row.append(btn);
    row.onclick = () => {
      select(i);
      if (!s.image) pick(i);
    };
    row.onkeydown = (e) => {
      if (e.target === row && e.key === 'Enter') row.click();
    };
    row.ondragover = (e) => e.preventDefault();
    row.ondrop = (e) => {
      e.preventDefault();
      loadPhotos(e.dataTransfer.files, i);
    };
    $('slots').append(row);
    const mark = document.createElement('button');
    mark.textContent = i + 1;
    mark.title = 'Chọn ảnh ' + (i + 1);
    mark.style.left = (l + r) * 50 + '%';
    mark.style.top = (t + b) * 50 + '%';
    mark.onclick = () => {
      select(i);
      if (!s.image) pick(i);
    };
    $('numbers').append(mark);
  });
  updateControls();
  draw();
}
function pick(i) {
  target = i;
  $('files').value = '';
  $('files').click();
}
async function loadPhotos(files, start) {
  const source = slots;
  const order =
    start === null
      ? slots.flatMap((s, i) => (s.image ? [] : [i]))
      : slots.map((_, i) => (i + start) % slots.length);
  if (!order.length) order.push(...slots.keys());
  let first,
    failed = 0;
  for (const file of Array.from(files)) {
    if (!order.length) break;
    try {
      if (!/^image\/(jpeg|png|webp|avif|bmp)$/.test(file.type)) throw Error();
      let image = await createImageBitmap(file);
      if (Math.max(image.width, image.height) > 3000) {
        const resizeWidth = Math.round((3000 * image.width) / Math.max(image.width, image.height));
        const smaller = await createImageBitmap(image, { resizeWidth, resizeQuality: 'high' });
        image.close();
        image = smaller;
      }
      if (source !== slots) {
        image.close();
        return;
      }
      const i = order.shift();
      first ??= i;
      slots[i].image?.close();
      slots[i] = { ...empty(), image, name: file.name };
    } catch {
      failed++;
    }
  }
  if (failed) message('Không đọc được ' + failed + ' ảnh. Hãy dùng JPG, PNG hoặc WebP.', true);
  compare = false;
  select(first ?? idx);
  refresh();
}
function pause() {
  playing = false;
  cancelAnimationFrame(anim);
  audio.pause();
  $('play').innerHTML = icon('play');
  if (project) draw();
}
function syncAudio() {
  if (song && Number.isFinite(audio.duration)) {
    audio.currentTime = time % audio.duration;
    audio.play().catch(() => message('Không phát được tệp nhạc.', true));
  }
}
function play() {
  if (playing) {
    pause();
    return;
  }
  if (time >= project.duration) time = 0;
  playing = true;
  $('play').innerHTML = icon('pause');
  base = performance.now() - time * 1000;
  syncAudio();
  function tick() {
    const before = current();
    time = Math.min(project.duration, (performance.now() - base) / 1000);
    if (sequence() && idx !== current()) select(current(), false);
    if (before !== current() || !$('numbers').hidden) draw();
    $('now').textContent = format(time);
    $('seek').value = time;
    if (time >= project.duration) pause();
    else anim = requestAnimationFrame(tick);
  }
  draw();
  tick();
}
const point = (e) => {
  const rect = $('preview').getBoundingClientRect();
  return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
};
$('preview').onpointerdown = (e) => {
  if (compare) return;
  pause();
  const [x, y] = point(e);
  $('preview').setPointerCapture(e.pointerId);
  if (textBox && Math.abs(x - textBox[0]) < textBox[2] / 2 && Math.abs(y - textBox[1]) < textBox[3] / 2) {
    drag = { x, y, text: true };
    return;
  }
  const i = sequence() ? current() : polys.findIndex((p) => ctx.isPointInPath(pathOf(p, 1, 1), x, y));
  if (i < 0) return;
  select(i, false);
  drag = { x, y, tap: !slots[i].image };
};
$('preview').onpointermove = (e) => {
  if (!drag) return;
  const [x, y] = point(e),
    s = slots[idx];
  if (drag.text) caption = [clamp(caption[0] + x - drag.x), clamp(caption[1] + y - drag.y)];
  else if (s.image) {
    s.x += x - drag.x;
    s.y += y - drag.y;
  }
  drag.x = x;
  drag.y = y;
  draw();
};
$('preview').onpointerup = () => {
  if (drag?.tap) pick(idx);
  drag = null;
};
$('preview').onpointercancel = () => (drag = null);
$('files').onchange = (e) => loadPhotos(e.target.files, target);
$('add').onclick = () => pick(null);
$('add').ondragover = (e) => {
  e.preventDefault();
  $('add').classList.add('drag');
};
$('add').ondragleave = () => $('add').classList.remove('drag');
$('add').ondrop = (e) => {
  e.preventDefault();
  $('add').classList.remove('drag');
  loadPhotos(e.dataTransfer.files, null);
};
$('resetPhotos').onclick = () => {
  if (slots.some((s) => s.image) && confirm('Bỏ các ảnh bạn đã chọn khỏi bản dựng?')) {
    slots.forEach((s) => s.image?.close());
    slots = slots.map(empty);
    refresh();
  }
};
$('recenter').onclick = () => {
  Object.assign(slots[idx], empty());
  updateControls();
  draw();
};
$('zoom').oninput = (e) => {
  slots[idx].zoom = e.target.value / 100;
  updateControls();
  draw();
};
$('mode').onchange = setLayout;
$('line').onchange = () => {
  readLine();
  editLine();
};
$('angle').oninput = $('offset').oninput = editLine;
$('lineReset').onclick = () => {
  $('angle').value = $('offset').value = 0;
  editLine();
};
$('end').onchange = (e) => {
  if (idx >= slots.length - 1) return;
  project.times[idx] = clamp(
    +e.target.value,
    (project.times[idx - 1] || 0) + 0.05,
    project.times[idx + 1] - 0.05,
  );
  select(idx);
  refresh();
};
$('compare').onclick = () => {
  compare = !compare;
  draw();
};
$('markers').onclick = () => {
  marks = !marks;
  draw();
};
$('play').onclick = play;
$('seek').oninput = (e) => {
  pause();
  time = +e.target.value;
  if (sequence()) select(current(), false);
  else draw();
};
for (const id of ['caption', 'family', 'fontSize', 'color'])
  $(id).oninput = () => {
    compare = false;
    $('fonts').hidden = !$('caption').value.trim();
    draw();
  };
$('audio').onclick = () => $('song').click();
$('removeSong').onclick = resetMusic;
$('song').onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 40e6) return message('Vui lòng chọn nhạc dưới 40 MB.', true);
  resetMusic();
  song = file;
  audio.src = URL.createObjectURL(file);
  audio.onloadedmetadata = () => {
    if (playing) syncAudio();
  };
  $('audio').querySelector('span').textContent = file.name;
  $('removeSong').hidden = false;
};
$('export').onclick = async () => {
  pause();
  $('editor').inert = true;
  $('export').disabled = $('analyze').disabled = true;
  $('export').textContent = 'Đang xuất…';
  try {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = size(project.ratio, 1920);
    const c = canvas.getContext('2d'),
      form = new FormData(),
      times = sequence() ? project.times : [project.duration];
    form.append('times', JSON.stringify(times.map((t, i) => t - (times[i - 1] || 0))));
    if (song) form.append('song', song);
    for (let i = 0; i < times.length; i++) {
      paint(c, i, true);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96));
      form.append('frame', blob, i + '.jpg');
    }
    const blob = await (await post('/export', form)).blob(),
      link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'Khung - ' + project.title.replace(/[\\/:*?"<>|]/g, '') + '.mp4';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    message('Đã xuất MP4 • ' + canvas.width + ' × ' + canvas.height);
  } catch (e) {
    message(e.message, true);
  } finally {
    $('editor').inert = false;
    $('export').disabled = $('analyze').disabled = false;
    $('export').innerHTML = icon('download') + 'Xuất MP4';
    draw();
  }
};
$('source').onsubmit = (e) => {
  e.preventDefault();
  analyze();
};
$('clear').onclick = () => {
  $('url').value = '';
  $('url').focus();
};
$('example').onclick = () => {
  $('url').value = sample;
  analyze();
};
$('url').value = sample;
analyze();
