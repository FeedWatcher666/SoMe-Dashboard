#!/usr/bin/env python3
"""TrendWatcher. Příkazy:
  doctor                                   stav konfigurace, databáze a zdrojů
  sources                                  stav zdrojů
  sablona SOUBOR.xlsx                      prázdná vyplňovací tabulka pro redaktory
  import SOUBOR                            ruční import CSV, JSON nebo tabulky .xlsx (list Příspěvky)
  watchlist SOUBOR                         autoři sledovaní v trhu, CSV, JSON nebo .xlsx (list Sledovaní autoři)
  cards SOUBOR                             kreativní rozbor a nápady pro rádia, CSV, JSON nebo .xlsx (list Karty trendů)
  collect --market WORLD|CZ|SK             YouTube: jen objevování, potřebuje YOUTUBE_API_KEY
  detect --market WORLD|CZ|SK [--window 7] výpočet trendů trhu
  transfers                                přenos WORLD → CZ a SK
  report [--week 2026-W45]                 týdenní report (výchozí poslední uzavřený týden)
  export                                   data pro dashboard do data/trendwatcher/dashboard/
  demo                                     naplní oddělenou databázi SYNTHETIC DEMO daty
Přepínač --demo u každého příkazu pracuje s demo databází; skutečná data se s ní nikdy nemíchají.
"""
import argparse
import json
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from radar import db, demo, importer, report, sablona, scoring, youtube  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("doctor", "sources", "sablona", "import", "watchlist", "cards", "collect", "detect", "transfers", "report", "export", "demo"))
    ap.add_argument("file", nargs="?")
    ap.add_argument("--market", choices=db.MARKETS)
    ap.add_argument("--window", type=int, default=7)
    ap.add_argument("--week")
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--root", default=db.ROOT)
    a = ap.parse_args(argv)
    if a.cmd == "sablona":
        if not a.file or not a.file.lower().endswith(".xlsx"):
            ap.error("sablona potřebuje cestu k souboru .xlsx")
        print(sablona.write(a.file))
        return 0
    now = datetime.now(timezone.utc)
    is_demo = a.demo or a.cmd == "demo"
    path = db.db_path(a.root, is_demo)
    conn = db.connect(path)
    cfg = db.config("scoring")
    mk = db.config("markets")
    if a.cmd in ("doctor", "sources"):
        if a.cmd == "doctor":
            print(f"Databáze: {path}\nYOUTUBE_API_KEY: {'nastaven' if os.environ.get('YOUTUBE_API_KEY') else 'chybí'}")
        for s in report.source_health(conn, now):
            print(f"  {s['status']:<15} {s['label']}  (poslední běh: {s['lastOk'] or '–'})")
    elif a.cmd in ("import", "watchlist", "cards"):
        if not a.file:
            ap.error(f"{a.cmd} potřebuje soubor")
        data = importer.read_file(a.file, a.cmd)
        res = importer.import_cards(conn, data) if a.cmd == "cards" else (importer.import_rows if a.cmd == "import" else importer.import_watchlist)(conn, data, now, mk["platforms"])
        print(f"Přidáno {res['pridano']}, vadných {len(res['chyby'])}")
        for e in res["chyby"]:
            print(f"  řádek {e['radek']}: {'; '.join(e['chyby'])}")
        return 3 if res["chyby"] else 0
    elif a.cmd == "collect":
        key = os.environ.get("YOUTUBE_API_KEY")
        if not key:
            print("NOT CONFIGURED: chybí YOUTUBE_API_KEY, nic se nestáhlo.")
            return 3
        src = next(s for s in db.config("sources")["sources"] if s["id"] == "youtube")
        for m in [a.market] if a.market else db.MARKETS:
            print(m, youtube.collect(conn, m, mk["markets"][m]["countries"], key, now, src["retentionDays"]), "videí")
    elif a.cmd == "detect":
        for m in [a.market] if a.market else db.MARKETS:
            print(f"{m}:")
            for r in scoring.detect(conn, m, a.window, now, cfg):
                print(f"  {r['stage']:<11} skóre {r['emergence']}  důvěra {r['confidence']}  autorů {r['creators']}  {r['name']}  {r['flags']}")
    elif a.cmd == "transfers":
        rows = {m: scoring.compute(conn, m, a.window, now, cfg) for m in db.MARKETS}
        for t in scoring.transfers(rows):
            print(f"  {t['market']} {t['status']:<24} {t['name']}  zpoždění {t['lagDays']}  {t['note']}")
    elif a.cmd == "report":
        r = report.build(conn, a.week or report.last_closed_week(now), cfg, is_demo)
        print(report.write(a.root, r) + ".md", r["status"])
    elif a.cmd == "export":
        rows = report.export(conn, now, cfg, is_demo)
        out = os.path.join(a.root, "data", "trendwatcher", "dashboard", "trendwatcher-demo.json" if is_demo else "trendwatcher.json")
        db.write_atomic(out, json.dumps(rows, ensure_ascii=False, separators=(",", ":")))
        print(out, len(rows), "řádků")
    elif a.cmd == "demo":
        res = importer.import_rows(conn, demo.rows(now), now, mk["platforms"])
        demo.discovery(conn, now)
        demo.extras(conn, now, mk["platforms"])
        print(f"SYNTHETIC DEMO: {res['pridano']} řádků, vadných {len(res['chyby'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
