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

import komentare  # noqa: E402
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
    def test_negative_cumulative_counts_block_but_signed_growth_is_valid(self):
        row = {"id": "bad", "radio": "A", "platform": "Instagram", "mediaType": "photo", "published": RUN,
               "reach": -10, "likes": -1, "durationS": -2}
        self.assertEqual({p["pole"] for p in schema.validate("content", [row])}, {"reach", "likes", "durationS"})
        self.assertEqual(schema.validate("accounts", [{"radio": "A", "platform": "Instagram", "status": "connected",
                                                       "followers": 0, "posts30": 0, "growth30": -0.1, "er": 0}]), [])
        self.assertEqual(schema.validate("weekly", [{"radio": "A", "week": RUN, "followers": -1}])[0]["pole"], "followers")

    def test_looping_video_ratios_are_not_arbitrarily_capped(self):
        row = {"id": "loop", "radio": "A", "platform": "YouTube", "mediaType": "short", "published": RUN,
               "views": 0, "durationS": 30, "avgWatchS": 45, "completion": 1.5}
        self.assertEqual(schema.validate("content", [row]), [])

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
    def test_negative_counts_cannot_receive_ready_verdict_or_negative_er(self):
        with tempfile.TemporaryDirectory() as d:
            stamp = "2026-11-03T05:00:00Z"
            setup_root(d, archiv={"content": [{"id": "bad", "radio": "Rádio A", "platform": "Instagram", "mediaType": "photo",
                                               "published": "2026-11-01", "reach": -10, "likes": 5, "fetchedAt": stamp}],
                                 "accounts": [{"radio": "Rádio A", "platform": "Instagram", "status": "connected", "source": "archiv", "fetchedAt": stamp}]})
            rep = normalize.normalize(d, RUN, AT, CONFIG, MAPA)
            self.assertIn("schématem", rep["verdikt"])
            self.assertTrue(any(p.get("pole") == "reach" for p in rep["problemy"]))
            self.assertIsNone(load(d, "accounts")[0]["er"])

    def test_account_rates_exclude_future_posts_and_invalid_denominators(self):
        base = {"radio": "Rádio A", "platform": "Instagram", "published": "2026-11-01", "likes": 5}
        content = [{**base, "reach": 100}, {**base, "reach": -10}, {**base, "reach": 0},
                   {**base, "reach": None}, {**base, "reach": 100, "likes": -5},
                   {**base, "reach": 100, "published": "2026-12-01", "likes": 90}]
        result = normalize.account_rates([{"radio": "Rádio A", "platform": "Instagram", "source": "archiv"}], content, AT)[0]
        self.assertEqual(result["posts30"], 5)
        self.assertEqual(result["er"], 0.05)

    def test_own_connector_account_retains_incomplete_flag(self):
        accounts, _ = normalize.from_connector([dict(YT[0], complete=False)], "YouTube", "views", "youtube")
        self.assertIs(accounts[0]["complete"], False)
        self.assertEqual(schema.validate("accounts", accounts), [])

    def test_ayrshare_paid_requires_explicit_boolean_mapping(self):
        with tempfile.TemporaryDirectory() as d:
            setup_root(d, ayrshare_posts_radioa=POSTS, ayrshare_analytics_radioa=ANALYTICS)
            raw = os.path.join(d, "data", "raw", RUN)
            rows, _ = normalize.from_ayrshare(raw, MAPA, CONFIG, AT, [])
            self.assertTrue(all(r["paid"] is None for r in rows))
            sets = {name: [] for name in normalize.SETS}
            sets["content"] = rows
            exported = json.loads(normalize.dashboard_cut(sets, RUN, 120, 5000)[0]["content"])
            self.assertTrue(all("paid" not in r for r in exported))
            mapa = json.loads(json.dumps(MAPA))
            mapa["post"]["instagram"]["paid"] = ["analytics.sponsored"]
            for value, expected in [(True, True), (False, False), ("false", None)]:
                analytics = json.loads(json.dumps(ANALYTICS))
                analytics[0]["instagram"]["analytics"]["sponsored"] = value
                normalize.write_json_atomic(os.path.join(raw, "ayrshare_analytics_radioa.json"), analytics)
                rows, _ = normalize.from_ayrshare(raw, mapa, CONFIG, AT, [])
                self.assertIs(next(r for r in rows if r["platform"] == "Instagram")["paid"], expected)

    def test_source_freshness_requires_every_record_not_latest_only(self):
        def source(rows):
            return normalize.source_rows([("archiv", "Archiv", 1, "příspěvky", rows)], AT, 2)[0]
        mixed = source([{"fetchedAt": "2026-11-03T05:00:00Z"}, {"fetchedAt": "2026-10-01T05:00:00Z"}])
        self.assertEqual(mixed["status"], "partial")
        self.assertIsNone(mixed["lastComplete"])
        missing = source([{"fetchedAt": "2026-11-03T05:00:00Z"}, {}])
        self.assertEqual(missing["status"], "partial")
        self.assertIsNone(missing["lastComplete"])
        complete = source([{"fetchedAt": "2026-11-03T05:00:00Z"}, {"fetchedAt": "2026-11-02T05:00:00Z"}])
        self.assertEqual((complete["status"], complete["lastComplete"]), ("connected", "2026-11-02"))

    def test_source_freshness_uses_exact_age_and_rejects_future_measurements(self):
        def source(stamp):
            return normalize.source_rows([("x", "X", 1, "x", [{"fetchedAt": stamp}])], AT, 2)[0]
        self.assertEqual(source("2026-11-01T06:00:00Z")["status"], "connected")
        self.assertEqual(source("2026-11-01T05:59:59Z")["status"], "stale")
        future = source("2026-11-04T06:00:00Z")
        self.assertEqual(future["status"], "stale")
        self.assertIsNone(future["lastComplete"])

    def test_weekly_retention_preserves_older_platform_baseline(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "history.csv")
            with open(path, "w", encoding="utf-8") as f:
                f.write("datum,radio,platform,followers\n2026-10-19,Rádio A,Instagram,100\n"
                        "2026-10-26,Rádio A,YouTube,200\n2026-11-02,Rádio A,YouTube,210\n")
            rows = normalize.build_weekly(path, {"Rádio A"}, weeks=2)
            self.assertEqual(rows, [{"radio": "Rádio A", "week": "2026-10-26", "followers": 300},
                                    {"radio": "Rádio A", "week": "2026-11-02", "followers": 310}])

    def test_empty_rerun_keeps_old_full_set_but_blocks_and_drops_dashboard_cut(self):
        with tempfile.TemporaryDirectory() as d:
            setup_root(d, youtube=YT)
            normalize.normalize(d, RUN, AT, CONFIG, MAPA)
            clean = os.path.join(d, "data", "clean", RUN)
            normalize.write_json_atomic(os.path.join(clean, "custom.json"), {"preserve": True})
            normalize.write_json_atomic(os.path.join(d, "data", "raw", RUN, "youtube.json"), [])
            report = normalize.normalize(d, RUN, AT, CONFIG, MAPA)
            self.assertIn("žádný čerstvý zdroj", report["verdikt"])
            self.assertIn("opakovaný běh nedal data pro", report["verdikt"])
            self.assertEqual(sorted(set(report["ponechano"]) & {"accounts", "competitors"}), ["accounts", "competitors"])
            for name in ("accounts", "competitors"):
                self.assertTrue(os.path.exists(os.path.join(clean, name + ".json")))  # výpadek zdroje nesmaže dobrá data
                self.assertNotIn(name, report["sady"])
                self.assertFalse(os.path.exists(os.path.join(clean, "dashboard", name + ".json")))
            self.assertTrue(os.path.exists(os.path.join(clean, "custom.json")))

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


