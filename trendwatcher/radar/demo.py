"""SYNTHETIC DEMO: vymyšlené příklady na adresách example.com. Patří jen do data/trendwatcher/demo.sqlite."""
from datetime import timedelta

from . import db, importer


def rows(now):
    out = []

    def add(trend, kind, market, country, authors, days, base, conf="0.9", platform="TikTok"):
        for i, d in enumerate(days):
            for back in (2, 1):
                seen = now - timedelta(days=max(0, d - 1), hours=back * 3)
                out.append({"trend": trend, "trend_kind": kind, "url": f"https://example.com/demo/{importer.slug(trend).replace(' ', '-')}/{market}/{i}", "platform": platform if i % 3 else "Instagram",
                            "market": market, "country": country, "market_confidence": conf, "creator": f"DEMO autor {market} {i % authors}", "published_at": db.utc(now - timedelta(days=d)),
                            "observed_at": db.utc(seen), "views": str(base * (i + 2) * (3 - back)), "likes": str(base // 10), "comments": str(base // 50),
                            "title": f"DEMO: {trend} {i + 1}", "verified": "yes" if i % 2 else "no"})

    add("DEMO Falešný konec videa", "narrative_mechanic", "WORLD", "US", 7, [1, 2, 2, 3, 3, 4, 5, 6, 8, 12], 9000)
    add("DEMO Falešný konec videa", "narrative_mechanic", "CZ", "CZ", 3, [1, 2, 3, 5], 900)
    add("DEMO Falešný konec videa", "narrative_mechanic", "SK", "SK", 2, [1, 3], 500)
    add("DEMO Rozhovor v jedné větě", "video_format", "WORLD", "GB", 5, [1, 2, 3, 4, 6, 9], 4000)
    add("DEMO Soused hodnotí playlist", "meme", "SK", "SK", 4, [1, 2, 3, 4, 5], 700)
    add("DEMO Jediný obří autor", "video_format", "WORLD", "DE", 1, [1, 2, 3, 4], 50000)
    return out
