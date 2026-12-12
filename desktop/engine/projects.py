import json
import uuid
from pathlib import Path

from media import inspect_media


def draft(path):
    src = Path(path)
    try:
        data = json.loads(src.read_text("utf-8-sig"))
    except (ValueError, UnicodeError):
        raise ValueError(
            "Không đọc được project. Cần draft_content.json dạng JSON mở / Unencrypted JSON required."
        )
    if not isinstance(data.get("tracks"), list) or not isinstance(data.get("materials"), dict):
        raise ValueError("Unsupported CapCut project schema")
    materials = {v["id"]: v for v in data["materials"].get("videos", []) if "id" in v}
    sounds = {v["id"]: v for v in data["materials"].get("audios", []) if "id" in v}
    tracks = data["tracks"]
    clips = []
    known = {}
    warnings = set()
    song = ""

    def available(material):
        name = material.get("path", "")
        p = Path(name)
        if not p.is_absolute():
            p = src.parent / p
        return p if name and not str(p).startswith("\\\\") and p.is_file() else None

    for layer, track in enumerate(tracks):
        for s in track.get("segments", []):
            mid = s.get("material_id")
            target = s.get("target_timerange") or {}
            duration = float(target.get("duration", 0)) / 1e6
            if duration <= 0:
                continue
            if track.get("type") == "audio" and mid in sounds and not song:
                song = str(available(sounds[mid]) or "")
                warnings.add("Audio • timing & mix")
                continue
            if track.get("type") != "video":
                warnings.add(str(track.get("type")) + " track")
                continue
            material = materials.get(mid, {})
            p = available(material)
            if p and mid not in known:
                try:
                    known[mid] = inspect_media(str(p))
                except Exception:
                    warnings.add("Unavailable media")
            if mid not in known:
                warnings.add("Relink source media")
            transform = s.get("clip") or {}
            position = transform.get("transform") or {}
            scale = transform.get("scale") or {}
            keys = {}
            for group in s.get("common_keyframes") or []:
                prop = {
                    "KFTypeScaleX": "zoom",
                    "KFTypeScaleY": "zoom",
                    "KFTypeRotation": "rotation",
                    "KFTypePositionX": "x",
                    "KFTypePositionY": "y",
                }.get(group.get("property_type"))
                if not prop:
                    warnings.add("Unknown keyframe")
                    continue
                for k in group.get("keyframe_list", []):
                    t = k.get("time_offset", 0) / 1e6
                    value = float((k.get("values") or [0])[0])
                    keys.setdefault(t, {"t": t})[prop] = value - 1 if prop == "zoom" else value
            if s.get("extra_material_refs"):
                warnings.add("External effects / materials")
            if len(keys):
                warnings.add("Linear keyframe interpolation")
            clips.append(
                dict(
                    id=uuid.uuid4().hex,
                    src=known.get(mid, {}).get("hash", ""),
                    duration=duration,
                    start=target.get("start", 0) / 1e6,
                    layer=layer,
                    offset=(s.get("source_timerange") or {}).get("start", 0) / 1e6,
                    speed=float(s.get("speed", 1)),
                    rotation=transform.get("rotation", 0),
                    zoom=scale.get("x", 1),
                    x=position.get("x", 0),
                    y=position.get("y", 0),
                    opacity=transform.get("alpha", 1),
                    color=known.get(mid, {}).get("color", [128] * 3),
                    keys=[keys[t] for t in sorted(keys)],
                    useKeys=bool(keys),
                    fx=[],
                    transition="cut",
                )
            )
    if not clips:
        raise ValueError("No compatible video tracks")
    canvas = data.get("canvas_config") or {}
    w = canvas.get("width") or 1080
    h = canvas.get("height") or 1920
    clips.sort(key=lambda c: (c["start"], c["layer"]))
    title = data.get("name") or src.parent.name
    ref = dict(
        name=title,
        w=w,
        h=h,
        ratio=w / h,
        path="",
        fps=data.get("fps", 30),
        duration=max(c["start"] + c["duration"] for c in clips),
        scenes=[],
        beats=[],
        wave=[],
        onsets=[],
        warnings=sorted(warnings),
        version=data.get("version") or data.get("new_version") or "?",
    )
    return dict(ref=ref, name=title, clips=clips, library=list(known.values()), music=song)