class Nalada(unittest.TestCase):
    def test_scrub_a_ukazka_bez_kontaktu(self):
        t = komentare.scrub("Super @jan.novak volej +420 777 123 456, a@b.cz https://x.cz/a  díky")
        self.assertEqual(t, "Super volej , díky")
        self.assertEqual(komentare.quote(" ".join(str(i) + "a" for i in range(20))).count(" "), 14)

    def test_priprav_uloz_a_slozeni_do_prispevku(self):
        with tempfile.TemporaryDirectory() as d:
            raw = os.path.join(d, "data", "raw", RUN)
            os.makedirs(raw)
            normalize.write_json_atomic(os.path.join(raw, "ayrshare_comments_radioa.json"), [
                {"platform": "facebook", "nativeId": "1", "response": {"facebook": [{"comment": "Skvělé", "created": "2026-11-02T10:00:00Z"}, {"comment": "Hrozné", "created": "2026-11-02T11:00:00Z"}]}}])
            normalize.write_json_atomic(os.path.join(raw, "youtube_comments.json"), [
                {"own": True, "videoId": "v1", "comments": [{"text": "Kdy další díl?", "published": "2026-11-01"}]},
                {"own": False, "videoId": "k1", "comments": [{"text": "Konkurence", "published": "2026-11-01"}]}])
            self.assertEqual(komentare.prepare(d, RUN, MAPA), 3)
            todo = normalize.read_json(os.path.join(raw, komentare.TODO))
            by = {r["text"]: r["id"] for r in todo}
            normalize.write_json_atomic(os.path.join(raw, komentare.RATED), [
                {"id": by["Skvělé"], "s": 1}, {"id": by["Hrozné"], "s": -1}, {"id": by["Kdy další díl?"], "s": 7}, {"id": "cizi", "s": 1}])
            self.assertEqual(komentare.save(d, RUN), (2, 2, 1))
            self.assertEqual(komentare.prepare(d, RUN, MAPA), 1, "ohodnocené se znovu nenabízejí")
            content = [{"id": "facebook-1"}, {"id": "youtube-v1"}]
            rep = normalize.apply_mood(content, normalize.read_json(komentare.history_path(d)))
            self.assertEqual((content[0]["cPos"], content[0]["cNeu"], content[0]["cNeg"]), (1, 0, 1))
            self.assertEqual([q["s"] for q in content[0]["quotes"]], [-1, 1])
            self.assertNotIn("cPos", content[1], "bez známek zůstává N/A, ne nula")
            self.assertEqual(rep, {"komentaru": 2, "prispevku": 1, "bezPrispevku": 0})

    def test_ukazky_jen_u_novych_prispevku_ve_vyrezu(self):
        rows = [{"id": "a", "published": "2026-11-01", "quotes": [{"s": 1, "t": "x"}]}, {"id": "b", "published": "2026-08-01", "quotes": [{"s": 1, "t": "y"}], "cPos": 1}]
        sets = {n: [] for n in normalize.SETS}
        sets["content"] = rows
        cut = json.loads(normalize.dashboard_cut(sets, RUN, 120, 5000)[0]["content"])
        self.assertIn("quotes", cut[0])
        self.assertNotIn("quotes", cut[1])
        self.assertEqual(cut[1]["cPos"], 1)

    def test_druhy_reakci_prochazi_schematem(self):
        row = {"id": "f", "radio": "A", "platform": "Facebook", "mediaType": "photo", "published": RUN, "rLove": 3, "rAngry": 1, "cNeg": 1, "quotes": [{"s": -1, "t": "x"}]}
        self.assertEqual(schema.validate("content", [row]), [])


if __name__ == "__main__":
    unittest.main(verbosity=1)
