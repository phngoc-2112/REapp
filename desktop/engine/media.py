import base64
import hashlib
import html
import http.cookiejar
import json
import re
import subprocess as sp
import tempfile
import time
import urllib.request as net
from urllib.error import HTTPError, URLError
from pathlib import Path
from urllib.parse import urlsplit

import cv2 as cv
import numpy as np
from PIL import Image, ImageOps
from store import APP, check, directory, fingerprint, progress

cv.setNumThreads(2)
FF = str(APP / "bin/ffmpeg.exe")
PROBE = str(APP / "bin/ffprobe.exe")
IMAGES = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".avif"}


def proc(args, **kw):
    return sp.Popen([str(a) for a in args], creationflags=sp.CREATE_NO_WINDOW, **kw)


def execute(args, timeout=180, payload=None):
    child = proc(args, stdin=sp.PIPE if payload is not None else None, stdout=sp.PIPE, stderr=sp.PIPE)
    start = time.monotonic()
    try:
        while True:
            check()
            if time.monotonic() - start > timeout:
                raise TimeoutError("Media timeout")
            try:
                out, err = child.communicate(input=payload, timeout=0.25)
                break
            except sp.TimeoutExpired:
                payload = None
                continue
        if child.returncode:
            raise ValueError(err.decode("utf8", "replace")[-350:] or "Cannot decode media")
        return out
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()


def ff(*args):
    return execute(
        [
            FF,
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-y",
            "-threads",
            "2",
            "-protocol_whitelist",
            "file,pipe",
            *args,
        ]
    )


def probe(path):
    if not Path(path).is_file():
        raise ValueError("File unavailable: " + str(path))
    data = json.loads(
        execute(
            [
                PROBE,
                "-v",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-show_streams",
                "-show_format",
                "-of",
                "json",
                path,
            ]
        )
    )
    streams = data["streams"]
    v = next(
        (
            x
            for x in streams
            if x["codec_type"] == "video" and not x.get("disposition", {}).get("attached_pic")
        ),
        {},
    )
    a = next((x for x in streams if x["codec_type"] == "audio"), {})
    rate = v.get("avg_frame_rate", "0/1").split("/")
    fps = float(rate[0]) / max(1, float(rate[-1]))
    width, height = v.get("width", 0), v.get("height", 0)
    if any(int(s.get("rotation", 0)) % 180 for s in v.get("side_data_list", [])):
        width, height = height, width
    return dict(
        path=str(path),
        name=Path(path).name,
        w=width,
        h=height,
        codec=v.get("codec_name"),
        audio=a.get("codec_name"),
        fps=fps or 30,
        duration=float(data["format"].get("duration", 0) or 0),
        hash=fingerprint(path),
    )


def read_image(path):
    with Image.open(path) as src:
        return cv.cvtColor(np.array(ImageOps.exif_transpose(src).convert("RGB")), cv.COLOR_RGB2BGR)


def jpg(frame, quality=86):
    return cv.imencode(".jpg", frame, [cv.IMWRITE_JPEG_QUALITY, quality])[1].tobytes()


def sample_jpeg(path, t):
    return base64.b64encode(
        ff(
            "-ss",
            max(0, t),
            "-i",
            path,
            "-frames:v",
            1,
            "-vf",
            "scale=448:448:force_original_aspect_ratio=decrease",
            "-f",
            "mjpeg",
            "pipe:1",
        )
    ).decode()


def proxy(info):
    path = info["path"]
    name = "re-proxy-" + info["hash"] + ".mp4"
    out = directory("Cache") / name
    if not out.exists():
        tmp = out.with_suffix(".part.mp4")
        try:
            ff(
                "-i",
                path,
                "-map",
                "0:v:0",
                "-map",
                "0:a:0?",
                "-vf",
                "scale=540:720:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-threads",
                "3",
                "-crf",
                23,
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-movflags",
                "+faststart",
                tmp,
            )
            tmp.replace(out)
        finally:
            tmp.unlink(missing_ok=True)
    info["proxy"] = name
    return info


