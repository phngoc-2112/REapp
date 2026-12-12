import json
import queue
import sys
import threading
import traceback

import pipeline
import providers
import store


def catalog():
    return {kind: store.listing(kind) for kind in ("project", "style", "music")}


def dispatch(m):
    cmd = m["cmd"]
    if cmd == "init":
        print("CACHE " + str(store.directory("Cache")), flush=True)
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
        print("CACHE " + str(store.directory("Cache")), flush=True)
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


def worker():
    while (m := jobs.get()) is not None:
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
    thread = threading.Thread(target=worker, daemon=True)
    thread.start()
    for line in sys.stdin:
        m = json.loads(line)
        if m["cmd"] == "cancel":
            store.cancelled.set()
            store.emit({"id": m["id"], "result": True})
        else:
            jobs.put(m)
    store.cancelled.set()
    jobs.put(None)
    thread.join(1)
