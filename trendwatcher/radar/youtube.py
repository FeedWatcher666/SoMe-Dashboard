"""YouTube jen pro objevování. Pravidla API (III.E.4 a III.E.2) neumožňují z veřejných dat počítat odvozené metriky
ani je slučovat, proto se tyto příspěvky nikdy nedostanou do skóre a po retentionDays se mažou."""
import importlib.util
import os
from datetime import timedelta

from . import db
from .importer import canon_url, upsert_post


def _yt():
    path = os.path.join(db.ROOT, "youtube-napojeni", "youtube_fetch.py")
    spec = importlib.util.spec_from_file_location("youtube_fetch", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def prune(conn, now, days):
    """Smaže data YouTube neobnovená déle než `days` dní. Vrací počet smazaných příspěvků."""
    limit = db.utc(now - timedelta(days=days))
    cur = conn.execute("""DELETE FROM posts WHERE source_id='youtube' AND id NOT IN
                          (SELECT post_id FROM post_markets WHERE last_observed_at >= ?)""", (limit,))
    return cur.rowcount


def collect(conn, market, countries, key, now, retention, get=None, limit=25):
    """Stáhne žebříček mostPopular po zemích. Chyba země znamená degradovaný běh, ne nula videí."""
    get = get or _yt().get
    total = 0
    for country in countries:
        try:
            res = get("videos", {"part": "snippet,statistics", "chart": "mostPopular", "regionCode": country, "maxResults": limit}, key)
        except RuntimeError as e:
            with conn:
                conn.execute("INSERT INTO source_runs (source_id, market, country, started_at, finished_at, status, note) VALUES ('youtube',?,?,?,?,'error',?)",
                             (market, country, db.utc(now), db.utc(now), str(e)[:200]))
            continue
        with conn:
            for it in res.get("items", []):
                sn, st = it.get("snippet", {}), it.get("statistics", {})
                url = f"https://www.youtube.com/watch?v={it['id']}"
                if conn.execute("SELECT 1 FROM posts WHERE canonical_url=? AND scoring_allowed=1", (canon_url(url),)).fetchone():
                    continue  # ručně vedený příspěvek nesmí dostat čísla z API
                # Shorts z žebříčku nepoznáme, content_format zůstává unknown
                upsert_post(conn, {"url": url, "platform": "YouTube", "creator": sn.get("channelTitle") or it["id"],
                                   "market": market, "country": country, "market_confidence": "0.5", "published_at": sn.get("publishedAt"),
                                   "title": (sn.get("title") or "")[:200], "views": st.get("viewCount"), "likes": st.get("likeCount"),
                                   "comments": st.get("commentCount"), "observed_at": db.utc(now)}, "youtube", False, now)
                total += 1
            conn.execute("INSERT INTO source_runs (source_id, market, country, started_at, finished_at, status, records) VALUES ('youtube',?,?,?,?,'ok',?)",
                         (market, country, db.utc(now), db.utc(now), len(res.get("items", []))))
    with conn:
        prune(conn, now, retention)
    return total
