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

    def add(trend, kind, market, country, authors, days, base, conf="0.9", platform="TikTok", second="Instagram", sponsored=None, spike=None):
        slug = importer.slug(trend).replace(" ", "-")
        for i, d in enumerate(days):
            for back in (2, 1):
                seen = now - timedelta(days=max(0, d - 1), hours=back * 3)
                out.append({"trend": trend, "trend_kind": kind, "url": f"https://example.com/demo/{slug}/{market}/{i}", "platform": platform if i % 3 else second,
                            "market": market, "country": country, "market_confidence": conf, "creator": f"DEMO autor {market} {i % authors}", "published_at": db.utc(now - timedelta(days=d)),
                            "observed_at": db.utc(seen), "views": str(base * (40 if i == spike else i + 2) * (3 - back)), "likes": str(base // 10), "comments": str(base // 50),
                            "title": f"DEMO: {trend} {i + 1}", "verified": "yes" if i % 2 else "no", "sponsored": "yes" if sponsored else "",
                            "origin_type": "unknown" if market == "WORLD" else ("adaptation", "original", "copy")[i % 3]})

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
    add("DEMO Zákulisí bez střihu", "video_format", "CZ", "CZ", 1, [3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.4], 400, spike=4)
    add("DEMO Písnička podle počasí", "meme", "CZ", "CZ", 3, _days(4), 500)
    # Slovensko: oddělené od Česka, zpoždění a vlastní trend
    add("DEMO Falešný konec videa", "narrative_mechanic", "SK", "SK", 2, [1, 3], 500)
    add("DEMO Tichý první záběr", "hook_type", "SK", "SK", 3, [1, 2, 3, 4], 400)
    add("DEMO Ranní otázka bez střihu", "video_format", "SK", "SK", 1, [3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.4], 300, spike=3)
    add("DEMO Soused hodnotí playlist", "meme", "SK", "SK", 4, [1, 2, 3, 4, 5], 700)
    add("DEMO Otázka z vrátnice", "interaction_mechanic", "SK", "SK", 3, _days(3), 350)
    return out


def extras(conn, now, platforms):
    """Watchlisty, kreativní rozbor a nápady pro rádia. Všechno vymyšlené, jen aby bylo vidět, jak to vypadá."""
    people = [("WORLD", 3, "en", "komedie", 2400000), ("CZ", 6, "cs", "skeče", 86000), ("SK", 5, "sk", "hudba", 41000)]
    rows = [{"creator": f"DEMO autor {m} {i}", "market": m, "platform": ("TikTok", "Instagram", "YouTube")[i % 3], "profile_url": f"https://example.com/demo/profil/{m}/{i}", "language": lang,
             "topic": topic, "followers": str(size // (i + 1)), "market_confidence": "0.9"} for m, n, lang, topic, size in people for i in range(n)]
    rows.append({"creator": "DEMO nový autor bez příspěvků", "market": "SK", "platform": "TikTok", "language": "sk", "topic": "gaming", "note": "Zařazen nedávno, zatím bez dat."})
    importer.import_watchlist(conn, rows, now - timedelta(days=21), platforms)
    importer.import_cards(conn, [
        {"trend": "DEMO Falešný konec videa", "hook": "Video se v první třetině tváří, že končí.", "structure": "Falešné titulky, pauza, pokračování s pointou.", "visual_pattern": "Závěrečná obrazovka přes záběr.",
         "audio_pattern": "Ztišení a návrat hudby.", "interaction_mechanic": "Diváci v komentářích přiznávají, že odešli.", "origin_market": "WORLD", "last_verified_at": db.utc(now - timedelta(days=1)),
         "coverage_notes": "Vzorek je ruční a nezahrnuje Facebook.", "radio_concept": "Moderátor rozloučí pořad a po pauze se vrátí s nečekanou zprávou od posluchače.",
         "radio_why": "Jde natočit ve studiu a stojí na osobnosti moderátora.", "radio_complexity": "low"},
        {"trend": "DEMO Tichý první záběr", "hook": "Tři vteřiny bez zvuku, jen text.", "structure": "Ticho, otázka, odpověď.", "audio_pattern": "Bez hudby na začátku.", "origin_market": "WORLD",
         "last_verified_at": db.utc(now - timedelta(days=2)), "radio_concept": "Otázka dne ve studiu: text v obraze, odpověď hosta až po pauze.", "radio_why": "Využívá kontrast s běžně hlasitým obsahem rádia.", "radio_complexity": "medium"},
        {"trend": "DEMO Moderátor v tramvaji", "hook": "Moderátor oslovuje cestující.", "structure": "Stejná otázka pěti lidem, střih na pointu.", "origin_market": "CZ", "last_verified_at": db.utc(now - timedelta(days=3)),
         "radio_concept": "Ranní show vyjede s jednou otázkou do města.", "radio_why": "Vázané na konkrétní město.", "radio_complexity": "high"},
    ])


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
