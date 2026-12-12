import base64
import math
from pathlib import Path

import cv2 as cv
import numpy as np
from media import jpg, measure, probe, proxy, sound
from scenedetect.detectors import ContentDetector
from store import check, directory, progress, read, store


def estimate(prev, gray):
    points = cv.goodFeaturesToTrack(prev, 90, 0.018, 6)
    if points is None or len(points) < 7:
        return [0.0, 0.0, 0.0, 0.0, 0.0]
    nxt, status, err = cv.calcOpticalFlowPyrLK(prev, gray, points, None, winSize=(15, 15), maxLevel=2)
    mask = (status.ravel() == 1) & (err.ravel() < 22)
    if mask.sum() < 6:
        return [0.0, 0.0, 0.0, 0.0, 0.0]
    source = points[mask]
    target = nxt[mask]
    affine, inliers = cv.estimateAffinePartial2D(source, target, ransacReprojThreshold=1.6)
    if affine is None or inliers.sum() < 6:
        return [0.0, 0.0, 0.0, 0.0, 0.0]
    h, w = gray.shape
    x, y = affine @ np.array([w / 2, h / 2, 1])
    a, b = affine[0, :2]
    return [
        round(float(v), 5)
        for v in (
            x / w - 0.5,
            y / h - 0.5,
            math.hypot(a, b) - 1,
            math.degrees(math.atan2(-b, a)),
            inliers.mean(),
        )
    ]


