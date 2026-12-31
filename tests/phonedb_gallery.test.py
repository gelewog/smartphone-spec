# Tests for the phonedb scraper's gallery download logic (no network).
import importlib.util
import os
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "scripts", "phonedb_scrape.py")

spec = importlib.util.spec_from_file_location("phonedb_scrape", SCRIPT)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class GalleryDownloadTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.object(mod, "IMGDIR", self.tmp.name)
        patcher.start()
        self.addCleanup(patcher.stop)

        def fake_fetch(url, data=None):
            return b"ok"

        fetcher = mock.patch.object(mod, "fetch", side_effect=fake_fetch)
        fetcher.start()
        self.addCleanup(fetcher.stop)

    def test_all_images_saved_with_indexed_names(self):
        rec = {}
        saved = mod.download_gallery(
            ["https://x/img/a_main.jpg", "https://x/img/a_2.jpg", "https://x/img/a_3.jpg"],
            "test-slug",
            rec,
        )
        self.assertEqual(len(saved), 3)
        names = sorted(os.path.basename(p) for p in saved)
        self.assertEqual(names, ["test-slug.jpg", "test-slug_1.jpg", "test-slug_2.jpg"])
        # gallery_count/gallery_files di-set oleh caller (main), bukan di sini.

    def test_first_image_recorded_as_main(self):
        rec = {}
        saved = mod.download_gallery(["https://x/img/b.jpg", "https://x/img/b_2.jpg"], "dev", rec)
        self.assertEqual(rec["image_file"], saved[0])
        self.assertEqual(rec["image_bytes"], 2)

    def test_failed_download_recorded_not_fatal(self):
        def fake_fetch(url, data=None):
            if url.endswith("_2.jpg"):
                raise OSError("boom")
            return b"ok"

        rec = {}
        with mock.patch.object(mod, "fetch", side_effect=fake_fetch):
            saved = mod.download_gallery(
                ["https://x/img/c.jpg", "https://x/img/c_2.jpg"], "dev", rec
            )
        self.assertEqual(len(saved), 1)
        self.assertEqual(saved[0].endswith("dev.jpg"), True)
        self.assertEqual(rec["image_errors"][0]["img"], "https://x/img/c_2.jpg")

    def test_extension_preserved(self):
        rec = {}
        saved = mod.download_gallery(["https://x/img/d.png"], "dev", rec)
        self.assertTrue(saved[0].endswith(".png"))


class CursorRewindTest(unittest.TestCase):
    """Cursor tidak boleh melewati ekor ID kosong di akhir data.

    Bila run berhenti karena 50 ID kosong berurutan, cursor harus disimpan pada
    posisi tepat setelah perangkat terakhir yang berhasil dibaca — bukan pada
    posisi yang sudah melewati ekor kosong. Tanpa ini, perangkat baru yang
    terbit pada ID setelah ekor tidak akan pernah terbaca oleh cron berikutnya.
    """

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.saved = []
        # Mulai dari 100; perangkat "ada" hanya di 100 dan 101, sisanya kosong.
        self.patches = [
            mock.patch.object(mod, "load_cursor", return_value=100),
            mock.patch.object(mod, "save_cursor", side_effect=self.saved.append),
            mock.patch.object(mod, "load_json", return_value=[]),
            mock.patch.object(mod, "DATA_FILE", os.path.join(self.tmp.name, "d.json")),
            mock.patch.object(mod, "MAX_IDS", 60),
            mock.patch.object(mod, "DELAY", 0),
        ]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)

    def _fake_scrape(self, device_id):
        if device_id in (100, 101):
            return {
                "phonedb_id": device_id,
                "slug": f"dev-{device_id}",
                "specs": {"a": "b"},
                "gallery_count": 1,
                "gallery_files": [],
            }
        return None

    def test_cursor_rewinds_after_empty_tail(self):
        with mock.patch.object(mod, "scrape_by_id", side_effect=self._fake_scrape):
            mod.main()
        # Perangkat terakhir OK = 101, jadi cursor harus 102 (bukan 160).
        self.assertEqual(self.saved[-1], 102)

    def test_cursor_advances_when_no_empty_streak(self):
        # Semua ID 100..159 "ada" → tidak ada deretan kosong, cursor = 160.
        with mock.patch.object(
            mod,
            "scrape_by_id",
            side_effect=lambda i: {
                "phonedb_id": i,
                "slug": f"d-{i}",
                "specs": {"a": "b"},
                "gallery_count": 0,
                "gallery_files": [],
            },
        ):
            mod.main()
        self.assertEqual(self.saved[-1], 160)


if __name__ == "__main__":
    unittest.main()
