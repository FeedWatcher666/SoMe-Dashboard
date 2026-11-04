"""SYNTHETIC DEMO: vymyšlené příklady na adresách example.com. Patří jen do data/trendwatcher/demo.sqlite.
Sada ukazuje všechny fáze trendu, stavy přenosu a varování, ať je vidět, jak data vypadají v reportu a dashboardu."""
from datetime import timedelta

from . import db, importer

D1 = [1, 2, 2, 3, 3, 4, 5, 6, 8, 12]


def _days(current, previous=0):
    """Rovnoměrně rozložené dny: `current` příspěvků v posledním týdnu, `previous` v týdnu předtím."""
    return [1 + i * 6 / max(1, current) for i in range(current)] + [8 + i * 6 / max(1, previous) for i in range(previous)]


def rows(now):
    out = []

    def add(trend, kind, market, country, authors, days, base, conf="0.9", platform="TikTok", second="Instagram", sponsored=None):
        slug = importer.slug(trend).replace(" ", "-")
        for i, d in enumerate(days):
            for back in (2, 1):
                seen = now - timedelta(days=max(0, d - 1), hours=back * 3)
                out.append({"trend": trend, "trend_kind": kind, "url": f"https://example.com/demo/{slug}/{market}/{i}", "platform": platform if i % 3 else second,
                            "market": market, "country": country, "market_confidence": conf, "creator": f"DEMO autor {market} {i % authors}", "published_at": db.utc(now - timedelta(days=d)),
                            "observed_at": db.utc(seen), "views": str(base * (i + 2) * (3 - back)), "likes": str(base // 10), "comments": str(base // 50),
                            "title": f"DEMO: {trend} {i + 1}", "verified": "yes" if i % 2 else "no", "sponsored": "yes" if sponsored else ""})

    # WORLD: všechny fáze
    add("DEMO Falešný konec videa", "narrative_mechanic", "WORLD", "US", 7, D1, 9000)
    add("DEMO Rozhovor v jedné větě", "video_format", "WORLD", "GB", 5, [1, 2, 3, 4, 6, 9], 4000)
    add("DEMO Otočený titulek", "editing_pattern", "WORLD", "DE", 14, _days(16, 4), 6000)
    add("DEMO Tichý první záběr", "hook_type", "WORLD", "BR", 34, _days(36, 12), 3000, second="YouTube")
    add("DEMO Hodnocení od babičky", "meme", "WORLD", "PL", 12, _days(12, 30), 2500)
    add("DEMO Tanec na zastávce", "audio_pattern", "WORLD", "KR", 4, _days(3, 9), 1800)
    add("DEMO Dva hlasy v jednom záběru", "visual_template", "WORLD", "FR", 2, _days(4), 2200)
    add("DEMO Hádej, co hraje", "interaction_mechanic", "WORLD", "ES", 1, _days(5), 50000)
    add("DEMO Reklamní výzva", "creator_behavior", "WORLD", "CA", 6, _days(6, 3), 3500, sponsored=True)
    add("DEMO Nový rámeček", "platform_feature", "WORLD", "JP", 2, _days(2), 1500)
    add("DEMO Jediný obří autor", "video_format", "WORLD", "AU", 1, [1, 2, 3, 4], 50000)
    # Česko: doložené šíření, první příklady a místní vznik
    add("DEMO Falešný konec videa", "narrative_mechanic", "CZ", "CZ", 3, [1, 2, 3, 5], 900)
    add("DEMO Otočený titulek", "editing_pattern", "CZ", "CZ", 2, [2, 4, 5], 600)
    add("DEMO Tichý první záběr", "hook_type", "CZ", "CZ", 6, _days(7, 2), 800)
    add("DEMO Moderátor v tramvaji", "video_format", "CZ", "CZ", 4, _days(5, 1), 700)
    add("DEMO Písnička podle počasí", "meme", "CZ", "CZ", 3, _days(4), 500)
    # Slovensko: oddělené od Česka, zpoždění a vlastní trend
    add("DEMO Falešný konec videa", "narrative_mechanic", "SK", "SK", 2, [1, 3], 500)
    add("DEMO Tichý první záběr", "hook_type", "SK", "SK", 3, [1, 2, 3, 4], 400)
    add("DEMO Soused hodnotí playlist", "meme", "SK", "SK", 4, [1, 2, 3, 4, 5], 700)
    add("DEMO Otázka z vrátnice", "interaction_mechanic", "SK", "SK", 3, _days(3), 350)
    return out


def discovery(conn, now):
    """Objevovací záznamy se stejnými pravidly jako ostré YouTube: mimo skóre, jen jednotlivá videa."""
    rows_ = (("WORLD", "US", 4, 2400000), ("WORLD", "JP", 3, 1100000), ("CZ", "CZ", 4, 180000), ("SK", "SK", 3, 64000))
    with conn:
        for market, country, n, base in rows_:
            for i in range(n):
                importer.upsert_post(conn, {"url": f"https://example.com/demo/youtube/{country}/{i}", "platform": "YouTube", "creator": f"DEMO kanál {country} {i}", "market": market,
                                            "country": country, "market_confidence": "0.5", "published_at": db.utc(now - timedelta(days=i + 1)), "title": f"DEMO: video {i + 1} z žebříčku {country}",
                                            "views": str(base // (i + 1)), "observed_at": db.utc(now)}, "youtube", False, now)
            conn.execute("INSERT INTO source_runs (source_id, market, country, started_at, finished_at, status, records) VALUES ('youtube',?,?,?,?,'ok',?)",
                         (market, country, db.utc(now), db.utc(now), n))
        conn.execute("INSERT INTO source_runs (source_id, market, country, started_at, finished_at, status, note) VALUES ('youtube','WORLD','KR',?,?,'error','DEMO: HTTP 429 quotaExceeded')",
                     (db.utc(now), db.utc(now)))