def summarize(rows, end):
    start = rows[0]["t"]
    duration = max(0.01, end - start)
    color = np.median([r["color"] for r in rows], axis=0)
    flow = np.array([r["flow"] for r in rows])
    strength = np.linalg.norm(flow[:, :2], axis=1)
    motion = float(strength.sum() / duration)
    keyframes = []
    pos = np.zeros(4)
    last = -1
    for r in rows:
        if r["flow"][4] > 0.52:
            pos += r["flow"][:4]
        if r["t"] - last >= 0.24 or r == rows[-1]:
            keyframes.append(
                dict(
                    t=round(r["t"] - start, 4),
                    x=round(float(pos[0]), 4),
                    y=round(float(pos[1]), 4),
                    zoom=round(float(pos[2]), 4),
                    rotation=round(float(pos[3]), 3),
                )
            )
            last = r["t"]
    signals = []
    luminosity = np.array([np.mean(r["color"]) for r in rows])
    for j, r in enumerate(rows):
        if j < 1 or j + 1 == len(rows):
            continue
        delta = luminosity[j] - np.median(luminosity[max(0, j - 5) : j + 6])
        if abs(delta) > 55 and (not signals or r["t"] - start - signals[-1]["start"] > 0.16):
            signals.append(
                dict(
                    id="flash" if delta > 0 else "black",
                    start=round(r["t"] - start, 3),
                    end=round(min(duration, r["t"] - start + 0.14), 3),
                    strength=min(1, float(abs(delta) / 145)),
                )
            )
    if motion > 0.035 and len(flow) > 3 and np.abs(np.diff(flow[:, :2], axis=0)).sum() / duration > 0.12:
        signals.append(dict(id="shake", start=0, end=duration, strength=min(0.55, motion)))
    # A dark ramp before a cut is evidence of a fade, not a guarantee.
    fade = duration > 0.4 and luminosity[-1] < 35 and luminosity[len(rows) // 2] > luminosity[-1] + 44
    sharp = np.array([r["sharp"] for r in rows])
    return dict(
        start=start,
        duration=round(duration, 5),
        color=color.round(1).tolist(),
        motion=round(motion, 5),
        sharp=round(float(np.median(sharp)), 1),
        blurFrames=int((sharp < np.median(sharp) * 0.35).sum()),
        transition="fade" if fade else "cut",
        signals=signals,
        keys=keyframes,
    )


def analyze(path, expected=0, rendered=False):
    info = probe(path)
    cap = cv.VideoCapture(path)
    if not cap.isOpened() or not info["w"] or info["duration"] <= 0:
        raise ValueError("Video track required")
    fps = info["fps"]
    n = int(cap.get(cv.CAP_PROP_FRAME_COUNT)) or int(fps * info["duration"])
    ident = "analysis-v4-" + info["hash"]
    old = read("analysis", ident) if not rendered else None
    if old:
        cap.release()
        if not (directory("Cache") / old["proxy"]).is_file():
            proxy(old)
        return old
    detector = ContentDetector(threshold=27, min_scene_len=max(2, round(fps * 0.21)))
    rows = []
    cuts = []
    prev = None
    first = None
    j = 0
    sample = []
    scale = min(1.0, 320 / max(info["w"], info["h"]))
    w, h = [max(10, round(info[k] * scale)) for k in ("w", "h")]
    period = max(1, round(fps / 12))
    try:
        while True:
            check()
            ok, frame = cap.read()
            if not ok:
                break
            t = cap.get(cv.CAP_PROP_POS_MSEC) / 1000
            if rows and t <= rows[-1]["t"]:
                t = max(j / fps, rows[-1]["t"] + 1 / fps)
            if first is None:
                first = frame.copy()
            if len(sample) < 3 and j >= int(n * (0.11, 0.42, 0.77)[len(sample)]):
                sw, sh = (216, 384) if info["w"] / info["h"] == 0.5625 else (w, h)
                sample.append(
                    base64.b64encode(
                        cv.cvtColor(
                            cv.resize(frame, (sw, sh), interpolation=cv.INTER_AREA), cv.COLOR_BGR2RGB
                        ).tobytes()
                    ).decode()
                )
            small = cv.resize(frame, (w, h), interpolation=cv.INTER_AREA)
            gray = cv.cvtColor(small, cv.COLOR_BGR2GRAY)
            boundaries = detector.process_frame(j, small)
            if boundaries:
                cuts.extend(int(k) for k in boundaries)
                prev = None
            flow = [0.0] * 5
            if not j % period:
                if prev is not None:
                    flow = estimate(prev, gray)
                prev = gray
            color, sharp = measure(small)
            rows.append(dict(t=round(t, 5), color=color, sharp=sharp, flow=flow))
            if j % max(1, int(fps / 3)) == 0:
                progress("Frames", j, n)
            j += 1
    finally:
        cap.release()
    if not j:
        raise ValueError("No decodable frames")
    progress("Frames", j, j)
    bounds = [0] + sorted(set(k for k in cuts if 0 < k < j)) + [j]
    result = [
        summarize(rows[a:b], rows[b]["t"] if b < j else info["duration"])
        for a, b in zip(bounds, bounds[1:])
    ]
    info.update(
        scenes=result,
        frames=j,
        slots=expected,
        meanColor=np.mean([r["color"] for r in rows], axis=0).round(2).tolist(),
        motion=round(sum(s["motion"] * s["duration"] for s in result) / info["duration"], 5),
    )
    if rendered:
        return info
    progress("Audio")
    info.update(sound(path) if info["audio"] else dict(wave=[], bpm=None, beats=[], onsets=[]))
    if len(result) == 1 and sample:
        info.update(samples=sample, sw=sw, sh=sh)
    thumb = "re-cover-" + info["hash"] + ".jpg"
    (directory("Cache") / thumb).write_bytes(jpg(cv.resize(first, (w, h))))
    info.update(thumb=thumb, id=ident)
    progress("Proxy")
    proxy(info)
    store("analysis", info)
    return info


def match(doc, avoid=False):
    library = doc["library"]
    if not library:
        raise ValueError("Add media first")
    sample = None
    if any(c.get("poly") for c in doc["clips"]) and doc["ref"].get("path"):
        capture = cv.VideoCapture(doc["ref"]["path"])
        _, sample = capture.read()
        capture.release()
    signatures = {}

    def signature(im):
        return cv.resize(im, (10, 10), interpolation=cv.INTER_AREA).astype(np.float32)

    if sample is not None:
        for item in library:
            thumb = directory("Cache") / Path(item["thumb"]).name
            if thumb.is_file():
                decoded = cv.imdecode(np.frombuffer(thumb.read_bytes(), np.uint8), cv.IMREAD_COLOR)
                if decoded is not None:
                    signatures[item["hash"]] = signature(decoded)
    used = {c["src"] for c in doc["clips"] if c.get("locked")}
    for clip in doc["clips"]:
        if clip.get("locked"):
            continue
        target = doc["ref"]["ratio"]
        pattern = None
        if clip.get("poly"):
            pts = np.asarray(clip["poly"])
            x, y = pts.min(0)
            r, b = pts.max(0)
            target *= max(0.001, r - x) / max(0.001, b - y)
            if sample is not None:
                h, w = sample.shape[:2]
                roi = sample[round(y * h) : round(b * h), round(x * w) : round(r * w)]
                if roi.size:
                    pattern = signature(roi)
                    clip["color"] = pattern.mean((0, 1)).round(2).tolist()

        def loss(m):
            color = np.linalg.norm(np.array(m["color"]) - clip.get("color", [128] * 3)) / 440
            crop = abs(math.log((m["w"] / m["h"]) / target)) * 0.6
            if pattern is not None and m["hash"] in signatures:
                color += float(np.mean(np.abs(signatures[m["hash"]] - pattern))) / 90
            motion = abs(min(1, m["motion"] / 40) - min(1, clip.get("motion", 0) * 4))
            short = (
                max(0, clip["duration"] - m["duration"]) / max(0.01, clip["duration"])
                if not m["photo"]
                else 0.3
            )
            return float(
                color
                + crop
                + motion * 0.42
                + short * 0.3
                + (m["hash"] in used) * 3
                - max(0, min(1, m["sharp"] / 1200)) * 0.4
            )

        m = min(library, key=loss)
        used.add(m["hash"])
        offset = (
            max(0, min(m["duration"] - clip["duration"], m["best"] - clip["duration"] / 2))
            if avoid and not m["photo"]
            else 0
        )
        clip.update(src=m["hash"], offset=offset, focus=m["focus"], track=True, x=0, y=0)
        if m["photo"] and clip.get("motion", 0) > 0.04 and not clip["fx"]:
            clip["fx"] = [
                dict(
                    id="zoom",
                    start=0,
                    end=clip["duration"],
                    strength=0.15,
                    direction=0,
                    layer=0,
                    blend="normal",
                    ease="smooth",
                    keys=[[0, 0], [1, 1]],
                )
            ]
    return doc


def evaluate(a, b):
    first = [x["start"] for x in a["scenes"][1:]]
    second = [x["start"] for x in b["scenes"][1:]]
    errors = [min(abs(i - j) for j in second) for i in first] if second else []
    delta = np.array(a["meanColor"]) - b["meanColor"]
    return dict(
        cuts=[len(first), len(second)],
        delta=delta.round(2).tolist(),
        colorMAE=round(float(np.abs(delta).mean()), 2),
        motionDelta=round(abs(a["motion"] - b["motion"]), 5),
        timingMs=round(float(np.mean(errors)) * 1000, 1) if errors else None,
        durationMs=round(abs(a["duration"] - b["duration"]) * 1000, 1),
    )
