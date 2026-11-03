#!/usr/bin/env python3
"""Aktivní reklamy konkurence z Meta Ad Library (Facebook, Instagram, Messenger, Audience Network).

Ad Library API vrací reklamy doručené v EU (podle DSA) i politické reklamy. Potřebuje token
účtu s ověřenou identitou (facebook.com/ID) a aplikaci s přístupem k Ad Library API.

Použití:
  export META_ACCESS_TOKEN=...
  python3 ad_library.py
  python3 ad_library.py --selftest

Výstup:
  output/ads.json   # reklamy po značkách + souhrn (počet aktivních, od kdy běží, platformy, varianty textu)
"""
import json
import os
import sys
import urllib.parse
from datetime import datetime, timezone

import meta_api

HERE = os.path.dirname(os.path.abspath(__file__))
FIELDS = ",".join([
    "id", "page_id", "page_name", "ad_creation_time", "ad_delivery_start_time", "ad_delivery_stop_time",
    "ad_creative_bodies", "ad_creative_link_titles", "ad_creative_link_descriptions", "ad_creative_link_captions",
    "ad_snapshot_url", "publisher_platforms", "languages", "eu_total_reach",
])


def fetch_ads(token, country, page_id=None, terms=None, max_ads=300, get=meta_api.get, get_url=meta_api.get_url):
    params = {"ad_reached_countries": json.dumps([country]), "ad_active_status": "ACTIVE", "ad_type": "ALL", "fields": FIELDS, "limit": 100}
    if page_id:
        params["search_page_ids"] = json.dumps([int(page_id)])
    elif terms:
        params["search_terms"] = terms
    else:
        raise RuntimeError("chybí pageId i searchTerms")
    res, ads = get("ads_archive", params, token), []
    while True:
        ads += res.get("data", [])
        nxt = res.get("paging", {}).get("next")
        if not nxt or len(ads) >= max_ads:
            return ads[:max_ads]
        res = get_url(nxt)


def summarize(ads, today):
    starts = sorted(a["ad_delivery_start_time"][:10] for a in ads if a.get("ad_delivery_start_time"))
    bodies = {b.strip() for a in ads for b in (a.get("ad_creative_bodies") or []) if b and b.strip()}
    plats = {}
    for a in ads:
        for p in a.get("publisher_platforms") or []:
            plats[p] = plats.get(p, 0) + 1
    days = lambda d: (today - datetime.fromisoformat(d).date()).days
    return {
        "activeAds": len(ads),
        "oldestStart": starts[0] if starts else None,
        "longestRunningDays": days(starts[0]) if starts else None,
        "newLast7Days": sum(1 for s in starts if days(s) <= 7),
        "textVariants": len(bodies),
        "platforms": plats,
        "euReach": sum(a["eu_total_reach"] for a in ads if isinstance(a.get("eu_total_reach"), (int, float))) or None,
    }


def run(config, token, today, fetch=fetch_ads):
    out, errors = [], []
    for c in config["ads"]:
        try:
            ads = fetch(token, config.get("country", "CZ"), c.get("pageId"), c.get("searchTerms"))
            out.append({"brand": c["brand"], "own": bool(c.get("own")), "summary": summarize(ads, today), "ads": [
                {k: a.get(k) for k in ("id", "page_name", "ad_delivery_start_time", "ad_creative_bodies", "ad_creative_link_titles", "ad_creative_link_captions", "publisher_platforms", "languages", "ad_snapshot_url", "eu_total_reach")} for a in ads]})
        except RuntimeError as e:
            errors.append(f"{c['brand']}: {e}")
    return out, errors


def selftest():
    today = datetime(2026, 11, 3).date()
    page1 = {"data": [
        {"id": "1", "ad_delivery_start_time": "2026-09-01", "ad_creative_bodies": ["Soutěž o lístky!"], "publisher_platforms": ["facebook", "instagram"], "eu_total_reach": 12000},
        {"id": "2", "ad_delivery_start_time": "2026-10-30", "ad_creative_bodies": ["Soutěž o lístky! "], "publisher_platforms": ["instagram"]},
    ], "paging": {"next": "https://graph.facebook.com/next"}}
    page2 = {"data": [{"id": "3", "ad_delivery_start_time": "2026-11-01", "ad_creative_bodies": ["Nový ranní pořad"], "publisher_platforms": ["facebook"], "eu_total_reach": 3000}]}
    seen = {}
    def fake_get(path, params, token):
        seen.update(params)
        return page1
    ads = fetch_ads("t", "CZ", page_id="123", get=fake_get, get_url=lambda u: page2)
    assert [a["id"] for a in ads] == ["1", "2", "3"], ads
    assert seen["search_page_ids"] == "[123]" and seen["ad_reached_countries"] == '["CZ"]' and seen["ad_active_status"] == "ACTIVE"
    s = summarize(ads, today)
    assert s == {"activeAds": 3, "oldestStart": "2026-09-01", "longestRunningDays": 63, "newLast7Days": 2, "textVariants": 2,
                 "platforms": {"facebook": 2, "instagram": 2}, "euReach": 15000}, s
    out, errs = run({"ads": [{"brand": "X", "searchTerms": None}]}, "t", today, fetch=lambda *a: fetch_ads(*a, get=fake_get))
    assert errs and "chybí pageId" in errs[0], errs
    print("Selftest OK")


def main():
    if "--selftest" in sys.argv:
        selftest()
        return
    token = meta_api.token_or_exit()
    with open(os.path.join(HERE, "config.json"), encoding="utf-8") as f:
        config = json.load(f)
    todo = [c["brand"] for c in config["ads"] if "DOPLNIT" in str(c.get("pageId")) and not c.get("searchTerms")]
    if todo:
        sys.exit("V config.json ještě chybí stránky pro reklamy: " + ", ".join(todo))
    out, errors = run(config, token, datetime.now(timezone.utc).date())
    os.makedirs(os.path.join(HERE, "output"), exist_ok=True)
    with open(os.path.join(HERE, "output", "ads.json"), "w", encoding="utf-8") as f:
        json.dump({"fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "brands": out}, f, ensure_ascii=False, indent=2)
    for b in out:
        s = b["summary"]
        print(f"{b['brand']:<24} aktivních reklam {s['activeAds']:>4}  nových za 7 dní {s['newLast7Days']:>3}  variant textu {s['textVariants']:>3}")
    for e in errors:
        print("CHYBA", e, file=sys.stderr)
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
