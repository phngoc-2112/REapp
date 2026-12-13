"""Read one source at a time. Selected clips remain in memory for this session."""

import base64
import hashlib
import http.cookiejar
import re
import subprocess
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np

import media
import online_music as music

_current = None
_clips = {}
TIKTOK_LIMIT = 64 * 1024 * 1024


def _tiktok_source(url):
    """Use only the public download offered for this video, without saving the video."""
    parsed = urlsplit(url)
    if not media.valid(url) or parsed.hostname not in media.TIKTOK_PAGE or len(url) > 4096:
        raise ValueError("TikTok link")
    if parsed.hostname in ("vm.tiktok.com", "vt.tiktok.com"):
        valid_path = re.fullmatch(r"/[\w-]+/?", parsed.path)
    else:
        valid_path = re.fullmatch(r"/(?:@[^/]+/video/\d+|t/[\w-]+|v/\d+\.html)/?", parsed.path)
    if not valid_path:
        raise ValueError("TikTok link")
    cookies = http.cookiejar.CookieJar()
    with media.get(url, cookies=cookies) as response:
        page = response.geturl()
        if urlsplit(page).hostname not in media.TIKTOK_PAGE:
            raise ValueError("TikTok link")
        item = media.tiktok_item(response.read(7000000).decode("utf8", "replace"), page)
    video = item.get("video") or {}
    address = video.get("downloadAddr")
    control = item.get("itemControl") or {}
    if (
        not isinstance(address, str)
        or not media.valid(address, True)
        or item.get("downloadOff")
        or video.get("downloadOff")
        or item.get("allowDownload") is False
        or control.get("canDownload") is False
        or control.get("canShare") is False
        or item.get("isAd")
    ):
        raise ValueError("TikTok download unavailable")
    with media.get(address, media=True, cookies=cookies) as response:
        size = int(response.headers.get("Content-Length") or 0)
        if size > TIKTOK_LIMIT:
            raise ValueError("TikTok size")
        data = bytearray()
        deadline = time.monotonic() + 60
        while block := response.read(min(262144, TIKTOK_LIMIT + 1 - len(data))):
            data.extend(block)
            if len(data) > TIKTOK_LIMIT:
                raise ValueError("TikTok size")
            if time.monotonic() > deadline:
                raise TimeoutError("TikTok timeout")
        if (size and size != len(data)) or data[4:8] != b"ftyp":
            raise ValueError("TikTok video unavailable")
    sound = item.get("music") or {}
    name = " · ".join(str(s) for s in (sound.get("title"), sound.get("authorName")) if s)
    return data, (name or item.get("desc") or "TikTok")[:140]


def _decode(source, *output):
    local = isinstance(source, Path)
    args = [media.FF, "-v", "error", "-nostdin", "-protocol_whitelist", "file" if local else "pipe"]
    if local:
        args += ["-i", str(source)]
    else:
        fmt = "mov" if source[4:8] == b"ftyp" else "mp3"
        args += ["-f", fmt, "-i", "pipe:0"]
    result = subprocess.run(
        args + ["-vn", *output, "pipe:1"],
        input=None if local else source,
        capture_output=True,
        timeout=40,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    if result.returncode or not result.stdout:
        raise ValueError("Cannot decode music")
    return result.stdout


def _analyze(source):
    pcm = _decode(source, "-t", "600", "-ar", "8000", "-ac", "1", "-f", "s16le")
    y = np.frombuffer(pcm, np.int16)
    # Quarter-second RMS windows favor sustained energy over isolated peaks.
    count = len(y) // 2000
    if count < 4:
        raise ValueError("Audio too short")
    blocks = y[: count * 2000].reshape(count, 2000).astype(np.float32)
    level = np.sqrt(np.mean(blocks * blocks, axis=1))
    level /= max(1.0, float(level.max()))
    suggestions = {}
    for seconds in (15, 30, 60):
        width = min(seconds * 4, count)
        score = np.convolve(np.sqrt(level), np.ones(width), "valid")
        suggestions[seconds] = int(score.argmax()) / 4
    wave = [round(float(part.max()), 3) for part in np.array_split(level, min(160, count))]
    return dict(duration=count / 4, wave=wave, suggestions=suggestions)


def prepare(source, key, consent):
    global _current
    _current = None
    if source == "local":
        data = Path(key)
        if not data.is_absolute() or str(data).startswith("\\\\") or not data.is_file():
            raise ValueError("Select a local audio file")
        title, credit = data.stem, ""
    elif source == "tiktok":
        if consent is not True:
            raise ValueError("Streaming requires confirmation")
        data, title = _tiktok_source(key.strip())
        credit = ""
    else:
        if consent is not True:
            raise ValueError("Streaming requires confirmation")
        if source == "viet":
            row = music.archive_track(key)
            credit = row["credit"]
        elif source == "free":
            row = music._song("free", key)
            credit = f"Kevin MacLeod (incompetech.com) · CC BY 4.0 · {music.LICENSE}"
        else:
            raise ValueError("Not licensed for video")
        title = row["title"]
        data = music._audio(row, False, cancellable=False)
    info = _analyze(data)
    token = uuid.uuid4().hex
    _current = dict(token=token, source=data, title=title, credit=credit, duration=info["duration"])
    return dict(info, token=token, title=title)


def release(token):
    global _current
    if _current and _current["token"] == token:
        _current = None


def excerpt(token, start, length, save=False, confirmed=False):
    session = _current
    if not session or token != session["token"]:
        raise ValueError("Select a song again")
    if save and confirmed is not True:
        raise ValueError("Confirm before inserting")
    duration = session["duration"]
    start, length = float(start), float(length)
    if not (0 <= start and 1 <= length <= 60 and start + length <= duration):
        raise ValueError("Invalid highlight range")
    interval = (start, length)
    cached = session.get("preview")
    if cached and cached[0] == interval:
        data = cached[1]
    else:
        data = _decode(
            session["source"],
            "-ss",
            str(start),
            "-t",
            str(length),
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "192k",
            "-f",
            "mp3",
        )
        session["preview"] = (interval, data)
    if not save:
        return base64.b64encode(data).decode("ascii")
    title = f"{session['title']} · {start:g}–{start + length:g}s"
    credit = f"{title} — {session['credit']}" if session["credit"] else ""
    return remember(data, title, credit)


def remember(data, title, credit):
    key = "ram:" + hashlib.sha256(data).hexdigest()[:24]
    if key not in _clips and sum(map(len, _clips.values())) + len(data) > 96 * 1024**2:
        raise ValueError("Bộ nhớ nhạc đã đầy. Xuất video trước khi khởi động lại. / Music memory full.")
    pcm = _decode(data, "-t", "1800", "-ac", "1", "-ar", "16000", "-f", "f32le")
    info = media.sound_features(pcm)
    _clips[key] = data
    return dict(info, path=key, name=title, credit=credit, duration=len(pcm) / 64000, temporary=True)


def memory_audio(path):
    if not path or not path.startswith("ram:"):
        return None
    if path not in _clips:
        raise ValueError("Nhạc tạm đã hết hạn. Vào Âm thanh để chọn lại. / Select the session music again.")
    return _clips[path]


def full_song(key, confirmed):
    if confirmed is not True:
        raise ValueError("Streaming requires confirmation")
    row = music._song("free", key)
    credit = f"{row['title']} — Kevin MacLeod (incompetech.com) · CC BY 4.0 · {music.LICENSE}"
    return remember(music._audio(row, False), row["title"], credit)
