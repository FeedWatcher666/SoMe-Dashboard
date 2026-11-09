"""Regrese oponentury: opravitelnost metadat, jednotky a časové hranice."""
import json
import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(__file__)), "trendwatcher"))
from radar import db, importer, report, scoring

NOW = datetime(2026, 11, 9, 12, tzinfo=timezone.utc)


class AuditRegressions(unittest.TestCase):
    def setUp(self):
        self.conn = db.connect(":memory:")
        self.cfg = db.config("scoring")
        self.platforms = db.config("markets")["platforms"]

    def tearDown(self):
        self.conn.close()

    def row(self, number=0, **overrides):
        return {"trend": "Test", "url": f"https://example.com/{number}", "platform": "TikTok",
                "market": "CZ", "creator": f"Autor {number}", "country": "CZ",
                "published_at": db.utc(NOW - timedelta(days=1)),
                "observed_at": db.utc(NOW - timedelta(days=1)), "views": "0",
                "market_confidence": "0.9", "sponsored": "no", "verified": "yes", **overrides}

    def add(self, rows, now=NOW):
        result = importer.import_rows(self.conn, rows, now, self.platforms)
        self.assertEqual(result["chyby"], [])

    def test_explicit_corrections_change_scoring_inputs_and_are_audited(self):
        original = self.row()
        self.add([original])
        corrected = dict(original, creator="Opravený autor", sponsored="yes", verified="no",
                         published_at=db.utc(NOW - timedelta(days=4)), market_confidence=0)
        self.add([corrected])
        post = self.conn.execute("SELECT * FROM posts").fetchone()
        self.assertEqual(post["creator_key"], "opravený autor")
        self.assertEqual((post["sponsored_status"], post["verified"]), ("yes", 0))
        self.assertEqual(post["published_at"], corrected["published_at"])
        self.assertEqual(self.conn.execute("SELECT market_confidence FROM post_markets").fetchone()[0], 0)
        audit = self.conn.execute("SELECT * FROM post_corrections").fetchall()
        self.assertEqual(len(audit), 1)
        self.assertEqual(json.loads(audit[0]["before_json"])["sponsored_status"], "no")
        self.assertEqual(json.loads(audit[0]["after_json"])["sponsored_status"], "yes")
        self.add([corrected])
        self.assertEqual(self.conn.execute("SELECT COUNT(*) FROM post_corrections").fetchone()[0], 1)

    def test_blank_reimport_does_not_erase_known_metadata_or_metrics(self):
        original = self.row(views="20", likes="5", title="Původní text")
        self.add([original])
        self.add([dict(original, published_at="", sponsored="", verified="", market_confidence="",
                       views="", likes="0", title="")])
        post = self.conn.execute("SELECT * FROM posts").fetchone()
        self.assertEqual((post["published_at"], post["sponsored_status"], post["verified"], post["title"]),
                         (original["published_at"], "no", 1, "Původní text"))
        snap = self.conn.execute("SELECT * FROM snapshots").fetchone()
        self.assertEqual((snap["views"], snap["likes"]), (20, 0))

    def test_extra_view_observation_does_not_change_publication_momentum(self):
        rows = [self.row(i) for i in range(3)]
        self.add(rows)
        first = scoring.compute(self.conn, "CZ", 7, NOW, self.cfg)[0]
        self.add([dict(r, observed_at=db.utc(NOW)) for r in rows])
        second = scoring.compute(self.conn, "CZ", 7, NOW, self.cfg)[0]
        self.assertIsNone(first["view_velocity"])
        self.assertEqual(second["view_velocity"], 0)
        self.assertEqual(first["components"]["momentum"], second["components"]["momentum"])
        self.assertEqual(first["emergence"], second["emergence"])

    def test_view_and_post_rates_are_not_ranked_as_the_same_unit(self):
        rows = [self.row(i, trend="Snímky", views="100") for i in range(3)]
        rows += [self.row(i + 3, trend="Bez snímků", views="100") for i in range(3)]
        self.add(rows)
        self.add([dict(r, observed_at=db.utc(NOW), views="1000000") for r in rows[:3]])
        result = scoring.compute(self.conn, "CZ", 7, NOW, self.cfg)
        self.assertEqual(result[0]["components"]["momentum"], result[1]["components"]["momentum"])

    def test_report_coverage_sources_and_watchlist_exclude_future_records(self):
        self.add([self.row()])
        later = NOW + timedelta(days=3)
        self.add([self.row(1, observed_at=db.utc(later))], now=later)
        importer.import_watchlist(self.conn, [{"creator": "Budoucí", "market": "CZ", "platform": "TikTok"}], later, self.platforms)
        self.assertEqual(report.coverage(self.conn, "CZ", NOW)["posts"], 1)
        manual = next(s for s in report.source_health(self.conn, NOW) if s["id"] == "manual")
        self.assertEqual(manual["lastOk"], db.utc(NOW))
        self.assertEqual(manual["records"]["CZ"], 1)
        self.assertEqual(report.watchlist(self.conn, "CZ", NOW, self.cfg), [])

    def test_future_observation_does_not_refresh_historical_confidence(self):
        old = NOW - timedelta(days=20)
        rows = [self.row(i, observed_at=db.utc(old), published_at=db.utc(old)) for i in range(3)]
        self.add(rows, now=old)
        before = scoring.compute(self.conn, "CZ", 30, NOW, self.cfg)[0]["confidence_parts"]["cerstvost"]
        future = NOW + timedelta(days=3)
        self.add([dict(r, observed_at=db.utc(future)) for r in rows], now=future)
        after = scoring.compute(self.conn, "CZ", 30, NOW, self.cfg)[0]["confidence_parts"]["cerstvost"]
        self.assertEqual(before, after)


if __name__ == "__main__":
    unittest.main()
