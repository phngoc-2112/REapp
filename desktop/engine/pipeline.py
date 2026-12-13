import base64
import copy
from pathlib import Path

import analysis
import cv2 as cv
import effects
import lettering
import layout
import media
import music_clips
import numpy as np
import projects
import providers
import render
import store


def preview(doc, passes):
    work = copy.deepcopy(doc)
    ref = doc["ref"]
    results = []
    chosen = None
    score = float("inf")
    count = (
        max(1, min(int(passes), store.cfg["maxPasses"]))
        if ref.get("scenes") and not doc.get("backdrop")
        else 1
    )
    for index in range(count):
        store.progress("Preview", index, count)
        item = render.encode(work, True)
        if not ref.get("scenes"):
            return dict(**item, metrics=[], correction=[])
        measured = analysis.analyze(item["path"], rendered=True)
        delta = analysis.evaluate(ref, measured)
        results.append(delta)
        # Only optimize the measured channel means; keep the best measured pass.
        if delta["colorMAE"] < score:
            if chosen:
                Path(chosen["path"]).unlink(missing_ok=True)
            chosen = dict(**item, correction=work.get("correction", []))
            score = delta["colorMAE"]
        else:
            Path(item["path"]).unlink(missing_ok=True)
            break
        if score < 3:
            break
        now = work.get("correction") or [0, 0, 0]
        work["correction"] = (
            np.clip(np.array(now) + np.array(delta["delta"]) * 0.75, -50, 50).round(2).tolist()
        )
    return dict(**chosen, metrics=results)


def dispatch(m):
    cmd = m["cmd"]
    doc = m.get("doc", {})
    if cmd == "titleFrame":
        return lettering.sample(m["ref"], m["time"])
    if cmd == "recognizeTitle":
        return lettering.recognize(m["alpha"])
    if cmd == "captions":
        import re

        path = Path(m["path"])
        if path.suffix.lower() != ".srt" or path.stat().st_size > 3000000:
            raise ValueError("SRT size or format")
        text = path.read_text("utf-8-sig")
        stamp = r"(\d+:\d\d:\d\d[,\.]\d{1,3})"

        def seconds(v):
            h, m, s = v.replace(",", ".").split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)

        rows = []
        for block in re.split(r"\n\s*\n", text.strip()):
            q = re.search(stamp + r"\s*-->\s*" + stamp + r"[^\n]*\n(.+)", block, re.S)
            if q and seconds(q[2]) > seconds(q[1]):
                rows.append(
                    dict(start=seconds(q[1]), end=seconds(q[2]), text=re.sub(r"<[^>]+>", "", q[3])[:300])
                )
        if not rows:
            raise ValueError("No UTF-8 SubRip cues")
        return rows
    if cmd == "restore":
        if (doc.get("song") or {}).get("temporary"):
            try:
                music_clips.memory_audio(doc.get("music"))
            except ValueError:
                doc["song"]["expired"] = True
                doc["preview"] = None
        cached = store.directory("Cache")
        ref = doc["ref"]
        if ref.get("path") and not ref.get("layout") and not any(c.get("poly") for c in doc["clips"]):
            ref["layout"] = layout.detect(ref)
        if (
            ref.get("path")
            and Path(ref["path"]).is_file()
            and (
                not ref.get("proxy")
                or not (cached / ref["proxy"]).is_file()
                or not (cached / ref.get("thumb", "")).is_file()
            )
        ):
            media.proxy(ref)
            if ref.get("thumb"):
                (cached / Path(ref["thumb"]).name).write_bytes(
                    base64.b64decode(media.sample_jpeg(ref["path"], 0))
                )
        if doc.get("preview") and not (cached / doc["preview"]["file"]).is_file():
            doc["preview"] = None
        for item in doc["library"]:
            if not (cached / item["thumb"]).is_file() and Path(item["path"]).is_file():
                new = media.inspect_media(item["path"])
                item["thumb"] = new["thumb"]
        return doc
    if cmd == "reference":
        path = m.get("path")
        expected = 0
        name = ""
        if m.get("link"):
            path, expected, name = media.download(m["link"])
        info = analysis.analyze(path, expected)
        info["ratio"] = info["w"] / info["h"]
        info["layout"] = layout.detect(info)
        if name:
            info["name"] = name
        store.trim(keep=(info["thumb"], info["proxy"]))
        return info
    if cmd == "importDraft":
        return projects.draft(m["path"])
    if cmd in ("media", "music"):
        result = []
        for i, p in enumerate(m["paths"]):
            store.progress("Media", i, len(m["paths"]))
            if cmd == "media":
                result.append(media.inspect_media(p))
            else:
                info = media.probe(p)
                if not info["audio"]:
                    raise ValueError("No audio track")
                info.update(media.sound(p))
                info["id"] = info["hash"]
                store.store("music", info)
                result.append(info)
        return result
    if cmd == "match":
        return analysis.match(doc, m.get("avoid", False))
    if cmd == "smartMatch":
        return providers.smart_match(doc)
    if cmd == "vision":
        return providers.suggest(doc, ["none", *effects.REGISTRY])
    if cmd == "fx":
        frame = cv.imread(str(store.directory("Cache") / Path(m["thumb"]).name))
        if frame is None:
            raise ValueError("Reload reference to rebuild thumbnails")
        frame = cv.resize(frame, (120, 116))
        return {
            k: base64.b64encode(
                media.jpg(fn(frame, k, 0.68, 0.55, 0.38, {"prev": cv.flip(frame, 1)}))
            ).decode()
            for k, fn in effects.REGISTRY.items()
        }
    if cmd == "still":
        return render.still(doc, m["time"])
    if cmd == "preview":
        result = preview(doc, m.get("passes", 1))
        store.trim(
            keep=[result["file"], doc["ref"].get("proxy"), doc["ref"].get("thumb")]
            + [i["thumb"] for i in doc["library"]]
        )
        return result
    if cmd == "export":
        return render.encode(doc)
    raise ValueError("Unknown operation")
