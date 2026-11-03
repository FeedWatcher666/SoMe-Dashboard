#!/usr/bin/env python3
"""Regresní testy konektorů (bez internetu a bez klíčů): python3 tests/test_connectors.py"""
import json
import os
import sys
import tempfile
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "youtube-napojeni"), os.path.join(ROOT, "meta-napojeni")]

import ad_library  # noqa: E402
import ig_discovery  # noqa: E402
import meta_api  # noqa: E402
import youtube_comments  # noqa: E402
import youtube_fetch as yt  # noqa: E402

NOW = datetime(2026, 11, 3, tzinfo=timezone.utc)
iso = lambda d: (NOW - timedelta(days=d)).isoformat().replace("+00:00", "Z")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def snap(dirname, name, data):
    with open(os.path.join(dirname, name), "w") as f:
        json.dump(data, f)


class Network(unittest.TestCase):
    def failing(self, exc):
        calls = []
        def opener(url, timeout):
            calls.append(url)
            raise exc
        return opener, calls

    def test_youtube_urlerror_retries_then_runtimeerror(self):
        opener, calls = self.failing(urllib.error.URLError("dns"))
        with self.assertRaises(RuntimeError):
            yt.get("channels", {}, "k", opener=opener, sleep=lambda s: None)
        self.assertEqual(len(calls), yt.RETRIES)

    def test_meta_timeout_retries_then_runtimeerror(self):
        opener, calls = self.failing(TimeoutError("timed out"))
        with self.assertRaises(RuntimeError):
            meta_api.get_url("https://x", opener=opener, sleep=lambda s: None)
        self.assertEqual(len(calls), meta_api.RETRIES)

    def test_run_survives_network_error(self):
        def ch(ref, key):
            raise RuntimeError("YouTube API nedostupné")
        rows, shot, errs = yt.run({"channels": [{"brand": "A", "channel": "@a"}]}, "k", NOW, "/nonexistent", ch, None)
        self.assertEqual((rows, shot), ([], {}))
        self.assertTrue(errs[0].startswith("A:"))


class Paging(unittest.TestCase):
    def test_youtube_pages_until_window_covered(self):
        pages = {None: {"items": [{"contentDetails": {"videoId": f"v{i}", "videoPublishedAt": iso(i / 2)}} for i in range(50)], "nextPageToken": "p2"},
                 "p2": {"items": [{"contentDetails": {"videoId": "old", "videoPublishedAt": iso(60)}}], "nextPageToken": "p3"}}
        def get(path, params, key):
            if path == "playlistItems":
                return pages[params.get("pageToken")]
            return {"items": [{"id": i, "snippet": {"title": i, "publishedAt": iso(60 if i == "old" else int(i[1:]))}, "statistics": {"viewCount": "10", "likeCount": "1"}} for i in params["id"].split(",")]}
        vids, complete = yt.videos_window("UU", "k", since=NOW - timedelta(days=30), get=get)
        self.assertEqual(len(vids), 51)
        self.assertTrue(complete)
        self.assertIsNone(vids[0]["comments"])  # chybějící počet není 0

    def test_youtube_cap_marks_incomplete(self):
        get = lambda path, params, key: ({"items": [{"contentDetails": {"videoId": "x", "videoPublishedAt": iso(1)}}], "nextPageToken": "n"} if path == "playlistItems" else {"items": []})
        _, complete = yt.videos_window("UU", "k", since=NOW - timedelta(days=30), max_pages=2, get=get)
        self.assertFalse(complete)

    def test_recent_videos_keeps_list_interface(self):
        get = lambda path, params, key: ({"items": [{"contentDetails": {"videoId": "a"}}]} if path == "playlistItems" else {"items": [{"id": "a", "snippet": {"title": "A", "publishedAt": iso(1)}, "statistics": {}}]})
        vids = yt.recent_videos("UU", "k", get=get)
        self.assertIsInstance(vids, list)
        self.assertEqual(vids[0]["id"], "a")

    def test_comments_run_with_recent_videos_shape(self):
        rows, errs = youtube_comments.run({"channels": [{"brand": "T", "channel": "@t"}]}, "k", videos=1,
                                          fetch_channel=lambda r, k: {"contentDetails": {"relatedPlaylists": {"uploads": "U"}}},
                                          fetch_videos=lambda u, k: [{"id": "a", "title": "A", "published": iso(1), "views": 1}],
                                          fetch_comments=lambda v, k, n: [])
        self.assertEqual((len(rows), errs), (1, []))

    def test_instagram_pages_with_cursor(self):
        calls = []
        def get(uid, params, token):
            calls.append(params["fields"])
            first = len(calls) == 1
            data = [{"id": str(i), "timestamp": iso(i if first else 40)} for i in range(5 if first else 1)]
            paging = {"cursors": {"after": "C1"}, "next": "https://n"} if first else {}
            return {"business_discovery": {"username": "u", "followers_count": 10, "media": {"data": data, "paging": paging}}}
        bd, media, complete = ig_discovery.discover("1", "u", "t", since=NOW - timedelta(days=30), min_media=1, get=get)
        self.assertEqual(len(media), 6)
        self.assertTrue(complete)
        self.assertIn(".after(C1)", calls[1])

    def test_ads_cap_marks_incomplete(self):
        page = {"data": [{"id": str(i)} for i in range(100)], "paging": {"next": "https://n"}}
        ads, complete = ad_library.fetch_ads("t", "CZ", page_id="1", max_ads=150, get=lambda *a: page, get_url=lambda u: page)
        self.assertEqual(len(ads), 150)
        self.assertFalse(complete)


