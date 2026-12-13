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
            math.degrees(math.atan2(b, a)),
            inliers.mean(),
        )
    ]


def signature(gray):
    # Normalize exposure before comparing the layout on either side of a flash.
    v = cv.resize(gray, (12, 16), interpolation=cv.INTER_AREA).astype(np.float32).ravel()
    v -= v.mean()
    return v / max(1, np.linalg.norm(v))


def same_shot(rows, cut, fps):
    scores = []
    for seconds in (0.07, 0.17, 0.23):
        step = max(1, round(fps * seconds))
        if cut >= step and cut + step < len(rows):
            a, b = rows[cut - step], rows[cut + step]
            # Preserve cuts between different colors with similar spatial structure.
            delta = np.subtract(a["color"], b["color"])
            if np.ptp(delta) < 24:
                scores.append(a["layout"] @ b["layout"])
    return sum(score > 0.84 for score in scores) >= 2


def timed_signal(kind, values, times, duration):
    # One editable envelope per effect keeps rapid pulses, including the first/last frame.
    strength = float(values.max())
    points = np.column_stack((times, values / strength)).astype(np.float32)
    keys = cv.approxPolyDP(points, 0.018, False).reshape(-1, 2)
    return dict(
        id=kind,
        start=0,
        end=duration,
        strength=round(strength, 4),
        ease="linear",
        keys=[[round(float(t) / duration, 6), round(float(v), 4)] for t, v in keys],
    )


def detect_effects(rows, duration):
    times = np.array([r["t"] - rows[0]["t"] for r in rows])
    light = np.array([np.mean(r["color"]) for r in rows])
    sharp = np.array([r["sharp"] for r in rows])
    contrast = np.array([r["contrast"] for r in rows])
    signals = []
    if np.median(contrast) > 10 and np.percentile([r["chroma"] for r in rows], 90) < 5:
        signals.append(dict(id="mono", start=0, end=duration, strength=1))
    if len(rows) < 3:
        return signals
    radius = max(2, min(24, round(0.38 * len(rows) / duration)))
    windows = np.lib.stride_tricks.sliding_window_view

    def baseline(values, percentile):
        return np.percentile(
            windows(np.pad(values, radius, mode="edge"), 2 * radius + 1), percentile, axis=1
        )

    # A drop in high-frequency detail relative to contrast separates blur from dimming.
    detail = sharp / np.maximum(contrast, 12) ** 2
    normal = baseline(detail, 75)
    blur = np.clip((0.49 - detail / np.maximum(normal, 1e-5)) * 1.7, 0, 1)
    blur[(normal < 0.035) | (contrast < 15) | (blur < 0.12)] = 0
    if blur.max() > 0.24:
        signals.append(timed_signal("gaussian", blur, times, duration))
    base = baseline(light, 50)
    for kind, delta, span in (("flash", light - base, 255 - base), ("black", base - light, base)):
        values = np.where(delta >= 16, np.clip(delta / np.maximum(span, 1), 0, 1), 0)
        if values.max() > 0.09:
            signals.append(timed_signal(kind, values, times, duration))
    return signals


