import json
import queue
import sys
import threading
import traceback

import online_music
import music_clips
import pipeline
import providers
import store


def catalog():
    return {kind: store.listing(kind) for kind in ("project", "style", "music")}


def dispatch(m):
    cmd = m["cmd"]
    if cmd == "musicPrepare":
        return music_clips.prepare(m["source"], m["key"], m.get("consent"))
    if cmd == "musicRelease":
        return music_clips.release(m["token"])
    if cmd in ("musicExcerpt", "musicInsert"):
        return music_clips.excerpt(
            m["token"], m["start"], m["length"], cmd == "musicInsert", m.get("confirmed")
        )
    if cmd == "musicCatalog":
        return online_music.catalog(m["source"], m.get("refresh", False))
    if cmd == "musicLink":
        return online_music.open_link(m["source"], m.get("key"))
    if cmd == "musicSample":
        return online_music.sample(m["key"])
    if cmd == "musicImport":
        return music_clips.full_song(m["key"], m.get("confirmed"))
    if cmd == "init":
        store.write_line("CACHE " + str(store.directory("Cache")))
        return dict(settings=store.public(), catalog=catalog(), cache=store.trim())
    if cmd == "list":
        return catalog()
    if cmd == "save":
        return store.store(m["kind"], m["doc"])
    if cmd == "load":
        return store.read(m["kind"], m["key"])
    if cmd == "delete":
        store.remove(m["kind"], m["key"])
        return catalog()
    if cmd == "settings":
        result = store.settings(m["values"])
        store.write_line("CACHE " + str(store.directory("Cache")))
        return result
    if cmd == "clear":
        return store.trim(True)
    if cmd == "profile":
        return providers.profile(m["profile"])
    if cmd == "models":
        return providers.models()
    if cmd == "test":
        return providers.test()
    return pipeline.dispatch(m)


jobs = queue.Queue()
browsing = queue.Queue()


def worker(inbox):
    while (m := inbox.get()) is not None:
        if inbox is jobs:
            store.cancelled.clear()
        try:
            store.emit({"id": m["id"], "result": dispatch(m)})
        except Exception as ex:
            if store.HOME.name == "Verification":
                traceback.print_exc()
            text = (
                str(ex)[:480]
                if m["cmd"] not in ("profile", "models", "test", "vision", "smartMatch")
                or isinstance(ex, ValueError)
                and str(ex).startswith(
                    ("API ", "Save ", "Select ", "HTTPS ", "Image ", "Vision ", "Re-enter")
                )
                else "API request failed. Check endpoint, model and credentials."
            )
            store.emit({"id": m["id"], "error": text or type(ex).__name__})


if __name__ == "__main__":
    # A slow music source must not hold up project autosave or local editing.
    threading.Thread(target=worker, args=(browsing,), daemon=True).start()
    thread = threading.Thread(target=worker, args=(jobs,), daemon=True)
    thread.start()
    for line in sys.stdin:
        m = json.loads(line)
        if m["cmd"] == "cancel":
            store.cancelled.set()
            store.emit({"id": m["id"], "result": True})
        elif m["cmd"] in (
            "musicCatalog",
            "musicSample",
            "musicPrepare",
            "musicRelease",
            "musicExcerpt",
        ):
            browsing.put(m)
        else:
            jobs.put(m)
    store.cancelled.set()
    browsing.put(None)
    jobs.put(None)
    thread.join(1)