class Growth(unittest.TestCase):
    def test_old_baseline_is_na(self):
        with tempfile.TemporaryDirectory() as d:
            snap(d, (NOW - timedelta(days=200)).date().isoformat() + ".json", {"UC": 100})
            self.assertEqual(yt.growth_info("UC", 110, NOW, d), {"growth30": None, "growth30Baseline": None, "growth30Days": None})
            snap(d, "ig-" + (NOW - timedelta(days=90)).date().isoformat() + ".json", {"u": 100})
            self.assertIsNone(ig_discovery.growth("u", 110, NOW, d))

    def test_baseline_within_tolerance_records_date_and_days(self):
        with tempfile.TemporaryDirectory() as d:
            snap(d, (NOW - timedelta(days=28)).date().isoformat() + ".json", {"UC": 100})
            snap(d, (NOW - timedelta(days=31)).date().isoformat() + ".json", {"UC": 50})
            g = yt.growth_info("UC", 110, NOW, d)
            self.assertEqual((g["growth30"], g["growth30Days"]), (1.2, 31))  # nejblíž 30 dnům
            self.assertEqual(g["growth30Baseline"], (NOW - timedelta(days=31)).date().isoformat())


class Saving(unittest.TestCase):
    def test_all_failed_keeps_old_output_and_snapshot(self):
        with tempfile.TemporaryDirectory() as d:
            out, sd = os.path.join(d, "out"), os.path.join(d, "snap")
            os.makedirs(out); os.makedirs(sd)
            snap(out, "youtube.json", [{"brand": "A", "fetchedAt": "2026-11-01T06:00:00+00:00"}])
            snap(sd, NOW.date().isoformat() + ".json", {"UCa": 5})
            rows, status = yt.save([], {}, ["A: YouTube API nedostupné"], NOW, out, sd)
            self.assertEqual(status["status"], "error")
            self.assertEqual(load((os.path.join(out, "youtube.json"))), [{"brand": "A", "fetchedAt": "2026-11-01T06:00:00+00:00"}])
            self.assertEqual(load((os.path.join(sd, NOW.date().isoformat() + ".json"))), {"UCa": 5})
            self.assertEqual(load((os.path.join(out, "youtube.status.json")))["status"], "error")

    def test_partial_marks_old_rows_stale_and_merges_snapshot(self):
        with tempfile.TemporaryDirectory() as d:
            out, sd = os.path.join(d, "out"), os.path.join(d, "snap")
            os.makedirs(out); os.makedirs(sd)
            snap(out, "youtube.json", [{"brand": "A", "fetchedAt": "2026-11-01"}, {"brand": "B", "fetchedAt": "2026-11-01"}])
            snap(sd, NOW.date().isoformat() + ".json", {"UCa": 5})
            rows, status = yt.save([{"brand": "B", "fetchedAt": NOW.isoformat()}], {"UCb": 7}, ["A: chyba"], NOW, out, sd)
            saved = {r["brand"]: r for r in load((os.path.join(out, "youtube.json")))}
            self.assertEqual(status["status"], "partial")
            self.assertTrue(saved["A"]["stale"])
            self.assertEqual(saved["A"]["fetchedAt"], "2026-11-01")  # staré se netváří jako čerstvé
            self.assertNotIn("stale", saved["B"])
            self.assertEqual(load((os.path.join(sd, NOW.date().isoformat() + ".json"))), {"UCa": 5, "UCb": 7})
            self.assertFalse([f for f in os.listdir(out) if ".tmp-" in f])

    def test_instagram_all_failed_keeps_output(self):
        with tempfile.TemporaryDirectory() as d:
            snap(d, "instagram.json", [{"brand": "A"}])
            rows, status = ig_discovery.save([], {}, ["A: x"], NOW, d, os.path.join(d, "s"))
            self.assertEqual(status["status"], "error")
            self.assertEqual(load((os.path.join(d, "instagram.json"))), [{"brand": "A"}])

    def test_ads_partial_keeps_stale_brand(self):
        with tempfile.TemporaryDirectory() as d:
            snap(d, "ads.json", {"fetchedAt": "2026-11-01", "brands": [{"brand": "A", "summary": {}}]})
            data = ad_library.save([{"brand": "B", "summary": {}, "complete": True}], ["A: x"], NOW, d)
            a = [b for b in data["brands"] if b["brand"] == "A"][0]
            self.assertEqual((data["status"], a["stale"], a["fetchedAt"]), ("partial", True, "2026-11-01"))


class AdTargets(unittest.TestCase):
    def test_placeholder_page_with_terms_uses_terms(self):
        self.assertEqual(ad_library.target({"pageId": "DOPLNIT", "searchTerms": "Rádio"}), ("terms", "Rádio"))

    def test_invalid_configs_fail_before_api(self):
        called = []
        fetch = lambda *a: called.append(a)
        for c in ({"pageId": "DOPLNIT", "searchTerms": None}, {"pageId": "abc"}, {"pageId": "", "searchTerms": "DOPLNIT"}):
            out, errs = ad_library.run({"ads": [{"brand": "X", **c}]}, "t", NOW.date(), fetch=fetch)
            self.assertEqual(out, [])
            self.assertTrue(errs)
        self.assertEqual(called, [])

    def test_numeric_page_id(self):
        self.assertEqual(ad_library.target({"pageId": " 123 ", "searchTerms": "x"}), ("page", "123"))


if __name__ == "__main__":
    unittest.main(verbosity=1)