def summarize(rows, end):
    start = rows[0]["t"]
    duration = max(0.01, end - start)
    color = np.median([r["color"] for r in rows], axis=0)
    flow = np.array([r["flow"] for r in rows])
    strength = np.linalg.norm(flow[:, :2], axis=1) * (flow[:, 4] > 0.52)
    motion = float(strength.sum() / duration)
    keyframes = []
    pos = np.zeros(4)
    for i, r in enumerate(rows):
        if i and r.get("anchor") is not None:
            pos = np.array(r["anchor"][:4])
        elif i and r["flow"][4] > 0.52:
            pos += r["flow"][:4]
        if i == 0 or r["sampled"] or i == len(rows) - 1:
            pos = np.clip(pos, [-0.24, -0.24, -0.5, -35], [0.24, 0.24, 1, 35])
            keyframes.append(
                dict(
                    t=round(r["t"] - start, 4),
                    x=round(float(pos[0]), 4),
                    y=round(float(pos[1]), 4),
                    zoom=round(float(pos[2]), 4),
                    rotation=round(float(pos[3]), 3),
                )
            )
    # Rebase zoom-out at its widest frame so the replacement never shrinks below the canvas.
    minimum = min(k["zoom"] for k in keyframes)
    for k in keyframes:
        k["zoom"] = round((1 + k["zoom"]) / (1 + minimum) - 1, 4)
    movement = []
    for field, threshold in (("zoom", 0.025), ("rotation", 1.0), ("x", 0.012), ("y", 0.012)):
        if np.ptp([k[field] for k in keyframes]) >= threshold:
            label = "pan" if field in ("x", "y") else field
            if label not in movement:
                movement.append(label)
    signals = detect_effects(rows, duration)
    luminosity = np.array([np.mean(r["color"]) for r in rows])
    # Measured keyframes already carry the shake. Avoid stacking a synthetic oscillation.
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
        movement=movement,
        keys=keyframes,
    )


def analyze(path, expected=0, rendered=False):
    info = probe(path)
    cap = cv.VideoCapture(path)
    if not cap.isOpened() or not info["w"] or info["duration"] <= 0:
        raise ValueError("Video track required")
    fps = info["fps"]
    n = int(cap.get(cv.CAP_PROP_FRAME_COUNT)) or int(fps * info["duration"])
    ident = "analysis-v7-" + info["hash"]
    old = read("analysis", ident) if not rendered else None
    if old:
        cap.release()
        # A later CapCut import can supply a slot count missing from the local MP4.
        # Keep that hint when reopening the same file without the original link.
        if expected and expected != old.get("slots"):
            old["slots"] = expected
            store("analysis", old)
        if not (directory("Cache") / old["proxy"]).is_file():
            proxy(old)
        return old
    detector = ContentDetector(threshold=27, min_scene_len=max(2, round(fps * 0.21)))
    rows = []
    cuts = []
    prev = None
    anchor = None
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
            color, sharp = measure(small)
            layout = signature(gray)
            boundaries = detector.process_frame(j, small)
            if boundaries:
                cuts.extend(int(k) for k in boundaries)
                prev = None
            flow = [0.0] * 5
            absolute = None
            if not j % period:
                if prev is not None:
                    flow = estimate(prev, gray)
                # Return to the same coordinate system on repeated zoom/blur beats.
                if (
                    anchor is None
                    or (prev is None and layout @ anchor[1] < 0.6)
                    or (j - anchor[3] < fps * 0.35 and sharp > anchor[2] * 2)
                ):
                    anchor = (cv.equalizeHist(gray), layout, sharp, j)
                    absolute = [0.0] * 4
                elif layout @ anchor[1] > 0.75:
                    measured = estimate(anchor[0], cv.equalizeHist(gray))
                    if measured[4] > 0.6:
                        absolute = measured
                prev = gray
            chroma = np.ptp(small[::4, ::4], axis=2).mean()
            rows.append(
                dict(
                    t=round(t, 5),
                    color=color,
                    sharp=sharp,
                    flow=flow,
                    contrast=float(gray.std()),
                    chroma=float(chroma),
                    layout=layout,
                    sampled=j % period == 0,
                    anchor=absolute,
                )
            )
            if j % max(1, int(fps / 3)) == 0:
                progress("Frames", j, n)
            j += 1
    finally:
        cap.release()
    if not j:
        raise ValueError("No decodable frames")
    progress("Frames", j, j)
    bounds = [0] + sorted(set(k for k in cuts if 0 < k < j and not same_shot(rows, k, fps))) + [j]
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
        if m["photo"] and not clip.get("useKeys") and clip.get("motion", 0) > 0.04 and not clip["fx"]:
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
