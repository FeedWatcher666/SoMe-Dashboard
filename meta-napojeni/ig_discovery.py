#!/usr/bin/env python3
"""Veřejná čísla instagramových účtů (konkurence i vlastních) přes Instagram Business Discovery.

Funguje jen pro firemní a tvůrčí účty. Potřebuje vlastní profesionální instagramový účet propojený
s facebookovou stránkou a jeho ID (IG_USER_ID); přes něj se ostatní účty dohledávají podle jména.

Použití:
  export META_ACCESS_TOKEN=...  IG_USER_ID=...
  python3 ig_discovery.py
  python3 ig_discovery.py --selftest

Výstup:
  output/instagram.json        # řádky ve tvaru datové sady konkurence v dashboardu + posledních 50 příspěvků
  snapshots/ig-YYYY-MM-DD.json # počty sledujících, z nich se počítá růst za 30 dní

Interakce se tu dělí počtem sledujících, ne dosahem: dosah cizích účtů API nedává.
U účtů se skrytými lajky zůstane míra interakce prázdná.
"""
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from statistics import median

import meta_api

HERE = os.path.dirname(os.path.abspath(__file__))
WINDOW_DAYS = 30
MEDIA_FIELDS = "id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink"


def media_type(m):
    """Na typy médií dashboardu: photo, carousel, reel."""
    if m.get("media_product_type") == "REELS" or m.get("media_type") == "VIDEO":
        return "reel"
    if m.get("media_type") == "CAROUSEL_ALBUM":
        return "carousel"
    return "photo"


def discover(ig_user_id, username, token, limit=50, get=meta_api.get):
    fields = f"business_discovery.username({username}){{username,name,followers_count,media_count,media.limit({limit}){{{MEDIA_FIELDS}}}}}"
    bd = get(ig_user_id, {"fields": fields}, token)["business_discovery"]
    return bd, bd.get("media", {}).get("data", [])


def metrics(followers, media, now):
    since = now - timedelta(days=WINDOW_DAYS)
    ts = lambda m: datetime.fromisoformat(m["timestamp"].replace("Z", "+00:00").replace("+0000", "+00:00"))
    window = [m for m in media if ts(m) >= since]
    rated = [m for m in (window or media[:10]) if m.get("like_count") is not None]
    er = median([(m["like_count"] + m.get("comments_count", 0)) / followers for m in rated]) if rated and followers else None
    by_type = {}
    for m in window:
        by_type[media_type(m)] = by_type.get(media_type(m), 0) + 1
    return {"postsWeek": round(len(window) / WINDOW_DAYS * 7, 2), "erFollowers": round(er, 4) if er is not None else None, "posts30": len(window), "byType30": by_type}


def growth(username, followers, now, snapdir):
    if followers is None or not os.path.isdir(snapdir):
        return None
    target = (now - timedelta(days=WINDOW_DAYS)).date().isoformat()
    for name in sorted((f for f in os.listdir(snapdir) if f.startswith("ig-") and f[3:13] <= target), reverse=True):
        with open(os.path.join(snapdir, name), encoding="utf-8") as f:
            then = json.load(f).get(username)
        if then:
            return round(followers / then - 1, 4)
    return None


def run(config, ig_user_id, token, now, snapdir, fetch=discover):
    rows, snapshot, errors = [], {}, []
    for c in config["instagram"]:
        try:
            bd, media = fetch(ig_user_id, c["username"].lstrip("@"), token)
            followers = bd.get("followers_count")
            rows.append({
                "brand": c["brand"], "own": bool(c.get("own")), "platform": "Instagram",
                "followers": followers, "growth30": growth(bd["username"], followers, now, snapdir),
                **metrics(followers, media, now),
                "username": bd["username"], "fetchedAt": now.isoformat(timespec="seconds"),
                "media": [{**{k: m.get(k) for k in ("id", "timestamp", "like_count", "comments_count", "permalink")}, "mediaType": media_type(m), "caption": (m.get("caption") or "")[:300]} for m in media],
            })
            if followers is not None:
                snapshot[bd["username"]] = followers
        except (RuntimeError, KeyError) as e:
            errors.append(f"{c['brand']}: {e}")
    return rows, snapshot, errors


def selftest():
    now = datetime(2026, 11, 3, tzinfo=timezone.utc)
    day = lambda d: (now - timedelta(days=d)).strftime("%Y-%m-%dT%H:%M:%S+0000")
    media = [
        {"id": "1", "media_type": "VIDEO", "media_product_type": "REELS", "timestamp": day(1), "like_count": 90, "comments_count": 10},
        {"id": "2", "media_type": "CAROUSEL_ALBUM", "media_product_type": "FEED", "timestamp": day(5), "like_count": 40, "comments_count": 0},
        {"id": "3", "media_type": "IMAGE", "media_product_type": "FEED", "timestamp": day(10), "comments_count": 3},  # skryté lajky
        {"id": "4", "media_type": "IMAGE", "media_product_type": "FEED", "timestamp": day(40), "like_count": 999, "comments_count": 0},
    ]
    m = metrics(1000, media, now)
    assert m["posts30"] == 3 and m["byType30"] == {"reel": 1, "carousel": 1, "photo": 1}, m
    assert m["erFollowers"] == 0.07, m  # medián z 0,10 a 0,04; příspěvek se skrytými lajky se nepočítá
    assert metrics(1000, [media[2]], now)["erFollowers"] is None

    import tempfile
    with tempfile.TemporaryDirectory() as snap:
        with open(os.path.join(snap, "ig-2026-10-01.json"), "w") as f:
            json.dump({"radio_test": 800}, f)
        fake = lambda uid, u, t: ({"username": "radio_test", "followers_count": 1000}, media)
        rows, shot, errs = run({"instagram": [{"brand": "Test", "username": "@radio_test"}]}, "17841", "t", now, snap, fake)
        assert not errs and shot == {"radio_test": 1000} and rows[0]["growth30"] == 0.25, (errs, rows)
        assert rows[0]["media"][0]["mediaType"] == "reel"
    print("Selftest OK")


def main():
    if "--selftest" in sys.argv:
        selftest()
        return
    token = meta_api.token_or_exit()
    ig_user_id = os.environ.get("IG_USER_ID") or sys.exit("Chybí IG_USER_ID (ID vašeho profesionálního IG účtu). Postup je v README.md.")
    with open(os.path.join(HERE, "config.json"), encoding="utf-8") as f:
        config = json.load(f)
    todo = [c["brand"] for c in config["instagram"] if "DOPLNIT" in c["username"]]
    if todo:
        sys.exit("V config.json ještě chybí instagramové účty: " + ", ".join(todo))
    now = datetime.now(timezone.utc)
    snapdir = os.path.join(HERE, "snapshots")
    rows, snapshot, errors = run(config, ig_user_id, token, now, snapdir)
    os.makedirs(os.path.join(HERE, "output"), exist_ok=True)
    os.makedirs(snapdir, exist_ok=True)
    with open(os.path.join(HERE, "output", "instagram.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)
    with open(os.path.join(snapdir, f"ig-{now.date().isoformat()}.json"), "w", encoding="utf-8") as f:
        json.dump(snapshot, f, indent=2)
    for r in rows:
        er = f"{r['erFollowers'] * 100:.1f} %" if r["erFollowers"] is not None else "–"
        print(f"{r['brand']:<24} {r['followers'] or 0:>10} sledujících  {r['posts30']:>3} příspěvků/30 dní  interakce/sledující {er}")
    for e in errors:
        print("CHYBA", e, file=sys.stderr)
    print(f"\nUloženo {len(rows)} účtů do output/instagram.json")
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
