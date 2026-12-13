import hashlib
import json
import os
import shutil
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
HOME = Path(os.getenv("REEDIT_HOME", APP / "Data")).resolve()
HOME.mkdir(exist_ok=True, parents=True)
CONFIG = HOME / "settings.json"


def load():
    cfg = {
        "limit": 2048,
        "language": "vi",
        "profiles": [],
        "active": "",
        "calls": 0,
        "tokens": 0,
        "cost": 0,
        "maxPasses": 2,
    }
    for k in ("Cache", "Projects", "Temp", "Exports", "Models"):
        cfg[k] = str(HOME / k)
    if CONFIG.is_file():
        cfg.update(json.loads(CONFIG.read_text("utf-8")))
    return cfg


cfg = load()


def directory(key):
    p = Path(cfg[key])
    p.mkdir(parents=True, exist_ok=True)
    return p


def public():
    return {
        **cfg,
        "profiles": [
            {**{k: v for k, v in p.items() if k != "secret"}, "hasKey": bool(p.get("secret"))}
            for p in cfg["profiles"]
        ],
    }


def save_config():
    tmp = CONFIG.with_suffix(".new")
    tmp.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), "utf-8")
    tmp.replace(CONFIG)


def settings(values):
    for key in ("Cache", "Projects", "Temp", "Exports", "Models"):
        if key in values and values[key] != cfg[key]:
            base = Path(values[key])
            if not base.is_absolute() or str(base).startswith("\\\\"):
                raise ValueError("Select a local directory")
            dest = base / ("REEDIT-" + key)
            dest.mkdir(parents=True, exist_ok=True)
            if key == "Projects" and (directory(key) / "library.db").exists():
                if (dest / "library.db").exists():
                    raise ValueError("A project database already exists here")
                shutil.copy2(directory(key) / "library.db", dest / "library.db")
            cfg[key] = str(dest)
    if "limit" in values:
        cfg["limit"] = max(128, min(65536, int(values["limit"])))
    if "maxPasses" in values:
        cfg["maxPasses"] = max(1, min(5, int(values["maxPasses"])))
    if values.get("language") in ("vi", "en"):
        cfg["language"] = values["language"]
    save_config()
    return public()


@contextmanager
def database():
    db = sqlite3.connect(directory("Projects") / "library.db", timeout=10)
    try:
        db.execute(
            "CREATE TABLE IF NOT EXISTS items(kind TEXT,id TEXT,name TEXT,updated REAL,body TEXT,PRIMARY KEY(kind,id))"
        )
        with db:
            yield db
    finally:
        db.close()


def store(kind, doc):
    if kind not in ("project", "style", "music", "analysis", "vision"):
        raise ValueError("Invalid record")
    ident = doc.get("id") or uuid.uuid4().hex
    doc["id"] = ident
    with database() as db:
        db.execute(
            "INSERT OR REPLACE INTO items VALUES(?,?,?,?,?)",
            (
                kind,
                ident,
                doc.get("name", ""),
                time.time(),
                json.dumps(doc, ensure_ascii=False, allow_nan=False),
            ),
        )
    return ident


def read(kind, ident):
    with database() as db:
        row = db.execute("SELECT body FROM items WHERE kind=? AND id=?", (kind, ident)).fetchone()
    return json.loads(row[0]) if row else None


def listing(kind):
    with database() as db:
        return [
            dict(id=i, name=n, updated=t)
            for i, n, t in db.execute(
                "SELECT id,name,updated FROM items WHERE kind=? ORDER BY updated DESC", (kind,)
            )
        ]


def remove(kind, ident):
    with database() as db:
        db.execute("DELETE FROM items WHERE id=? AND kind=?", (ident, kind))


def fingerprint(path):
    p = Path(path)
    s = p.stat()
    return hashlib.sha256(f"{p.resolve()}:{s.st_size}:{s.st_mtime_ns}".encode()).hexdigest()[:24]


def cached():
    return [
        p
        for p in directory("Cache").glob("re-*")
        if p.is_file() and p.suffix in (".jpg", ".mp4", ".wav", ".png") and not p.is_symlink()
    ]


def trim(clear=False, keep=()):
    files = sorted(cached(), key=lambda p: p.stat().st_mtime)
    size = sum(p.stat().st_size for p in files)
    for path in files:
        if not clear and size <= cfg["limit"] * 1048576:
            break
        if path.name in keep:
            continue
        try:
            n = path.stat().st_size
            path.unlink()
            size -= n
        except OSError:
            pass
    return round(size / 1048576, 1)


cancelled = threading.Event()


def check():
    if cancelled.is_set():
        raise InterruptedError("Cancelled")


_output_lock = threading.Lock()


def write_line(line):
    with _output_lock:
        print(line, flush=True)


def emit(obj):
    write_line(json.dumps(obj, ensure_ascii=True, allow_nan=False, separators=(",", ":")))


def progress(stage, done=0, total=0):
    check()
    emit(dict(event="progress", stage=stage, done=done, total=total))
