"""Licensed catalogs and external discovery links. Browsing never saves audio."""

import base64
import json
import os
import re
import time
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

import store

FREE = "https://incompetech.com/music/royalty-free/"
ARCHIVE = "https://archive.org/"
VN_ARTIST = "Linh Hương Linux"
ARCHIVE_QUERY = (
    ARCHIVE + "advancedsearch.php?q=mediatype%3Aaudio+AND+identifier%3Alinhhuong-prior-art-%2A"
    "&rows=500&output=json&fl[]=identifier&fl[]=title&fl[]=licenseurl&fl[]=creator"
)
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
LINKS = {
    "license": LICENSE,
    "credits": FREE + "faq.html",
    "trends": "https://ads.tiktok.com/creative/creativeCenter/trends?region=VN",
    "youtube": "https://www.youtube.com/audiolibrary",
}
MAX_FILE = 20 * 1024 * 1024
SAMPLE = 512 * 1024
_cache = {}


class ArchiveRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        def allowed(url):
            parts = urlsplit(url)
            return parts.scheme == "https" and re.fullmatch(r"(?:[a-z0-9-]+\.)*archive\.org", parts.netloc)

        if allowed(req.full_url) and allowed(newurl):
            return super().redirect_request(req, fp, code, msg, headers, newurl)
        return None


def _read(url, limit, preview=False, cancellable=False):
    headers = {"User-Agent": "REEDIT-AI/0.1", "Cache-Control": "no-store"}
    if preview:
        headers["Range"] = f"bytes=0-{limit - 1}"
    with build_opener(ArchiveRedirect).open(Request(url, headers=headers), timeout=12) as response:
        data = bytearray()
        deadline = time.monotonic() + 30
        capacity = limit if preview else limit + 1
        if not preview and int(response.headers.get("Content-Length", 0)) > limit:
            raise ValueError("Music response too large")
        while len(data) < capacity:
            if cancellable:
                store.check()
            if time.monotonic() > deadline:
                raise TimeoutError("Music request timed out")
            block = response.read(min(65536, capacity - len(data)))
            if not block:
                break
            data.extend(block)
        if len(data) > limit:
            raise ValueError("Music response too large")
        if not preview and int(response.headers.get("Content-Length", len(data))) != len(data):
            raise ValueError("Incomplete music response")
        return data


def _text(value):
    return value.strip()[:256] if isinstance(value, str) else ""


def _vietnamese():
    docs = json.loads(_read(ARCHIVE_QUERY, 1024 * 1024))["response"]["docs"]
    rows = {}
    for item in sorted(docs, key=lambda s: s.get("identifier", "")):
        key = item["identifier"]
        match = re.fullmatch(r"linhhuong-prior-art-lh26-(voc|bal|aco|diz)-[0-9]{4}", key)
        if not match or item.get("licenseurl") != LICENSE:
            continue
        title = _text(item.get("title"))
        title = re.sub(r"^Defensive Prior Art: | \(LH26-.*$|^.*Prior Art Vault: LH26-\w+-\d+ — ", "", title)
        genre = {"voc": "V-Pop", "bal": "Ballad", "aco": "Acoustic", "diz": "Vinahouse"}[match[1]]
        rows[key] = dict(key=key, title=title, detail=genre + " · " + VN_ARTIST)
    if not rows:
        raise ValueError("Empty Vietnamese catalog")
    return rows, None


def archive_track(key):
    row = _song("viet", key)
    data = json.loads(_read(ARCHIVE + "metadata/" + key, 1024 * 1024))
    meta = data["metadata"]
    if (
        meta.get("identifier") != key
        or meta.get("licenseurl") != LICENSE
        or not _text(meta.get("creator")).startswith((VN_ARTIST, "Linh Huong Linux"))
    ):
        raise ValueError("Cannot verify CC BY 4.0")
    for file in data["files"]:
        name = file["name"]
        if re.fullmatch(r"[^/\\:\x00-\x1f]+\.mp3", name, re.I) and 0 < int(file["size"]) <= MAX_FILE:
            url = ARCHIVE + "download/" + key + "/" + quote(name)
            return dict(
                row, url=url, credit=f"{VN_ARTIST} · {ARCHIVE}details/{key} · CC BY 4.0 · {LICENSE}"
            )
    raise ValueError("No eligible MP3")


def _free():
    rows = {}
    for song in json.loads(_read(FREE + "pieces.json", 3 * 1024 * 1024)):
        key, title = _text(song.get("isrc")), _text(song.get("title"))
        filename = _text(song.get("filename"))
        if (
            not title
            or not re.fullmatch(r"USUAN[0-9]{7}", key)
            or not re.fullmatch(r"[^/\\:\x00-\x1f]+\.mp3", filename, re.I)
        ):
            continue
        bpm = _text(str(song.get("bpm") or ""))
        detail = " · ".join(
            filter(None, (_text(song.get("length")), bpm and bpm + " BPM", _text(song.get("feel"))))
        )
        rows[key] = dict(
            key=key, title=title, detail=detail, url=FREE + "mp3-royaltyfree/" + quote(filename)
        )
    if not rows:
        raise ValueError("Empty music library")
    return rows, None


def catalog(source, refresh=False):
    if source not in ("free", "viet"):
        raise ValueError("Unknown music source")
    cached = _cache.get(source)
    stale = False
    if refresh or not cached or time.monotonic() - cached[0] >= 900:
        try:
            if source == "viet":
                rows, updated = _vietnamese()
            else:
                rows, updated = _free()
            cached = _cache[source] = (time.monotonic(), rows, updated)
        except (OSError, ValueError, TypeError, KeyError, AttributeError):
            if not cached:
                raise ValueError("Music catalog unavailable") from None
            stale = True
    return _public(cached, stale)


def _public(cached, stale):
    return dict(
        updated=cached[2],
        stale=stale,
        songs=[{k: v for k, v in row.items() if k != "url"} for row in cached[1].values()],
    )


def _song(source, key):
    if source not in _cache or key not in _cache[source][1]:
        raise ValueError("Refresh the music catalog")
    return _cache[source][1][key]


def open_link(source, key):
    # Never pass an arbitrary URL or file path from the web view to Windows.
    if source == "viet":
        url = ARCHIVE + "details/" + _song(source, key)["key"]
    elif source == "tiktok":
        term = _text(key)[:100]
        if not term:
            raise ValueError("Enter a search term")
        url = "https://www.tiktok.com/search/video?" + urlencode({"q": term})
    else:
        url = LINKS[source]
    os.startfile(url)


def _audio(row, preview, cancellable=True):
    data = _read(
        row["url"], SAMPLE if preview else MAX_FILE, preview, cancellable=cancellable and not preview
    )
    if not (data.startswith(b"ID3") or (len(data) > 1 and data[0] == 255 and data[1] & 224 == 224)):
        raise ValueError("Invalid MP3")
    return data


def sample(key):
    return base64.b64encode(_audio(_song("free", key), True)).decode("ascii")
