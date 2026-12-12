"""Runs in a separate REEDIT_HOME. Uses the real reference or the user's chosen test file."""

import base64
import json
import secrets
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from copy import deepcopy
from io import StringIO
from pathlib import Path

import analysis
import cv2 as cv
import effects
import media
import numpy as np
import pipeline
import projects
import providers
import render
import shaders
import store

root = Path(__file__).resolve().parents[1]
if store.HOME.name != "Verification":
    raise RuntimeError("Use test.ps1")
source = root / ".tools/reference.mp4"


class Engine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not source.is_file():
            p, _, _ = media.download("https://www.capcut.com/tv2/ZSGM1GMKp/")
            import shutil

            shutil.copyfile(p, source)
        with redirect_stdout(StringIO()):
            cls.ref = analysis.analyze(str(source), 5)
        cls.ref["ratio"] = cls.ref["w"] / cls.ref["h"]
        cls.item = media.inspect_media(str(source))
        cls.frame = cv.imdecode(
            np.frombuffer((store.directory("Cache") / cls.item["thumb"]).read_bytes(), np.uint8),
            cv.IMREAD_COLOR,
        )

    def doc(self):
        return dict(
            name="Kiểm thử",
            ref=self.ref,
            library=[self.item],
            original=True,
            output={"ratio": "9:16", "fps": 24, "size": 720, "codec": "h264", "gpu": False, "bitrate": 5},
            clips=[
                dict(
                    id="a",
                    src=self.item["hash"],
                    start=0,
                    duration=0.75,
                    layer=0,
                    fx=[],
                    transition="cut",
                    keys=[],
                    color=self.item["color"],
                )
            ],
        )

    def test_01_dpapi(self):
        secret = secrets.token_bytes(32)
        blob = providers.protect(secret)
        self.assertNotIn(secret, blob)
        self.assertEqual(secret, providers.protect(blob, True))
        with self.assertRaises(ValueError):
            providers.profile({"base": "http://example.org/v1"})

    def test_02_sqlite_utf8(self):
        d = self.doc()
        ident = store.store("project", d)
        try:
            self.assertEqual(store.read("project", ident)["name"], d["name"])
        finally:
            store.remove("project", ident)

    def test_03_media(self):
        self.assertEqual(self.ref["frames"], 420)
        self.assertEqual(len(self.ref["scenes"]), 1)
        self.assertEqual(self.ref["duration"], 14)
        self.assertEqual(len(self.ref["wave"]), 400)
        self.assertTrue(self.ref["beats"])
        self.assertEqual(media.probe(store.directory("Cache") / self.ref["proxy"])["codec"], "h264")
        self.assertFalse(media.valid("https://capcut.com.badhost.test/a"))
        self.assertFalse(media.valid("file:///sample.mp4"))

    def test_04_match_lock(self):
        doc = self.doc()
        doc["clips"][0].update(locked=True, src="keep")
        doc["clips"].append(dict(id="b", src="", duration=1, color=[100] * 3))
        analysis.match(doc, True)
        self.assertEqual(doc["clips"][0]["src"], "keep")
        self.assertEqual(doc["clips"][1]["src"], self.item["hash"])

    def test_05_effects(self):
        a = cv.resize(self.frame, (160, 224))
        shaders.enabled = False
        for name in effects.REGISTRY:
            with self.subTest(name=name):
                f = dict(id=name, start=0.1, end=0.9, strength=0.85, direction=30)
                self.assertTrue(np.array_equal(effects.apply(a, [f], 0, {}), a))
                b = effects.apply(a, [f], 0.42, {"prev": cv.flip(a, 1)})
                self.assertEqual(b.shape, a.shape)
                self.assertGreater(cv.absdiff(a, b).sum(), 0)
        shaders.enabled = True
        self.assertAlmostEqual(
            effects.curve(dict(start=0, end=1, strength=1, keys=[[0, 0], [1, 1]], ease="smooth"), 0.5), 0.5
        )

    def test_06_gpu(self):
        shaders.enabled = True
        try:
            gl = shaders.context()[0]
        except Exception:
            self.skipTest("OpenGL 3.3 unavailable")
        print(gl.info["GL_RENDERER"])
        for name in shaders.IDS:
            b = shaders.run(self.frame, name, 0.5, 0.2, 0.3)
            self.assertIsNotNone(b)
            self.assertGreater(cv.absdiff(b, self.frame).sum(), 0)

    def test_07_srt_cpu_and_hevc(self):
        with tempfile.TemporaryDirectory(dir=store.directory("Temp")) as tmp:
            path = Path(tmp) / "caption.srt"
            path.write_text("1\n00:00:00,100 --> 00:00:00,700\nChào bạn\n", "utf8")
            doc = self.doc()
            doc["captions"] = pipeline.dispatch(dict(cmd="captions", path=str(path)))
            self.assertEqual(doc["captions"][0]["text"], "Chào bạn")
            doc["clips"][0].update(
                text="Kiểm tra", animated=True, speed=1, speedEnd=0.65, transition="cross"
            )
            second = deepcopy(doc["clips"][0])
            second.update(id="b", start=0.75, offset=0.3, reverse=True, transition="cut")
            doc["clips"].append(second)
            for codec in ("h264", "hevc"):
                doc["output"]["codec"] = codec
                with redirect_stdout(StringIO()):
                    r = render.encode(doc)
                self.assertTrue(r["encoder"].startswith("libx26"))
                try:
                    info = media.probe(r["path"])
                    self.assertEqual(
                        (info["codec"], info["audio"], info["w"], info["h"], info["fps"]),
                        (codec, "aac", 720, 1280, 24),
                    )
                    self.assertAlmostEqual(info["duration"], 1.5, places=1)
                finally:
                    Path(r["path"]).unlink(missing_ok=True)

    def test_08_cancel(self):
        store.cancelled.set()
        try:
            with self.assertRaises(InterruptedError):
                render.encode(self.doc())
        finally:
            store.cancelled.clear()
        self.assertFalse(list(store.directory("Exports").glob("work-*.mp4")))

    def test_09_open_draft_schema(self):
        # Public field structure tested with an isolated fixture, not a claimed CapCut round trip.
        with tempfile.TemporaryDirectory(dir=store.directory("Temp")) as tmp:
            f = Path(tmp) / "draft_content.json"
            f.write_text(
                json.dumps(
                    dict(
                        version=1,
                        materials={"videos": [{"id": "v1", "path": str(source)}]},
                        tracks=[
                            dict(
                                type="video",
                                segments=[
                                    dict(
                                        material_id="v1",
                                        target_timerange=dict(start=500000, duration=2000000),
                                        common_keyframes=[
                                            dict(
                                                property_type="KFTypeRotation",
                                                keyframe_list=[dict(time_offset=250000, values=[12])],
                                            )
                                        ],
                                    )
                                ],
                            )
                        ],
                    )
                )
            )
            d = projects.draft(str(f))
            clip = d["clips"][0]
            self.assertEqual((clip["start"], clip["duration"], clip["keys"][0]["rotation"]), (0.5, 2, 12))
            f.write_bytes(b"\x80\x81\x03")
            self.assertRaises(ValueError, projects.draft, str(f))

    def test_10_evaluation(self):
        b = deepcopy(self.ref)
        b["meanColor"] = [v + 10 for v in b["meanColor"]]
        r = analysis.evaluate(self.ref, b)
        self.assertAlmostEqual(r["colorMAE"], 10)
        self.assertEqual(r["durationMs"], 0)
        self.assertIsNone(r["timingMs"])

    def test_11_template_matching(self):
        js = """import {analyzeLines} from '../lib/detect.js';import fs from 'node:fs';
        const d=JSON.parse(fs.readFileSync(0,'utf8'));
        const result=analyzeLines(d.samples.map(s=>Buffer.from(s,'base64')),d.sw,d.sh,d.slots);
        console.log(JSON.stringify(result.polys))"""
        polys = json.loads(
            subprocess.check_output(
                ["node", "--input-type=module", "-e", js], cwd=root, input=json.dumps(self.ref).encode()
            )
        )
        self.assertEqual(len(polys), 5)
        cap = cv.VideoCapture(str(source))
        try:
            ok, im = cap.read()
        finally:
            cap.release()
        self.assertTrue(ok)
        doc = self.doc()
        doc.update(name="5 pics", id="real", clips=[], library=[])
        for n, poly in enumerate(polys):
            h, w = im.shape[:2]
            x, y = np.floor(np.min(poly, 0) * [w, h]).astype(int)
            x2, y2 = np.ceil(np.max(poly, 0) * [w, h]).astype(int)
            file = root / ".tools" / f"slot{n}.jpg"
            file.write_bytes(media.jpg(im[y:y2, x:x2]))
            doc["library"].append(media.inspect_media(str(file)))
            doc["clips"].append(
                dict(
                    id=str(n),
                    src="",
                    layer=n,
                    start=0,
                    duration=self.ref["duration"],
                    keys=[],
                    poly=poly,
                    fx=[],
                )
            )
        doc["library"].reverse()
        result = analysis.match(doc)
        self.assertEqual([c["src"] for c in result["clips"]], [m["hash"] for m in reversed(doc["library"])])
        doc["ref"] = {k: v for k, v in doc["ref"].items() if k != "samples"}
        store.store("project", doc)

    def test_12_independent_photo_crops(self):
        # Two slots intentionally share a source. Only the first slot should move.
        with tempfile.TemporaryDirectory(dir=store.directory("Temp")) as tmp:
            path = Path(tmp) / "gradient.png"
            pixels = np.zeros((120, 240, 3), np.uint8)
            pixels[:, :, 0] = np.arange(240)
            pixels[:, :, 1] = np.arange(120)[:, None]
            path.write_bytes(cv.imencode(".png", pixels)[1].tobytes())
            item = media.inspect_media(str(path))
            doc = self.doc()
            doc.update(library=[item], original=False)
            clip = doc["clips"][0]
            clip.update(src=item["hash"], poly=[[0, 0], [0.5, 0], [0.5, 1], [0, 1]])
            doc["clips"].append(dict(clip, id="b", poly=[[0.5, 0], [1, 0], [1, 1], [0.5, 1]]))

            def frame(d):
                composer = render.Composer(d, 240, 120)
                try:
                    return composer.frame(0)
                finally:
                    composer.close()

            before = frame(doc)
            clip.update(x=0.25, y=-0.125, zoom=2)
            ident = store.store("project", doc)
            try:
                after = frame(store.read("project", ident))
            finally:
                store.remove("project", ident)
            np.testing.assert_array_equal(after[:, 120:], before[:, 120:])
            np.testing.assert_array_equal(after[:, :120], cv.resize(pixels[15:75, 150:210], (120, 120)))

    def test_13_reference_titles(self):
        sample = pipeline.dispatch(dict(cmd="titleFrame", ref=self.ref, time=0))
        x, y, r, b = sample["region"]
        self.assertTrue(x < 0.11 and y < 0.46 and r > 0.40 and b > 0.56)
        self.assertGreater(y, 0.35)
        doc = self.doc()
        item = media.inspect_media(str(store.directory("Cache") / self.item["thumb"]))
        doc["library"] = [item]
        doc["clips"][0].update(src=item["hash"], duration=1)
        mask = np.full((20, 80), 255, np.uint8)
        mask[:, :40] = 0
        alpha = base64.b64encode(cv.imencode(".png", mask)[1]).decode()
        doc["titles"] = [
            dict(start=0.2, end=0.4, region=[0, 0, 0.5, 0.25], color="#ff0000", alpha=alpha),
            dict(start=0.4, end=0.8, region=[0, 0.5, 1, 1], color="#ffffff", font="serif", text="Tháng năm"),
        ]
        analysis.match(doc)
        composer = render.Composer(doc, 320, 480)
        try:
            base = composer.frame(0)
            graphic = composer.frame(0.2)
            edited = composer.frame(0.4)
            np.testing.assert_array_equal(graphic[10, 100], [0, 0, 255])
            np.testing.assert_array_equal(graphic[10, 10], base[10, 10])
            np.testing.assert_array_equal(edited[:240], base[:240])
            self.assertFalse(np.array_equal(edited[240:], base[240:]))
            np.testing.assert_array_equal(composer.frame(0.8), base)
        finally:
            composer.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
