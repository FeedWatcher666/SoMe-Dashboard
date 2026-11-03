#!/usr/bin/env python3
"""Veřejná čísla instagramových účtů (konkurence i vlastních) přes Instagram Business Discovery.

Funguje jen pro firemní a tvůrčí účty. Potřebuje vlastní profesionální instagramový účet propojený
s facebookovou stránkou a jeho ID (IG_USER_ID); přes něj se ostatní účty dohledávají podle jména.

Použití:
  export META_ACCESS_TOKEN=...  IG_USER_ID=...
  python3 ig_discovery.py
  python3 ig_discovery.py --selftest

Výstup:
  output/instagram.json        # řádky ve tvaru datové sady konkurence v dashboardu + příspěvky za 30 dní (aspoň 10)
  output/instagram.status.json # stav běhu: ok / partial / error, chyby a které řádky jsou staré
  snapshots/ig-YYYY-MM-DD.json # počty sledujících, z nich se počítá růst za 30 dní

Příspěvky se stránkují, dokud nepokryjí 30denní okno (nejvýš MAX_PAGES stránek po 50); když strop
nestačí, řádek má "complete": false. Účet, který se nestáhne, si ponechá poslední dobrý řádek
s původním "fetchedAt" a "stale": true. Růst za 30 dní jen ze snímku starého 30 ± 3 dny, jinak N/A.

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
GROWTH_TOLERANCE_DAYS = 3
MAX_PAGES = 5
MEDIA_FIELDS = "id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink"


def media_type(m):
    """Na typy médií dashboardu: photo, carousel, reel."""
    if m.get("media_product_type") == "REELS" or m.get("media_type") == "VIDEO":
        return "reel"
    if m.get("media_type") == "CAROUSEL_ALBUM":
        return "carousel"
    return "photo"


def _ts(m):
    return datetime.fromisoformat(m["timestamp"].replace("Z", "+00:00").replace("+0000", "+00:00"))


def discover(ig_user_id, username, token, limit=50, since=None, min_media=10, max_pages=MAX_PAGES, get=meta_api.get):
    """Účet a jeho příspěvky od nejnovějšího, stránkovaně (kurzor `after`), dokud nepokryjí okno od `since`.

    Vrací (účet, příspěvky, complete); complete = False, když strop stránek nestačil.
    """
    media, after, bd = [], None, None
    for _ in range(max_pages):
        page = f".after({after})" if after else ""
        fields = f"business_discovery.username({username}){{username,name,followers_count,media_count,media{page}.limit({limit}){{{MEDIA_FIELDS}}}}}"
        res = get(ig_user_id, {"fields": fields}, token)["business_discovery"]
        bd = bd or res
        block = res.get("media", {})
        data = block.get("data", [])
        media += data
        after = block.get("paging", {}).get("cursors", {}).get("after") if block.get("paging", {}).get("next") else None
        covered = since is None or (data and _ts(data[-1]) < since)
        if not after or (covered and len(media) >= min_media):
            return bd, media, True
    return bd, media, not after


def metrics(followers, media, now):
    since = now - timedelta(days=WINDOW_DAYS)
    window = [m for m in media if _ts(m) >= since]
    rated = [m for m in (window or media[:10]) if m.get("like_count") is not None]
    er = median([(m["like_count"] + m.get("comments_count", 0)) / followers for m in rated]) if rated and followers else None
    by_type = {}
    for m in window:
        by_type[media_type(m)] = by_type.get(media_type(m), 0) + 1
    return {"postsWeek": round(len(window) / WINDOW_DAYS * 7, 2), "erFollowers": round(er, 4) if er is not None else None, "posts30": len(window), "byType30": by_type}


def growth_info(username, followers, now, snapdir):
    """Růst za 30 dní proti snímku starému 30 ± GROWTH_TOLERANCE_DAYS dní (nejbližšímu 30 dnům).

    Vrací {"growth30", "growth30Baseline", "growth30Days"}; bez vhodného snímku jsou všechny None.
    """
    none = {"growth30": None, "growth30Baseline": None, "growth30Days": None}
    if followers is None or not os.path.isdir(snapdir):
        return none
    cands = []
    for name in os.listdir(snapdir):
        if not (name.startswith("ig-") and name.endswith(".json")):
            continue
        try:
            d = datetime.strptime(name[3:13], "%Y-%m-%d").date()
        except ValueError:
            continue
        days = (now.date() - d).days
        if abs(days - WINDOW_DAYS) <= GROWTH_TOLERANCE_DAYS:
            cands.append((abs(days - WINDOW_DAYS), -days, name, d, days))
    for _, _, name, d, days in sorted(cands):
        try:
            with open(os.path.join(snapdir, name), encoding="utf-8") as f:
                then = json.load(f).get(username)
        except (OSError, ValueError):
            continue
        if isinstance(then, (int, float)) and then > 0:
            return {"growth30": round(followers / then - 1, 4), "growth30Baseline": d.isoformat(), "growth30Days": days}
    return none


def growth(username, followers, now, snapdir):
    return growth_info(username, followers, now, snapdir)["growth30"]


def run(config, ig_user_id, token, now, snapdir, fetch=None):
    """fetch(ig_user_id, username, token, since) vrací (účet, příspěvky, complete); výchozí je discover."""
    fetch = fetch or (lambda uid, u, t, since: discover(uid, u, t, since=since))
    since = now - timedelta(days=WINDOW_DAYS)
    rows, snapshot, errors = [], {}, []
    for c in config["instagram"]:
        try:
            bd, media, complete = fetch(ig_user_id, c["username"].lstrip("@"), token, since)
            followers = bd.get("followers_count")
            rows.append({
                "brand": c["brand"], "own": bool(c.get("own")), "platform": "Instagram",
                "followers": followers, **growth_info(bd["username"], followers, now, snapdir),
                **metrics(followers, media, now), "complete": complete,
                "username": bd["username"], "fetchedAt": now.isoformat(timespec="seconds"),
                "media": [{**{k: m.get(k) for k in ("id", "timestamp", "like_count", "comments_count", "permalink")}, "mediaType": media_type(m), "caption": (m.get("caption") or "")[:300]} for m in media],
            })
            if followers is not None:
                snapshot[bd["username"]] = followers
        except (RuntimeError, KeyError, TypeError, ValueError) as e:
            errors.append(f"{c['brand']}: {e}")
    return rows, snapshot, errors


def save(rows, snapshot, errors, now, outdir, snapdir):
    """Zapíše výstup, stav a denní snímek tak, aby neúspěšný běh nepřepsal poslední dobrá data."""
    os.makedirs(outdir, exist_ok=True)
    os.makedirs(snapdir, exist_ok=True)
    def read(p, empty):
        if not os.path.exists(p):
            return empty
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    out = os.path.join(outdir, "instagram.json")
    try:
        previous = read(out, [])
    except ValueError:
        previous = []
    failed = {e.split(":", 1)[0] for e in errors}
    have = {r["brand"] for r in rows}
    rows = rows + [{**p, "stale": True} for p in previous if p.get("brand") in failed and p.get("brand") not in have]
    fresh = [r for r in rows if not r.get("stale")]
    status = {"status": "ok" if not errors and all(r.get("complete", True) for r in fresh) else "partial" if fresh else "error",
              "at": now.isoformat(timespec="seconds"), "fresh": len(fresh), "stale": [r["brand"] for r in rows if r.get("stale")],
              "incomplete": [r["brand"] for r in fresh if r.get("complete") is False], "errors": errors}
    if fresh:
        meta_api.write_json_atomic(out, rows, ensure_ascii=False, indent=2)
    if snapshot:  # do dnešního snímku jen úspěšně stažené účty
        path = os.path.join(snapdir, f"ig-{now.date().isoformat()}.json")
        try:
            day = read(path, {})
        except ValueError:
            day = {}
        meta_api.write_json_atomic(path, {**day, **snapshot}, indent=2)
    meta_api.write_json_atomic(os.path.join(outdir, "instagram.status.json"), status, ensure_ascii=False, indent=2)
    return rows, status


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
        fake = lambda uid, u, t, s: ({"username": "radio_test", "followers_count": 1000}, media, True)
        rows, shot, errs = run({"instagram": [{"brand": "Test", "username": "@radio_test"}]}, "17841", "t", now, snap, fake)
        assert not errs and shot == {"radio_test": 1000} and rows[0]["growth30"] == 0.25, (errs, rows)
        assert rows[0]["growth30Baseline"] == "2026-10-01" and rows[0]["growth30Days"] == 33, rows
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
    todo = [c["brand"] for c in config["instagram"] if meta_api.is_placeholder(c.get("username"))]
    if todo:
        sys.exit("V config.json ještě chybí instagramové účty: " + ", ".join(todo))
    now = datetime.now(timezone.utc)
    snapdir = os.path.join(HERE, "snapshots")
    rows, snapshot, errors = run(config, ig_user_id, token, now, snapdir)
    rows, status = save(rows, snapshot, errors, now, os.path.join(HERE, "output"), snapdir)
    for r in rows:
        er = f"{r['erFollowers'] * 100:.1f} %" if r["erFollowers"] is not None else "–"
        flag = " STARÉ z " + r["fetchedAt"][:10] if r.get("stale") else " NEÚPLNÉ" if r.get("complete") is False else ""
        fol = r["followers"] if r["followers"] is not None else "–"
        print(f"{r['brand']:<24} {fol:>10} sledujících  {r['posts30']:>3} příspěvků/30 dní  interakce/sledující {er}{flag}")
    for e in errors:
        print("CHYBA", e, file=sys.stderr)
    if status["fresh"]:
        print(f"\nStav {status['status']}: uloženo {len(rows)} účtů do output/instagram.json")
    else:
        print("\nNic se nestáhlo, output/instagram.json zůstal beze změny (stav error).", file=sys.stderr)
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