def sound(path):
    data = ff("-i", path, "-vn", "-ar", "16000", "-ac", "1", "-f", "f32le", "pipe:1")
    return sound_features(data)


def sound_features(data):
    # 10 ms hops. Spectral flux peaks drive tempo voting and beat phase.
    y = np.frombuffer(data, np.float32)
    if len(y) < 1024:
        return dict(wave=[], bpm=None, beats=[], onsets=[])
    wave = np.abs(y[: len(y) // 400 * 400].reshape(400, -1)).max(1)
    wave = np.round(wave / max(0.001, float(wave.max())), 3).tolist()
    windows = np.lib.stride_tricks.sliding_window_view(y, 512)[::160]
    spectra = []
    prev = np.zeros(257)
    for block in range(0, len(windows), 1024):
        check()
        mag = np.log1p(np.abs(np.fft.rfft(windows[block : block + 1024] * np.hanning(512))))
        spectra.extend(np.maximum(0, np.diff(mag, axis=0, prepend=prev[None, :])).mean(axis=1))
        prev = mag[-1]
    f = np.asarray(spectra)
    f = np.maximum(f - np.median(f), 0)
    picks = (
        np.where((f[1:-1] > f[2:]) & (f[1:-1] >= f[:-2]) & (f[1:-1] > f.mean() + 0.65 * f.std()))[0] + 1
    )
    onsets = []
    for i in picks:
        if not onsets or i - onsets[-1] >= 9:
            onsets.append(int(i))
        elif f[i] > f[onsets[-1]]:
            onsets[-1] = int(i)
    bpm = None
    beats = []
    if len(onsets) >= 5 and len(f) > 220:
        scores = [(float(f[lag:] @ f[:-lag]) / (float(f @ f) + 1e-12), lag) for lag in range(30, 101)]
        score, lag = max(scores)
        if score > 0.075:
            bpm = round(6000 / lag, 1)
            phase = max(range(lag), key=lambda i: f[i::lag].sum())
            for t in range(phase, len(f), lag):
                pos = max(0, t - 5)
                best = pos + int(np.argmax(f[pos : t + 6]))
                beats.append(round((best if f[best] else t) / 100, 3))
    return dict(wave=wave, bpm=bpm, beats=beats, onsets=[i / 100 for i in onsets])


def measure(im):
    sm = cv.resize(im, (144, 144), interpolation=cv.INTER_AREA)
    gray = cv.cvtColor(sm, cv.COLOR_BGR2GRAY)
    return [round(float(v), 2) for v in sm.mean((0, 1))], round(
        float(cv.Laplacian(gray, cv.CV_32F).var()), 2
    )


def subject(im):
    h, w = im.shape[:2]
    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    faces = face_model.detectMultiScale(gray, 1.15, 5, minSize=(20, 20))
    if len(faces):
        x, y, a, b = max(faces, key=lambda v: v[2] * v[3])
        return [float((x + a / 2) / w), float((y + b / 2) / h)], True
    energy = cv.magnitude(cv.Sobel(gray, cv.CV_32F, 1, 0), cv.Sobel(gray, cv.CV_32F, 0, 1))
    m = cv.moments(energy)
    if not m["m00"]:
        return [0.5, 0.5], False
    return [round(m["m10"] / m["m00"] / w, 4), round(m["m01"] / m["m00"] / h, 4)], False


face_model = cv.CascadeClassifier(cv.data.haarcascades + "haarcascade_frontalface_default.xml")


def inspect_media(path):
    photo = Path(path).suffix.lower() in IMAGES
    if photo:
        im = read_image(path)
        h, w = im.shape[:2]
        info = dict(path=path, hash=fingerprint(path), w=w, h=h, duration=0, name=Path(path).name, fps=0)
        frames = [(0, im)]
    else:
        info = probe(path)
        if not info["w"]:
            raise ValueError("No video: " + info["name"])
        cap = cv.VideoCapture(path)
        frames = []
        try:
            for r in (0.08, 0.32, 0.56, 0.8):
                t = r * info["duration"]
                cap.set(cv.CAP_PROP_POS_MSEC, t * 1000)
                ok, im = cap.read()
                if ok:
                    frames.append(
                        (t, cv.resize(im, (320, max(32, round(320 * im.shape[0] / im.shape[1])))))
                    )
        finally:
            cap.release()
    if not frames:
        raise ValueError("Cannot read " + info["name"])
    metrics = []
    for t, im in frames:
        ratio = min(1, 420 / max(im.shape[:2]))
        thumb = cv.resize(im, None, fx=ratio, fy=ratio, interpolation=cv.INTER_AREA)
        color, sharp = measure(thumb)
        focus, face = subject(thumb)
        metrics.append((sharp, t, color, thumb, focus, face))
    sharp, t, color, thumb, focus, face = max(metrics, key=lambda v: v[0])
    name = "re-thumb-" + info["hash"] + ".jpg"
    (directory("Cache") / name).write_bytes(jpg(thumb))
    motion = (
        np.mean(
            [
                cv.absdiff(cv.resize(a[1], (60, 60)), cv.resize(b[1], (60, 60))).mean()
                for a, b in zip(frames, frames[1:])
            ]
        )
        if len(frames) > 1
        else 0
    )
    return dict(
        **info,
        photo=photo,
        sharp=sharp,
        best=t,
        color=color,
        thumb=name,
        focus=focus,
        face=face,
        motion=float(motion),
        track=[dict(t=m[1], x=m[4][0], y=m[4][1]) for m in metrics],
    )


TIKTOK_PAGE = ("www.tiktok.com", "tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com")
TIKTOK_ERROR = (
    "TikTok không cung cấp video công khai cho liên kết này. Kiểm tra quyền xem hoặc "
    "chọn tệp MP4 bạn được phép tải. / Try a public TikTok video or an authorized MP4."
)
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36"
)


def valid(url, media=False):
    p = urlsplit(url)
    hosts = (
        (
            "capcutvod.com",
            "capcut.com",
            "byteoversea.com",
            "bytevcloud.com",
            "ibytedtos.com",
            "capcutstatic.com",
            "tiktokcdn.com",
            "tiktokcdn-us.com",
            "tiktokcdn-eu.com",
            "tiktokv.com",
            "byteicdn.com",
            "cdninstagram.com",
            "fbcdn.net",
        )
        if media
        else ("capcut.com", "capcut.net")
    )
    return (
        p.scheme == "https"
        and not p.username
        and not p.password
        and p.port in (None, 443)
        and (
            any(p.hostname == h or (p.hostname or "").endswith("." + h) for h in hosts)
            or (not media and p.hostname in TIKTOK_PAGE)
            or (media and re.fullmatch(r"v\d+[-a-z0-9]*\.tiktok\.com", p.hostname or "") is not None)
        )
    )


class Redirect(net.HTTPRedirectHandler):
    def __init__(self, media):
        self.media = media

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not valid(newurl, self.media):
            raise ValueError("Unsupported redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def get(url, media=False, cookies=None):
    if not valid(url, media):
        raise ValueError("Use a public TikTok or CapCut URL or an authorized MP4 file")
    headers = {"User-Agent": USER_AGENT, "Accept-Language": "vi,en;q=0.8"}
    handlers = [Redirect(media)]
    if cookies is not None:
        handlers.append(net.HTTPCookieProcessor(cookies))
        if media:
            headers["Referer"] = "https://www.tiktok.com/"
    return net.build_opener(*handlers).open(net.Request(url, headers=headers), timeout=30)


def tiktok_item(text, page):
    match = re.search(
        r"""<script[^>]*\bid=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>(.*?)</script>""",
        text,
        re.S | re.I,
    )
    try:
        scope = json.loads(match[1])["__DEFAULT_SCOPE__"]["webapp.video-detail"]
        item = scope["itemInfo"]["itemStruct"]
        expected = re.search(r"/video/(\d+)", urlsplit(page).path)
        if item.get("privateItem") or item.get("secret") or (expected and str(item.get("id")) != expected[1]):
            raise ValueError(TIKTOK_ERROR)
        return item
    except (KeyError, TypeError, AttributeError, json.JSONDecodeError) as exc:
        raise ValueError(TIKTOK_ERROR) from exc


def tiktok_video(text, page):
    item = tiktok_item(text, page)
    try:
        video = item["video"]
        urls = [video.get("playAddr"), video.get("downloadAddr")]
        for variant in video.get("bitrateInfo") or []:
            urls.extend(variant.get("PlayAddr", {}).get("UrlList") or [])
        urls = [u for u in urls if isinstance(u, str) and u and valid(u, True)]
        if not urls:
            raise ValueError(TIKTOK_ERROR)
        name = " ".join((item.get("desc") or "").split())[:120] or "TikTok " + str(item["id"])
        return list(dict.fromkeys(urls))[:3], name
    except (KeyError, TypeError, AttributeError, json.JSONDecodeError) as exc:
        raise ValueError(TIKTOK_ERROR) from exc


def download_tiktok(url):
    cookies = http.cookiejar.CookieJar()
    progress("TikTok")
    try:
        with get(url, cookies=cookies) as r:
            urls, name = tiktok_video(r.read(7000000).decode("utf8", "replace"), r.geturl())
    except (URLError, TimeoutError) as exc:
        raise ValueError(TIKTOK_ERROR) from exc
    for candidate in urls:
        check()
        try:
            return save_video(candidate, cookies), 0, name
        except (HTTPError, URLError, TimeoutError, InvalidVideo):
            continue
    raise ValueError(TIKTOK_ERROR)


def download(url):
    count = 0
    name = ""
    if valid(url):
        if urlsplit(url).hostname in TIKTOK_PAGE:
            return download_tiktok(url)
        with get(url) as r:
            text = r.read(7000000).decode("utf8", "replace")
        match = re.search(r'<script[^>]*id="__MODERN_ROUTER_DATA__"[^>]*>(.*?)</script>', text, re.S)
        detail = {}
        if match:
            data = json.loads(match[1])["loaderData"]
            detail = next(
                (
                    d["templateDetail"]
                    for d in data.values()
                    if isinstance(d, dict) and d.get("templateDetail")
                ),
                {},
            )
        name = detail.get("title", "").strip()
        count = int(detail.get("segmentAmount") or 0)
        fallback = re.search(r'property="og:video:url"\s+content="([^"]+)', text)
        url = detail.get("videoUrl") or (html.unescape(fallback[1]) if fallback else "")
    if not valid(url, True):
        raise ValueError(
            "Không có tệp công khai được hỗ trợ. Hãy tải video bằng tính năng của nền tảng và chọn MP4. / Import an authorized local video."
        )
    return save_video(url), count, name


class InvalidVideo(ValueError):
    pass


def save_video(url, cookies=None):
    folder = directory("Projects") / "References"
    folder.mkdir(exist_ok=True)
    with get(url, True, cookies) as r, tempfile.NamedTemporaryFile(dir=folder, delete=False) as out:
        tmp = Path(out.name)
        digest = hashlib.sha256()
        try:
            size = int(r.headers.get("Content-Length") or 0)
            if size > 512 * 1024**2:
                raise ValueError("Download exceeds 512 MB")
            if r.headers.get_content_type() in ("text/html", "application/json"):
                raise InvalidVideo("Máy chủ không trả về video.")
            while chunk := r.read(262144):
                out.write(chunk)
                digest.update(chunk)
                progress("Download", out.tell(), size)
                if out.tell() > 512 * 1024**2:
                    raise ValueError("Download exceeds 512 MB")
            if not out.tell() or (size and out.tell() != size):
                raise InvalidVideo("Video tải về không đầy đủ.")
            out.close()
            path = folder / (digest.hexdigest()[:20] + ".mp4")
            if not path.exists():
                try:
                    info = probe(tmp)
                except ValueError as exc:
                    raise InvalidVideo("Không đọc được video tải về.") from exc
                if not info["w"] or not info["duration"]:
                    raise InvalidVideo("Tệp tải về không có hình ảnh video.")
                tmp.replace(path)
        finally:
            out.close()
            tmp.unlink(missing_ok=True)
    return str(path)
