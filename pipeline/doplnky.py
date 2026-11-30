#!/usr/bin/env python3
"""Doplňková tabulka k archivu: videa Facebooku a Instagramu s prázdnými sloupci, které archiv nemá.

Použití:
  python3 pipeline/doplnky.py 2026-11-03 doplnky.xlsx           videa z výřezu pro dashboard
  python3 pipeline/doplnky.py 2026-11-03 doplnky.xlsx --vse     všechny příspěvky (kvůli sloupci „Náhled“)
  python3 pipeline/import_archiv.py archiv.xlsx --doplnky doplnky.xlsx

Export archivu sloupce pro retenci a náhledy nemá. Tabulka vypíše příspěvky z výřezu (nejnovější nahoře) s odkazem,
účtem, datem a textem a nechá podbarvené sloupce k vyplnění z přehledu Reelu na Instagramu a z Meta Business Suite:
  Instagram  Délka (s), Průměrná doba sledování (s), Míra přeskočení (%), Náhled
  Facebook   Délka (s), Náhled
Už známé hodnoty (z archivu nebo z dřívější doplňkové tabulky) jsou předvyplněné, takže novou tabulku jde vyplňovat dál.
List „Dosah účtů“ má pro každý účet řádky s obdobím, které dashboard nabízí (posledních 7 a 28 dní ke dni dat a poslední
celý měsíc), a prázdný sloupec Unikátní dosah k opsání z přehledů sítě; už zadaná období jsou předvyplněná.
Import ji přimíchá k archivu podle odkazu: prázdnou buňku archivu doplní, vyplněnou nepřepíše a rozpor nahlásí.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from datetime import date, timedelta  # noqa: E402
from import_archiv import DUR_COL, REACH_SHEET, SKIP_COL, THUMB_COL, WATCH_COL  # noqa: E402
from normalize import read_json  # noqa: E402
from xlsx import write_sheets  # noqa: E402

KEY_COL = "Odkaz"
INFO = (("Odkaz", "url", 46), ("Účet", "account", 22), ("Publikováno", "publishedAt", 17), ("Typ", "mediaType", 9), ("Text", "title", 50))
FILL = {
    "Instagram": ((DUR_COL, "durationS"), (WATCH_COL, "avgWatchS"), (SKIP_COL, "skipRate"), (THUMB_COL, "thumbUrl")),
    "Facebook": ((DUR_COL, "durationS"), (THUMB_COL, "thumbUrl")),
}
VIDEO = ("reel",)
GUIDE = [
    ["Doplňková tabulka k archivu příspěvků"],
    [""],
    ["Vyplňujte jen podbarvené sloupce. Ostatní sloupce slouží k nalezení příspěvku; „Odkaz“ neměňte, podle něj import řádek spáruje."],
    ["Prázdná buňka znamená „nevíme“, ne nulu. Nic neodhadujte."],
    [""],
    ["Délka (s): délka videa v sekundách (Instagram i Facebook). Desetinná čárka je v pořádku."],
    ["Průměrná doba sledování (s): Instagram, přehled Reelu → Průměrná doba sledování, v sekundách."],
    ["Míra přeskočení (%): Instagram, přehled Reelu → Míra přeskočení (podíl přehrání opuštěných do 3 s), 0–100."],
    ["Náhled: odkaz http(s) na obrázek příspěvku (náhled videa nebo obrázek). Pipeline ho stáhne hned, odkazy z Mety po čase přestávají fungovat."],
    [""],
    ["List „Dosah účtů“: Unikátní dosah = počet různých lidí, kteří za celé období Od–Do viděli obsah účtu."],
    ["Opište ho z Meta Business Suite (Přehledy → Dosah, stejné období) nebo z YouTube Studia (Unikátní diváci). Ze součtu příspěvků se spočítat nedá."],
    ["Dashboard ho ukáže jen u jednoho účtu a jen pro přesně stejné období Od–Do. Další období můžete připsat jako nový řádek; datum ve tvaru 2026-10-01 nebo 1. 10. 2026."],
    ["Zdroj: kde je číslo vzaté, například Meta Business Suite."],
    [""],
    ["Import: python3 pipeline/import_archiv.py archiv.xlsx --doplnky tato-tabulka.xlsx"],
    ["Hodnota v archivu má přednost; když se s tabulkou liší, import to vypíše."],
]


def rows_for(content, cut_urls, platform, everything=False):
    """Příspěvky sítě z výřezu, nejnovější první; bez --vse jen videa."""
    rows = [r for r in content if r.get("platform") == platform and r.get("url") in cut_urls and (everything or r.get("mediaType") in VIDEO)]
    return sorted(rows, key=lambda r: (r.get("publishedAt") or r.get("published") or "", r.get("url")), reverse=True)


def cell(field, v):
    if v is None:
        return None
    if field == "skipRate":
        return round(v * 100, 2)
    if field == "publishedAt":
        return str(v).replace("T", " ")
    return v


REACH_HEAD = ("Stanice", "Účet", "Síť", "Od", "Do", "Unikátní dosah", "Zdroj")
REACH_NETS = ("Facebook", "Instagram", "YouTube")


def reach_periods(day):
    """Období, která dashboard nabízí ke dni dat: posledních 7 a 28 dní a poslední celý kalendářní měsíc."""
    d = date.fromisoformat(day)
    month_end = d.replace(day=1) - timedelta(days=1)
    return [((d - timedelta(days=6)).isoformat(), day), ((d - timedelta(days=27)).isoformat(), day),
            (month_end.replace(day=1).isoformat(), month_end.isoformat())]


def reach_rows(cut, accounts):
    """Řádky listu „Dosah účtů“: zadaná období z accounts.json a k nim navržená období bez čísla."""
    day = max((r.get("published") or "" for r in cut), default="")
    if not day:
        return []
    known = {}
    for a in accounts or []:
        for e in a.get("uniqueReach") or []:
            known[(a["radio"], e.get("account") or a["radio"], a["platform"], e["from"], e["to"])] = (e.get("value"), e.get("source"))
    accts = sorted({(r["radio"], r.get("account") or r["radio"], r["platform"]) for r in cut if r.get("platform") in REACH_NETS})
    keys = set(known) | {(ra, ac, pl, f, t) for ra, ac, pl in accts for f, t in reach_periods(day)}
    out = []
    for k in sorted(keys, key=lambda k: (k[0], k[1], k[2], k[4], k[3])):
        v, src = known.get(k, (None, None))
        out.append(list(k) + [v, src])
    return out


def build(content, cut, everything=False, accounts=None):
    """Plná sada a výřez → listy pro write_sheets a počty řádků."""
    urls = {r.get("url") for r in cut if r.get("url")}
    sheets, counts = [("Návod", None, GUIDE, [120], ())], {}
    for platform, fill in FILL.items():
        rs = rows_for(content, urls, platform, everything)
        head = [h for h, _, _ in INFO] + [h for h, _ in fill]
        data = [[cell(f, r.get(f)) for _, f, _ in INFO] + [cell(f, r.get(f)) for _, f in fill] for r in rs]
        widths = [w for _, _, w in INFO] + [max(14, len(h) + 4) if f != "thumbUrl" else 40 for h, f in fill]
        sheets.append((platform, head, data, widths, set(range(len(INFO), len(head)))))
        counts[platform] = len(rs)
    rr = reach_rows(cut, accounts)
    if rr:
        sheets.append((REACH_SHEET, list(REACH_HEAD), rr, [18, 22, 11, 12, 12, 16, 24], {5, 6}))
        counts[REACH_SHEET] = len(rr)
    return sheets, counts


def main():
    args = sys.argv[1:]
    dates = [a for a in args if len(a) == 10 and a[4] == "-"]
    out = [a for a in args if a.endswith(".xlsx")]
    if not dates or not out:
        sys.exit(__doc__)
    root = os.path.dirname(HERE)
    clean = os.path.join(root, "data", "clean", dates[0])
    content, cut = read_json(os.path.join(clean, "content.json")), read_json(os.path.join(clean, "dashboard", "content.json"))
    if content is None or cut is None:
        sys.exit(f"Chybí {clean}/content.json nebo dashboard/content.json, nejdřív spusť normalize.py {dates[0]}.")
    sheets, counts = build(content, cut, "--vse" in args, read_json(os.path.join(clean, "accounts.json")))
    write_sheets(out[0], sheets)
    print(f"Doplňková tabulka {out[0]}: " + ", ".join(f"{k} {v} {'řádků' if k == REACH_SHEET else 'příspěvků' if '--vse' in args else 'videí'}" for k, v in counts.items()))


if __name__ == "__main__":
    main()
