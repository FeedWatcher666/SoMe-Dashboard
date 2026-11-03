#!/usr/bin/env python3
"""Regresní testy pevného převodu dat (pipeline/normalize.py) a schématu sad: python3 tests/test_pipeline.py"""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))

import normalize  # noqa: E402
import schema  # noqa: E402

RUN = "2026-11-03"
AT = datetime(2026, 11, 3, 6, tzinfo=timezone.utc)
MAPA = normalize.read_json(os.path.join(ROOT, "pipeline", "ayrshare_mapa.json"))
CONFIG = {"stanice": ["Rádio A"], "ayrshareProfily": {"radioa": "Rádio A"}, "cerstvostDni": 2,
          "stitky": {"goal": {"#objevovani": "discovery"}, "format": {"#soutez": "Soutěž"}}}

YT = [
    {"brand": "Rádio A", "own": True, "platform": "YouTube", "followers": 1200, "growth30": 0.1, "growth30Baseline": "2026-10-04", "growth30Days": 30,
     "er": 0.04, "postsWeek": 1.2, "views30": 9000, "videos30": 5, "complete": True, "fetchedAt": "2026-11-03T05:10:00+00:00"},
    {"brand": "Konkurent", "own": False, "platform": "YouTube", "followers": 5000, "growth30": None, "growth30Baseline": None, "growth30Days": None,
     "er": 0.02, "postsWeek": 3.0, "videos30": 13, "complete": False, "fetchedAt": "2026-11-03T05:10:00+00:00"},
]
POSTS = {"history": [{"id": "ay1", "post": "Hrajeme o lístky #soutez #objevovani", "created": "2026-11-01T10:00:00Z",
                      "postIds": [{"platform": "instagram", "id": "ig9"}, {"platform": "tiktok", "id": "tt9"}]}]}
ANALYTICS = [{"id": "ay1",
              "instagram": {"analytics": {"reachCount": 500, "likeCount": 40, "commentsCount": 5, "sharesCount": 0, "savedCount": 3, "mediaProductType": "REELS"}},
              "tiktok": {"analytics": {"videoViews": 2000, "likeCount": 100}}}]


def setup_root(d, **files):
    raw = os.path.join(d, "data", "raw", RUN)
    os.makedirs(raw)
    for name, data in files.items():
        with open(os.path.join(raw, name + ".json"), "w", encoding="utf-8") as f:
            json.dump(data, f)
    return d


def load(d, name):
    with open(os.path.join(d, "data", "clean", RUN, name + ".json"), encoding="utf-8") as f:
        return json.load(f)


class Schema(unittest.TestCase):
    def test_sample_data_matches_schema(self):
        for name in ("content", "accounts", "competitors", "weekly", "sources", "runs"):
            rows = normalize.read_json(os.path.join(ROOT, "dashboard", "ukazkova-data", name + ".json"))
            self.assertEqual(schema.validate(name, rows), [], name)

    def test_catches_bad_rows(self):
        probs = schema.validate("content", [
            {"id": "1", "radio": "A", "platform": "Instagram", "mediaType": "video", "published": "2026-11-01", "reach": 5},
            {"id": "1", "radio": "A", "platform": "Instagram", "mediaType": "photo", "published": "1. 11.", "reach": float("nan")},
            {"id": "2", "radio": "A", "platform": "Instagram", "mediaType": "photo", "published": "2026-11-01"},
        ])
        kinds = {(p["radek"], p["pole"]) for p in probs}
        self.assertIn((0, "mediaType"), kinds)       # nepovolená hodnota
        self.assertIn((1, "published"), kinds)       # špatné datum
        self.assertIn((1, "reach"), kinds)           # NaN není číslo
        self.assertIn((1, "id"), kinds)              # duplicita
        self.assertFalse(any(p["radek"] == 2 for p in probs))  # bez jmenovatele smí být (hlásí kontrola.json)
        self.assertEqual(normalize.without_denominator([{"platform": "Facebook"}, {"platform": "Facebook", "reach": 3}]), {"Facebook": 1})


