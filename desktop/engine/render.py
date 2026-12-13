import subprocess as sp
import tempfile
import uuid

import cv2 as cv
import numpy as np
import lettering
from music_clips import memory_audio
import shaders
from effects import apply, blend, clamp, mix, typography, warp
from media import FF, execute, jpg, proc, read_image
from store import check, directory, progress


def params(doc, preview):
    opt = doc["output"]
    r = {"9:16": 9 / 16, "16:9": 16 / 9, "1:1": 1, "4:5": 0.8}.get(opt["ratio"], doc["ref"]["ratio"])
    short = 320 if preview else int(opt["size"])
    if short not in [320, 720, 1080, 1440, 2160]:
        raise ValueError("Invalid resolution")
    fps = 15 if preview else int(opt["fps"])
    if fps not in [15, 24, 30, 60]:
        raise ValueError("Invalid FPS")
    return (short, round(short / r / 2) * 2, fps) if r <= 1 else (round(short * r / 2) * 2, short, fps)


def hardware(codec):
    encoder = codec + "_qsv"
    try:
        execute(
            [
                FF,
                "-v",
                "error",
                "-f",
                "lavfi",
                "-i",
                "color=size=320x240",
                "-frames:v",
                "2",
                "-c:v",
                encoder,
                "-f",
                "null",
                "-",
            ],
            timeout=12,
        )
        return encoder
    except (ValueError, TimeoutError):
        return None


class Source:
    def __init__(self, item):
        self.item = item
        self.last = -1
        self.im = None
        self.cap = None
        self.state = {}
        if item["photo"]:
            self.im = read_image(item["path"])
        else:
            self.cap = cv.VideoCapture(item["path"])
            if not self.cap.isOpened():
                raise ValueError("Cannot open " + item["name"])

    def close(self):
        if self.cap:
            self.cap.release()

    def frame(self, t):
        if self.cap:
            index = max(
                0, min(round(self.item["duration"] * self.item["fps"]) - 1, int(t * self.item["fps"]))
            )
            if index != self.last:
                if index < self.last or index - self.last > 9:
                    self.cap.set(cv.CAP_PROP_POS_FRAMES, index)
                else:
                    for n in range(self.last + 1, index):
                        self.cap.grab()
                ok, im = self.cap.read()
                if ok:
                    self.im = im
                    self.last = index
        if self.im is None:
            raise ValueError("Frame unavailable: " + self.item["name"])
        return self.im


def clock(c, t, m):
    offset = c.get("offset", 0)
    speed = c.get("speed", 1)
    end = c.get("speedEnd", speed)
    # Integrate a linear velocity curve, so position stays continuous.
    x = t * speed + (end - speed) * t * t / (2 * c["duration"])
    limit = max(0, m["duration"] - offset - 0.001)
    if c.get("freeze"):
        x = 0
    if c.get("loop") and limit > 0:
        x = x % limit
    if c.get("reverse"):
        x = max(0, min(limit, c["duration"] * (speed + end) / 2) - x)
    return offset + min(limit, x)


def interp(keys, t, attr, default=0):
    if not keys:
        return default
    return float(np.interp(t, [k["t"] for k in keys], [k.get(attr, default) for k in keys]))


