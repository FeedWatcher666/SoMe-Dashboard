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

Hledá se podle pageId (číslo stránky), jinak podle searchTerms. Zástupné hodnoty („DOPLNIT“) se berou
jako nevyplněné a obě varianty se ověří před voláním API. Stránkuje se do MAX_ADS reklam; když jich je víc,
značka má "complete": false a počty v souhrnu jsou dolní mez. Neúspěšná značka si ponechá poslední dobrý
záznam se "stale": true; při úplném selhání se výstup nepřepíše.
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
MAX_ADS = 1000


def target(c):
    """Jak hledat reklamy značky: ("page", id) nebo ("terms", text). Neplatná konfigurace → RuntimeError."""
    page_id, terms = c.get("pageId"), c.get("searchTerms")
    if not meta_api.is_placeholder(page_id):
        if not str(page_id).strip().isdigit():
            raise RuntimeError(f"pageId „{page_id}“ není číselné ID stránky")
        return "page", str(page_id).strip()
    if not meta_api.is_placeholder(terms):
        return "terms", str(terms).strip()
    raise RuntimeError("chybí pageId i searchTerms")


def fetch_ads(token, country, page_id=None, terms=None, max_ads=MAX_ADS, get=meta_api.get, get_url=meta_api.get_url):
    """Vrací (reklamy, complete); complete = False, když se narazilo na strop max_ads a další stránka existuje."""
    kind, value = target({"pageId": page_id, "searchTerms": terms})
    params = {"ad_reached_countries": json.dumps([country]), "ad_active_status": "ACTIVE", "ad_type": "ALL", "fields": FIELDS, "limit": 100}
    if kind == "page":
        params["search_page_ids"] = json.dumps([int(value)])
    else:
        params["search_terms"] = value
    res, ads = get("ads_archive", params, token), []
    while True:
        ads += res.get("data", [])
        nxt = res.get("paging", {}).get("next")
        if not nxt:
            return ads[:max_ads], len(ads) <= max_ads
        if len(ads) >= max_ads:
            return ads[:max_ads], False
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
            target(c)  # neplatná konfigurace skončí tady, bez volání API
            ads, complete = fetch(token, config.get("country", "CZ"), c.get("pageId"), c.get("searchTerms"))
            out.append({"brand": c["brand"], "own": bool(c.get("own")), "complete": complete, "summary": summarize(ads, today), "ads": [
                {k: a.get(k) for k in ("id", "page_name", "ad_delivery_start_time", "ad_creative_bodies", "ad_creative_link_titles", "ad_creative_link_captions", "publisher_platforms", "languages", "ad_snapshot_url", "eu_total_reach")} for a in ads]})
        except (RuntimeError, KeyError, TypeError, ValueError) as e:
            errors.append(f"{c['brand']}: {e}")
    return out, errors


def save(out, errors, now, outdir):
    """Neúspěšné značky převezmou poslední dobrý záznam se stale = True; bez jediné čerstvé značky se nic nepřepíše."""
    os.makedirs(outdir, exist_ok=True)
    path = os.path.join(outdir, "ads.json")
    previous = []
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as f:
                prev = json.load(f)
            previous = [{**b, "fetchedAt": b.get("fetchedAt") or prev.get("fetchedAt")} for b in prev.get("brands", [])]
        except (OSError, ValueError, AttributeError):
            previous = []
    stamp = now.isoformat(timespec="seconds")
    failed, have = {e.split(":", 1)[0] for e in errors}, {b["brand"] for b in out}
    brands = [{**b, "fetchedAt": stamp} for b in out] + [{**p, "stale": True} for p in previous if p.get("brand") in failed and p.get("brand") not in have]
    status = "ok" if not errors and all(b.get("complete", True) for b in out) else "partial" if out else "error"
    data = {"fetchedAt": stamp, "status": status, "errors": errors, "brands": brands}
    if out:
        meta_api.write_json_atomic(path, data, ensure_ascii=False, indent=2)
    return data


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
    ads, complete = fetch_ads("t", "CZ", page_id="123", get=fake_get, get_url=lambda u: page2)
    assert [a["id"] for a in ads] == ["1", "2", "3"] and complete, ads
    assert fetch_ads("t", "CZ", page_id="123", max_ads=2, get=fake_get, get_url=lambda u: page2)[1] is False  # strop → neúplné
    assert seen["search_page_ids"] == "[123]" and seen["ad_reached_countries"] == '["CZ"]' and seen["ad_active_status"] == "ACTIVE"
    s = summarize(ads, today)
    assert s == {"activeAds": 3, "oldestStart": "2026-09-01", "longestRunningDays": 63, "newLast7Days": 2, "textVariants": 2,
                 "platforms": {"facebook": 2, "instagram": 2}, "euReach": 15000}, s
    out, errs = run({"ads": [{"brand": "X", "searchTerms": None}]}, "t", today, fetch=lambda *a: fetch_ads(*a, get=fake_get))
    assert errs and "chybí pageId" in errs[0], errs
    # zástupné pageId se searchTerms hledá podle textu, nespadne na int("DOPLNIT")
    seen.clear()
    fetch_ads("t", "CZ", page_id="DOPLNIT", terms="Rádio", get=fake_get, get_url=lambda u: page2)
    assert seen["search_terms"] == "Rádio" and "search_page_ids" not in seen, seen
    print("Selftest OK")


def main():
    if "--selftest" in sys.argv:
        selftest()
        return
    token = meta_api.token_or_exit()
    with open(os.path.join(HERE, "config.json"), encoding="utf-8") as f:
        config = json.load(f)
    todo = []
    for c in config["ads"]:
        try:
            target(c)
        except RuntimeError as e:
            todo.append(f"{c['brand']} ({e})")
    if todo:
        sys.exit("V config.json je třeba doplnit stránky pro reklamy: " + ", ".join(todo))
    now = datetime.now(timezone.utc)
    out, errors = run(config, token, now.date())
    data = save(out, errors, now, os.path.join(HERE, "output"))
    for b in data["brands"]:
        s = b["summary"]
        flag = " STARÉ z " + str(b.get("fetchedAt"))[:10] if b.get("stale") else " NEÚPLNÉ (strop)" if b.get("complete") is False else ""
        print(f"{b['brand']:<24} aktivních reklam {s['activeAds']:>4}  nových za 7 dní {s['newLast7Days']:>3}  variant textu {s['textVariants']:>3}{flag}")
    for e in errors:
        print("CHYBA", e, file=sys.stderr)
    if not out:
        print("Nic se nestáhlo, output/ads.json zůstal beze změny.", file=sys.stderr)
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
