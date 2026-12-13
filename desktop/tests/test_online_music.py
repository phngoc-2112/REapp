"""Offline tests using a locally generated tone and isolated project storage."""

import base64
import json
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

import media
import music_clips as clips
import online_music as music
import store
import render
import numpy as np


class OnlineMusic(unittest.TestCase):
    key = "USUAN1400011"

    def setUp(self):
        self.enterContext(patch.dict(music._cache, clear=True))
        self.enterContext(patch.dict(clips._clips, clear=True))
        self.enterContext(patch.object(clips, "_current", None))
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(store.cfg, Projects=str(self.folder)))
        self.read = self.enterContext(patch.object(music, "_read"))
        self.read.return_value = json.dumps(
            [
                dict(isrc=self.key, title="Test", filename="Test song.mp3", bpm="90"),
                dict(isrc="USUAN1400012", title="Bad", filename="../outside.mp3"),
            ]
        )

    def test_browsing_and_declining_write_nothing(self):
        songs = music.catalog("free")["songs"]
        self.assertEqual(len(songs), 1)
        self.assertNotIn("url", songs[0])
        for answer in (None, False, "true", 1):
            with self.assertRaises(ValueError):
                clips.full_song(self.key, answer)
        self.assertEqual(self.read.call_count, 1)
        self.read.return_value = b"ID3test"
        self.assertEqual(base64.b64decode(music.sample(self.key)), b"ID3test")
        self.read.assert_called_with(
            music.FREE + "mp3-royaltyfree/Test%20song.mp3", music.SAMPLE, True, cancellable=False
        )
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_reject_invalid_audio_and_clean_up(self):
        music.catalog("free")
        for data in (b"<html>Error</html>", b"ID3broken"):
            self.read.return_value = data
            with self.assertRaises(ValueError):
                clips.full_song(self.key, True)
        self.assertFalse(list(self.folder.rglob("*.mp3")))

    def test_full_song_in_memory(self):
        music.catalog("free")
        self.read.return_value = media.ff(
            "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-f", "mp3", "pipe:1"
        )
        first = clips.full_song(self.key, True)
        self.assertEqual(len(first["wave"]), 400)
        self.assertTrue(first["temporary"])
        self.assertIn(music.LICENSE, first["credit"])
        self.assertEqual(clips.memory_audio(first["path"]), self.read.return_value)
        self.assertEqual(self.read.call_count, 2)
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_vietnamese_licensed_highlight(self):
        key = "linhhuong-prior-art-lh26-voc-0011"
        item = dict(
            identifier=key,
            licenseurl=music.LICENSE,
            creator=music.VN_ARTIST,
            title="Defensive Prior Art: Một bài hát (LH26-VOC-0011) - Linh Hương Linux",
        )
        self.read.return_value = json.dumps(
            dict(response=dict(docs=[item, dict(item, licenseurl="unknown")]))
        )
        self.assertEqual(music.catalog("viet")["songs"][0]["title"], "Một bài hát")
        with self.assertRaises(ValueError):
            clips.prepare("viet", key, False)
        self.assertEqual(self.read.call_count, 1)
        self.read.return_value = json.dumps(dict(metadata=dict(item, licenseurl="unknown")))
        with self.assertRaises(ValueError):
            clips.prepare("viet", key, True)
        tone = media.ff(
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=15",
            "-af",
            "adelay=5000",
            "-f",
            "mp3",
            "pipe:1",
        )
        self.read.side_effect = [
            json.dumps(dict(metadata=item, files=[dict(name="song.mp3", size=len(tone))])),
            tone,
        ]
        detail = clips.prepare("viet", key, True)
        token = detail["token"]
        self.assertAlmostEqual(detail["suggestions"][15], 5, delta=0.25)
        with self.assertRaises(ValueError):
            clips.excerpt(token, 0, 15, True, False)
        with self.assertRaises(ValueError):
            clips.excerpt(token, 10, 15)
        sample = base64.b64decode(clips.excerpt(token, 5, 15))
        self.assertEqual(list(self.folder.iterdir()), [])
        song = clips.excerpt(token, 5, 15, True, True)
        self.assertEqual(clips.memory_audio(song["path"]), sample)
        self.assertAlmostEqual(song["duration"], 15, delta=0.1)
        self.assertIn(music.VN_ARTIST, song["credit"])
        self.assertIn(key, song["credit"])
        clips.release(token)
        with self.assertRaises(ValueError):
            clips.excerpt(token, 0, 15)
        self.assertEqual(list(self.folder.iterdir()), [])
        path = self.folder / "local-test.mp3"
        path.write_bytes(tone)
        local = clips.prepare("local", str(path), False)
        self.assertTrue(clips.excerpt(local["token"], 0, 5))
        clips.release(local["token"])

    link = "https://www.tiktok.com/@test/video/123456789"
    address = "https://v16-webapp.tiktok.com/video/test"

    def page(self, **changes):
        item = dict(id="123456789", video=dict(downloadAddr=self.address), music=dict(title="Example"))
        item.update(changes)
        scope = {"webapp.video-detail": {"itemInfo": {"itemStruct": item}}}
        html = (
            '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">'
            + json.dumps({"__DEFAULT_SCOPE__": scope})
            + "</script>"
        )
        page = BytesIO(html.encode())
        page.geturl = lambda: self.link
        return page

    def test_tiktok_respects_permissions_and_limits(self):
        with patch.object(media, "get") as get:
            with self.assertRaises(ValueError):
                clips.prepare("tiktok", self.link, False)
            for url in (
                "https://www.tiktok.com.evil.org/@test/video/123",
                "https://www.tiktok.com/music/123",
            ):
                with self.assertRaises(ValueError):
                    clips.prepare("tiktok", url, True)
            get.assert_not_called()
            for change in (
                dict(privateItem=True),
                dict(downloadOff=True),
                dict(itemControl={"canDownload": False}),
                dict(video=dict(playAddr=self.address)),
                dict(video=dict(downloadAddr="https://other.invalid/video")),
            ):
                get.return_value = self.page(**change)
                with self.assertRaises(ValueError):
                    clips.prepare("tiktok", self.link, True)
            self.assertEqual(get.call_count, 5)
            video = BytesIO(b"")
            video.headers = {"Content-Length": str(clips.TIKTOK_LIMIT + 1)}
            get.side_effect = [self.page(), video]
            with self.assertRaisesRegex(ValueError, "size"):
                clips.prepare("tiktok", self.link, True)
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_tiktok_insert_and_mux_without_source_files(self):
        video = BytesIO(
            media.ff(
                "-f",
                "lavfi",
                "-i",
                "color=size=96x96:rate=15:duration=4",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=500:duration=4",
                "-c:v",
                "libx264",
                "-c:a",
                "aac",
                "-movflags",
                "frag_keyframe+empty_moov",
                "-f",
                "mp4",
                "pipe:1",
            )
        )
        video.headers = {}
        with patch.object(media, "get", side_effect=[self.page(), video]):
            info = clips.prepare("tiktok", "https://vt.tiktok.com/abc/", True)
        self.assertEqual(info["title"], "Example")
        session = info["token"]
        preview = base64.b64decode(clips.excerpt(session, 1, 1))
        song = clips.excerpt(session, 1, 1, True, True)
        clips.release(session)
        self.assertEqual(clips.memory_audio(song["path"]), preview)
        self.assertEqual(list(self.folder.iterdir()), [])
        silent, out = self.folder / "silent.mp4", self.folder / "out.mp4"
        media.ff("-f", "lavfi", "-i", "color=size=96x96:rate=15:duration=4", "-c:v", "libx264", silent)
        render.mux_session_audio(silent, out, preview, 4, "volume=0.5")
        pcm = media.ff("-i", out, "-vn", "-ac", "1", "-ar", "8000", "-f", "f32le", "pipe:1")
        y = np.frombuffer(pcm, np.float32)
        self.assertGreater(len(y), 31000)
        self.assertGreater(np.max(np.abs(y[26000:30000])), 0.01)
        self.assertEqual(set(self.folder.iterdir()), {silent, out})
        clips._clips.clear()
        with self.assertRaises(ValueError):
            clips.memory_audio(song["path"])


if __name__ == "__main__":
    unittest.main()