def tile(source, c, t, w, h):
    m = source.item
    at = clock(c, t, m)
    frame = source.frame(at)
    ih, iw = frame.shape[:2]
    keys = c.get("keys", []) if c.get("useKeys") else []
    track = m.get("track", []) if c.get("track") else []
    # Optical flow describes image displacement. Manual and draft keys move the crop.
    measured = keys and c.get("imageMotion")
    dx, dy = interp(keys, t, "x"), interp(keys, t, "y")
    scale = 1 + interp(keys, t, "zoom")
    x = interp(track, at, "x", 0.5) + c.get("x", 0) + (0 if measured else dx)
    y = interp(track, at, "y", 0.5) + c.get("y", 0) + (0 if measured else dy)
    zoom = clamp(c.get("zoom", 1) * (1 if measured else scale), 1, 5)
    angle = c.get("rotation", 0) + interp(keys, t, "rotation")
    factor = max(w / iw, h / ih) * zoom
    left = clamp(x * iw - w / factor / 2, 0, iw - w / factor)
    top = clamp(y * ih - h / factor / 2, 0, ih - h / factor)
    crop = frame[
        round(top) : min(ih, max(round(top) + 1, round(top + h / factor))),
        round(left) : min(iw, max(round(left) + 1, round(left + w / factor))),
    ]
    frame = cv.resize(crop, (w, h), interpolation=cv.INTER_LINEAR)
    if measured:
        frame = warp(frame, clamp(scale, 1, 5), angle, dx, dy)
    elif angle:
        frame = warp(frame, 1, angle)
    if c.get("mirror"):
        frame = cv.flip(frame, 1)
    if c.get("grade", 0):
        delta = (np.asarray(c["color"]) - m["color"]) * c["grade"]
        frame = cv.add(frame, tuple(delta.tolist() + [0]))
    if c.get("brightness"):
        frame = cv.add(frame, (c["brightness"],) * 3 + (0,))
    frame = apply(frame, c["fx"], t, source.state)
    return frame


