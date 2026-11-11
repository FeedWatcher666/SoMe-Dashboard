#!/usr/bin/env python3
"""Regresní testy náhledů (pipeline/nahledy.py): python3 tests/test_nahledy.py. Bez sítě, obrázky jsou v mezipaměti."""
import base64
import json
import os
import shutil
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))

import nahledy  # noqa: E402

# Nejmenší platný JPEG 1×1 px
JPEG = base64.b64decode("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=")


class TestNahledy(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d)

    def cache(self, src):
        with open(os.path.join(self.d, nahledy.cache_name(src)), "wb") as f:
            f.write(JPEG)

    def test_only_posts_in_cut_with_source_newest_first(self):
        full = [{"url": "u1", "thumbUrl": "https://i.ytimg.com/vi/1/mqdefault.jpg", "published": "2026-11-01"},
                {"url": "u2", "thumbUrl": "https://i.ytimg.com/vi/2/mqdefault.jpg", "published": "2026-11-02"},
                {"url": "u3", "published": "2026-11-02"},
                {"url": "stary", "thumbUrl": "https://i.ytimg.com/vi/3/mqdefault.jpg", "published": "2025-01-01"}]
        cut = [{"url": "u1"}, {"url": "u2"}, {"url": "u3"}]
        for r in full:
            if r.get("thumbUrl"):
                self.cache(r["thumbUrl"])
        rows, s = nahledy.build(full, cut, self.d, fetch=False)
        self.assertEqual(rows[0], {"url": "#", "vypadlo": 0})  # bez zkrácení nemá řádek datum „od“
        self.assertEqual([r["url"] for r in rows[1:]], ["u2", "u1"])
        self.assertTrue(all(r["img"].startswith("data:image/jpeg;base64,") for r in rows[1:]))
        self.assertEqual((s["vyrez"], s["sOdkazem"], s["nahledu"], s["chyby"]), (3, 2, 2, 0))

    def test_missing_image_without_download_is_error_not_guess(self):
        rows, s = nahledy.build([{"url": "u1", "thumbUrl": "https://example.com/x.jpg"}], [{"url": "u1"}], self.d, fetch=False)
        self.assertEqual((rows, s["chyby"]), ([], 1))

    def test_size_limit_drops_oldest(self):
        full = [{"url": f"u{i}", "thumbUrl": f"https://i.ytimg.com/vi/{i}/mqdefault.jpg", "published": f"2026-11-0{i}"} for i in range(1, 4)]
        for r in full:
            self.cache(r["thumbUrl"])
        one = len(json.dumps(nahledy.build(full[:1], [{"url": "u1"}], self.d, fetch=False)[0][1], separators=(",", ":")))
        rows, s = nahledy.build(full, [{"url": r["url"]} for r in full], self.d, fetch=False, max_kb=(64 + 2 * (one + 1) + 5) / 1024)
        self.assertEqual([r["url"] for r in rows[1:]], ["u3", "u2"])
        self.assertEqual(rows[0], {"url": "#", "vypadlo": 1, "od": "2026-11-02"})
        self.assertEqual((s["vypadloPresLimit"], s["od"]), (1, "2026-11-02"))

    def test_download_rejects_non_http(self):
        self.assertEqual(nahledy.download("file:///etc/passwd", os.path.join(self.d, "x")), "není odkaz http(s)")


if __name__ == "__main__":
    unittest.main()