class Normalize(unittest.TestCase):
    def test_connectors_split_into_accounts_and_competitors(self):
        with tempfile.TemporaryDirectory() as d:
            rep = normalize.normalize(setup_root(d, youtube=YT), RUN, AT, CONFIG, MAPA)
            self.assertEqual(rep["verdikt"], "připraveno")
            acc, comp = load(d, "accounts"), load(d, "competitors")
            self.assertEqual((acc[0]["radio"], acc[0]["posts30"], acc[0]["erBasis"]), ("Rádio A", 5, "views"))
            self.assertEqual((comp[0]["brand"], comp[0]["complete"]), ("Konkurent", False))
            self.assertIsNone(comp[0]["growth30"])  # N/A zůstane N/A
            src = load(d, "sources")[0]
            self.assertEqual((src["id"], src["status"]), ("youtube", "partial"))  # neúplný kanál → partial

    def test_same_input_same_output(self):
        outs = []
        for _ in range(2):
            with tempfile.TemporaryDirectory() as d:
                normalize.normalize(setup_root(d, youtube=YT), RUN, AT, CONFIG, MAPA)
                outs.append({n: load(d, n) for n in ("accounts", "competitors", "sources", "kontrola")})
        self.assertEqual(outs[0], outs[1])

    def test_stale_only_source_blocks(self):
        with tempfile.TemporaryDirectory() as d:
            old = [dict(r, stale=True, fetchedAt="2026-10-20T05:00:00+00:00") for r in YT]
            rep = normalize.normalize(setup_root(d, youtube=old), RUN, AT, CONFIG, MAPA)
            self.assertIn("žádný čerstvý zdroj", rep["verdikt"])
            self.assertTrue(load(d, "accounts")[0]["stale"])

    def test_ayrshare_mapping_and_unverified_gate(self):
        with tempfile.TemporaryDirectory() as d:
            setup_root(d, ayrshare_posts_radioa=POSTS, ayrshare_analytics_radioa=ANALYTICS,
                       ayrshare_accounts_radioa={"instagram": {"analytics": {"followersCount": 800}}})
            rep = normalize.normalize(d, RUN, AT, CONFIG, MAPA)
            self.assertTrue(rep["verdikt"].startswith("blokováno"))
            self.assertIn("není ověřené", rep["verdikt"])
            c = {r["platform"]: r for r in load(d, "content")}
            ig, tt = c["Instagram"], c["TikTok"]
            self.assertEqual((ig["reach"], ig["likes"], ig["saves"], ig["shares"], ig["mediaType"]), (500, 40, 3, 0, "reel"))
            self.assertEqual((ig["goal"], ig["format"], ig["published"], ig["ageHours"]), ("discovery", "Soutěž", "2026-11-01", 44.0))
            self.assertIsNone(tt["reach"])          # TikTok má zhlédnutí, ne dosah
            self.assertEqual(tt["views"], 2000)
            self.assertIsNone(tt["comments"])       # chybí v odpovědi → null, ne 0
            a = load(d, "accounts")[0]
            self.assertEqual((a["followers"], a["posts30"], a["erBasis"]), (800, 1, "reach"))
            self.assertAlmostEqual(a["er"], 0.096)  # (40+5+0+3) / 500
            self.assertEqual(schema.validate("content", load(d, "content")), [])

    def test_verified_mapping_passes(self):
        with tempfile.TemporaryDirectory() as d:
            setup_root(d, ayrshare_posts_radioa=POSTS, ayrshare_analytics_radioa=ANALYTICS)
            rep = normalize.normalize(d, RUN, AT, CONFIG, dict(MAPA, verified=True))
            self.assertEqual(rep["verdikt"], "připraveno")

    def test_unknown_profile_is_reported_not_guessed(self):
        with tempfile.TemporaryDirectory() as d:
            setup_root(d, ayrshare_posts_neznamy=POSTS)
            rep = normalize.normalize(d, RUN, AT, CONFIG, MAPA)
            self.assertTrue(any("neznamy" in p.get("problem", "") for p in rep["problemy"]))
            self.assertNotIn("content", rep["sady"])

    def test_missing_media_type_is_schema_problem(self):
        with tempfile.TemporaryDirectory() as d:
            analytics = [{"id": "ay1", "instagram": {"analytics": {"reachCount": 5}}}]
            setup_root(d, ayrshare_posts_radioa={"history": [dict(POSTS["history"][0], postIds=[{"platform": "instagram", "id": "x"}])]},
                       ayrshare_analytics_radioa=analytics)
            rep = normalize.normalize(d, RUN, AT, CONFIG, dict(MAPA, verified=True))
            self.assertIn("schématem", rep["verdikt"])
            self.assertTrue(any(p.get("pole") == "mediaType" for p in rep["problemy"]))

    def test_suspicious_zero_reach_flagged(self):
        with tempfile.TemporaryDirectory() as d:
            analytics = [{"id": "ay1", "instagram": {"analytics": {"reachCount": 0, "mediaProductType": "REELS"}}}]
            setup_root(d, ayrshare_posts_radioa=POSTS, ayrshare_analytics_radioa=analytics)
            rep = normalize.normalize(d, RUN, AT, CONFIG, MAPA)
            self.assertTrue(any(z["pole"] == "reach" for z in rep["podezreleNuly"]))

    def test_weekly_from_history(self):
        with tempfile.TemporaryDirectory() as d:
            setup_root(d, youtube=YT)
            os.makedirs(os.path.join(d, "data", "historie"))
            with open(os.path.join(d, "data", "historie", "sledujici.csv"), "w", encoding="utf-8") as f:
                f.write("datum,radio,platform,followers\n"
                        "2026-10-26,Rádio A,YouTube,1000\n2026-10-27,Rádio A,Instagram,500\n"
                        "2026-10-28,Rádio A,YouTube,1100\n"            # poslední den týdne vyhrává
                        "2026-11-02,Rádio A,YouTube,1200\n"            # Instagram v týdnu chybí → poslední známý stav
                        "2026-11-02,Konkurent,YouTube,9999\n")         # konkurence do weekly nepatří
            normalize.normalize(d, RUN, AT, CONFIG, MAPA)
            self.assertEqual(load(d, "weekly"), [{"radio": "Rádio A", "week": "2026-10-26", "followers": 1600},
                                                 {"radio": "Rádio A", "week": "2026-11-02", "followers": 1700}])

    def test_no_sources_blocks_and_writes_only_report(self):
        with tempfile.TemporaryDirectory() as d:
            rep = normalize.normalize(setup_root(d), RUN, AT, CONFIG, MAPA)
            self.assertIn("žádný čerstvý zdroj", rep["verdikt"])
            self.assertEqual(sorted(os.listdir(os.path.join(d, "data", "clean", RUN))), ["kontrola.json"])


if __name__ == "__main__":
    unittest.main(verbosity=1)