def rectangle(c, w, h):
    p = np.asarray(c.get("poly") or [[0, 0], [1, 0], [1, 1], [0, 1]])
    pts = np.round(np.clip(p, 0, 1) * [w, h]).astype(np.int32)
    x, y = pts.min(0)
    r, b = pts.max(0)
    if r <= x or b <= y:
        raise ValueError("Empty clip area")
    mask = None
    if c.get("poly") or c.get("mask") or c.get("feather"):
        mask = np.zeros((b - y, r - x), np.uint8)
        if c.get("mask") == "circle":
            cv.ellipse(
                mask, ((r - x) // 2, (b - y) // 2), ((r - x) // 2, (b - y) // 2), 0, 0, 360, 255, -1
            )
        else:
            cv.fillPoly(mask, [pts - np.array([x, y], np.int32)], 255)
        feather = c.get("feather", 0)
        if feather:
            mask = cv.GaussianBlur(
                mask, (0, 0), max(0.5, feather * min(w, h) * 0.04), borderType=cv.BORDER_CONSTANT
            )
    return int(x), int(y), int(r), int(b), mask


def composite(canvas, frame, box, c):
    x, y, r, b, mask = box
    roi = canvas[y:b, x:r]
    mode = c.get("blend", "normal")
    alpha = clamp(c.get("opacity", 1))
    if mode != "normal" or alpha < 1:
        frame = blend(roi, frame, alpha, mode)
    if mask is None:
        roi[:] = frame
    elif not c.get("feather"):
        cv.copyTo(frame, mask, roi)
    else:
        weight = mask[:, :, None].astype(np.float32) / 255
        roi[:] = np.uint8(frame * weight + roi * (1 - weight))


class Composer:
    def __init__(self, doc, w, h):
        shaders.enabled = bool(doc["output"].get("gpu"))
        cv.ocl.setUseOpenCL(shaders.enabled)
        self.doc = doc
        self.w = w
        self.h = h
        self.sources = {}
        self.static = {}
        self.items = {m["hash"]: m for m in doc["library"]}
        self.clips = sorted(doc["clips"], key=lambda c: c.get("layer", 0))
        backdrop = doc.get("backdrop")
        if not self.clips or any(
            c.get("src") not in self.items and not (backdrop and not c.get("src")) for c in self.clips
        ):
            raise ValueError("Chưa đủ media / Missing media")
        self.boxes = {c["id"]: rectangle(c, w, h) for c in self.clips}
        self.titles = [(s, lettering.prepare(s, w, h)) for s in doc.get("titles", [])]
        self.duration = max(c["start"] + c["duration"] for c in self.clips)
        self.last = None
        self.lastset = None
        self.cache = None
        self.background = Source(dict(doc["ref"], photo=False)) if backdrop else None

    def close(self):
        if self.background:
            self.background.close()
        for src in self.sources.values():
            src.close()

    def frame(self, t):
        active = [c for c in self.clips if c["start"] <= t < c["start"] + c["duration"]]
        if self.background:
            active = [c for c in active if c["src"]] if t < self.doc["ref"]["layout"]["end"] else []
        titles = [i for i, (s, _) in enumerate(self.titles) if s["start"] <= t < s["end"]]
        ids = (tuple(c["id"] for c in active), tuple(titles))
        if ids == self.lastset and self.cache is not None:
            return self.cache
        for key in list(self.sources):
            if key not in ids[0]:
                self.sources.pop(key).close()
                self.static.pop(key, None)
        out = (
            cv.resize(self.background.frame(t), (self.w, self.h))
            if self.background
            else np.zeros((self.h, self.w, 3), np.uint8)
        )
        fixed = self.background is None
        for c in active:
            key = c["id"]
            local = t - c["start"]
            item = self.items[c["src"]]
            if key not in self.sources:
                self.sources[key] = Source(item)
            box = self.boxes[key]
            x, y, r, b, _ = box
            stable = item["photo"] and not c["fx"] and not c.get("useKeys")
            if key in self.static:
                frame = self.static[key]
            else:
                frame = tile(self.sources[key], c, local, r - x, b - y)
                if stable:
                    self.static[key] = frame
            length = min(c["duration"] / 2, c.get("transitionDuration", 0.35))
            remaining = c["duration"] - local
            kind = c.get("transition", "cut")
            if kind != "cut" and length > 0 and remaining < length:
                fraction = 1 - remaining / length
                if kind == "fade":
                    frame = cv.convertScaleAbs(frame, alpha=1 - fraction)
                elif kind == "flash":
                    frame = mix(frame, np.full_like(frame, 255), fraction)
                elif kind in ("cross", "slide"):
                    nxt = next(
                        (
                            s
                            for s in self.clips
                            if abs(s["start"] - (c["start"] + c["duration"])) < 0.002
                            and s.get("layer", 0) == c.get("layer", 0)
                        ),
                        None,
                    )
                    if nxt:
                        if "incoming" not in self.sources[key].state:
                            src = Source(self.items[nxt["src"]])
                            try:
                                self.sources[key].state["incoming"] = tile(src, nxt, 0, r - x, b - y)
                            finally:
                                src.close()
                        other = self.sources[key].state["incoming"]
                        if kind == "cross":
                            frame = mix(frame, other, fraction)
                        else:
                            cols = round(fraction * (r - x))
                            frame = np.concatenate([frame[:, cols:], other[:, :cols]], axis=1)
            composite(out, frame, box, c)
            fixed = fixed and stable and kind == "cut" and not c.get("text")
        for i in titles:
            lettering.draw(out, self.titles[i][1])
        for c in active:
            out = typography(out, c, t - c["start"])
        if self.doc.get("captions"):
            fixed = False
            for cue in self.doc["captions"]:
                if cue["start"] <= t < cue["end"]:
                    out = typography(
                        out,
                        dict(text=cue["text"], duration=cue["end"] - cue["start"], ty=0.86, size=0.052),
                        t - cue["start"],
                    )
        if not self.background and any(self.doc.get("correction", [])):
            out = cv.add(out, tuple(self.doc["correction"] + [0]))
        self.lastset = ids
        self.cache = out if fixed else None
        return out


def still(doc, t):
    w, h, _ = params(doc, True)
    composer = Composer(doc, w, h)
    try:
        frame = composer.frame(min(t, max(0, composer.duration - 0.001)))
        import base64

        return base64.b64encode(jpg(frame, 91)).decode()
    finally:
        composer.close()


def mux_session_audio(video, output, payload, seconds, filters):
    # The frame encoder owns stdin. Copy its video stream and feed audio through
    # stdin in a second pass, so FFmpeg never needs a separate audio file.
    samples = max(1, round(min(1800, seconds) * 44100))
    execute([
        FF, "-v", "error", "-nostdin", "-y", "-protocol_whitelist", "file", "-i", video,
        "-f", "mp3", "-protocol_whitelist", "pipe", "-i", "pipe:0",
        "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
        "-af", f"aresample=44100,aloop=loop=-1:size={samples},asetpts=N/SR/TB,{filters}",
        "-movflags", "+faststart", "-t", str(seconds), output,
    ], payload=payload)


def encode(doc, preview=False):
    payload = memory_audio(doc.get("music"))
    opt = doc["output"]
    w, h, fps = params(doc, preview)
    codec = "h264" if preview or opt["codec"] == "h264" else "hevc"
    enc = hardware(codec) if opt.get("gpu") else None
    folder = directory("Cache" if preview else "Exports")
    name = ("re-preview-" if preview else "REEDIT-") + uuid.uuid4().hex[:12] + ".mp4"
    out = folder / name
    tmp = folder / ("work-" + uuid.uuid4().hex + ".mp4")
    muxed = tmp.with_suffix(".mux.mp4")
    try:
        for encoder in ([enc] if enc else []) + ["libx264" if codec == "h264" else "libx265"]:
            composer = Composer(doc, w, h)
            total = max(1, round(composer.duration * fps))
            args = [
                FF,
                "-y",
                "-v",
                "error",
                "-nostdin",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "bgr24",
                "-video_size",
                f"{w}x{h}",
                "-r",
                fps,
                "-i",
                "pipe:0",
            ]
            audio = doc.get("music") or (
                doc["ref"]["path"] if doc.get("original") and doc["ref"].get("audio") else ""
            )
            if audio:
                fade = min(composer.duration / 2, max(0, doc.get("fade", 0)))
                af = "volume=" + str(clamp(doc.get("volume", 1), 0, 2))
                if fade:
                    af += f",afade=t=in:d={fade},afade=t=out:st={composer.duration - fade}:d={fade}"
            if audio and payload is None:
                args += [
                    "-stream_loop",
                    "-1",
                    "-protocol_whitelist",
                    "file,pipe",
                    "-i",
                    audio,
                    "-map",
                    "0:v",
                    "-map",
                    "1:a:0",
                    "-af",
                    af,
                    "-c:a",
                    "aac",
                    "-b:a",
                    "192k",
                ]
            args += [
                "-c:v",
                encoder,
                "-threads",
                "3",
                "-pix_fmt",
                "nv12" if encoder == enc else "yuv420p",
                "-b:v",
                ("1200k" if preview else str(int(clamp(opt["bitrate"], 1, 150))) + "M"),
            ]
            if encoder == "libx265":
                args += ["-x265-params", "pools=3:frame-threads=2:log-level=error"]
            if encoder != enc:
                args += ["-preset", "veryfast"]
            args += ["-movflags", "+faststart", "-t", str(total / fps), tmp]
            with tempfile.TemporaryFile(dir=directory("Temp")) as log:
                child = proc(args, stdin=sp.PIPE, stderr=log, stdout=sp.DEVNULL)
                try:
                    for i in range(total):
                        check()
                        if i % max(1, fps // 3) == 0:
                            progress(encoder, i, total)
                        child.stdin.write(memoryview(np.ascontiguousarray(composer.frame(i / fps))))
                    child.stdin.close()
                    while child.poll() is None:
                        check()
                        try:
                            child.wait(0.25)
                        except sp.TimeoutExpired:
                            pass
                    if child.returncode:
                        raise BrokenPipeError()
                    if payload is not None:
                        mux_session_audio(tmp, muxed, payload, total / fps, af)
                        muxed.replace(out)
                    else:
                        tmp.replace(out)
                    progress(encoder, total, total)
                    return dict(
                        path=str(out), file=name, encoder=encoder, w=w, h=h, fps=fps, seconds=total / fps
                    )
                except BrokenPipeError:
                    if encoder != enc:
                        log.seek(0)
                        raise ValueError(log.read().decode("utf8", "replace")[-420:] or "Encoder error")
                    progress("CPU fallback")
                finally:
                    composer.close()
                    if child.poll() is None:
                        child.kill()
                        child.wait()
                    if not child.stdin.closed:
                        try:
                            child.stdin.close()
                        except BrokenPipeError:
                            pass
    finally:
        tmp.unlink(missing_ok=True)
        muxed.unlink(missing_ok=True)
