#!/usr/bin/env python3
"""Převede exportovaný archiv příspěvků (.xlsx s listy Facebook, Instagram, YouTube) na surová data pro normalize.py.

Použití:
  python3 pipeline/import_archiv.py ~/Downloads/Socialni_site_prispevky_2026-11-03.xlsx
  python3 pipeline/import_archiv.py archiv.xlsx --datum 2026-11-03 --root /cesta/k/projektu

Výstup: data/raw/<datum>/archiv.json = {"soubor", "content": [...], "accounts": [...], "problemy": [...], "souhrn": {...}}.
Datum běhu je nejnovější den měření v archivu, pokud není zadané. Řádky „content“ mají tvar sady content
(pipeline/schema.py); normalize.py je přidá k ostatním příspěvkům a zkontroluje.

Účty: jeden řádek na stanici a síť, na které má stanice v archivu příspěvky. Sledující jsou jen u Instagramu
(součet posledního stavu „Sledujících účtu“ za účty stanice); Facebook a YouTube je v archivu nemají.

Převod (co archiv neobsahuje, zůstává null):
  Facebook  dosah jen z volitelného sloupce „Dosah“ (export ho zatím nemá), jinak null. likes = všechny reakce,
            views jen u videí, linkClicks = prokliky.
            Typ „video“ nemá délku, proto se bere jako reel. Příspěvek sdílený na dvou stránkách
            se počítá jen u stránky, které patří podle odkazu.
  Instagram likes/comments/saves/shares podle sloupců; „Interakce“ z archivu se nepoužívá (obsahuje i další akce).
  YouTube   views/likes/comments jsou celkové hodnoty k datu „Statistiky k“. Hodnoty za období sběru
            (zhlédnutí, sdílení, imprese) se nepoužívají, mají u každého videa jiné okno; použije se
            jen dokoukanost a průměrná doba sledování, které jsou poměrem. Videa bez metadat se vynechají.

Placená podpora (volitelný sloupec v kterémkoli listu): „Placená podpora“ s hodnotou ano/ne, nebo „Distribuce“
s hodnotou organická/placená. Příspěvek, který měl aspoň část dosahu placenou (podpořený, sponzorovaný,
kombinovaný), je placený. Prázdná buňka nebo chybějící sloupec = distribuce neznámá (paid null), nic se neodhaduje.
Neznámé hodnoty zůstanou null a import je vypíše mezi problémy.

Cíl příspěvku (volitelný sloupec „Cíl“ v kterémkoli listu): Objevování, Pozornost, Návštěvnost, Registrace, Komunita
nebo Věrnost (i bez diakritiky nebo jako kód discovery, attention…). Vyplněný sloupec má přednost před štítkem cíle
v textu (stitky.goal v config.json). Prázdná buňka = cíl ze štítku, jinak neznámý. Neznámé hodnoty import vypíše.

Retence videí (volitelné sloupce, hodnoty z Instagram Insights a Meta Business Suite, jen u videí):
  Facebook  „Délka (s)“.
  Instagram „Délka (s)“, „Průměrná doba sledování (s)“ a „Míra přeskočení (%)“ (podíl přehrání přeskočených do 3 s).
  YouTube má délku a průměrnou dobu sledování v archivu vždy. Prázdná, nečíselná nebo nekladná hodnota zůstane null,
  míra přeskočení musí být 0–100. Z těchto čísel dashboard kreslí modelovanou křivku retence.

Náhled (volitelný sloupec „Náhled“ v listech Facebook a Instagram): odkaz http(s) na obrázek příspěvku. YouTube náhled
je veřejný obrázek videa (i.ytimg.com). Obrázky stáhne a zmenší pipeline/nahledy.py, dashboard je jinde nenačítá.

Doplňková tabulka (--doplnky soubor.xlsx, vzniká přes pipeline/doplnky.py): listy Facebook a Instagram se sloupcem
„Odkaz“ a sloupci výše. Hodnota se použije jen tam, kde je buňka archivu prázdná; rozdílnou hodnotu import nepřepíše
a vypíše. Řádek, jehož odkaz v archivu není, se nepoužije a import ho spočítá.

Unikátní dosah účtu (volitelný list „Dosah účtů“ v archivu nebo v doplňkové tabulce): sloupce Stanice, Účet, Síť,
Od, Do, Unikátní dosah a nepovinně Zdroj. Číslo opisuje redakce z přehledů sítě (Meta Business Suite, YouTube Studio)
za celé období Od–Do; z příspěvků se spočítat nedá. Uloží se k účtu jako `uniqueReach`, nic se nesčítá ani nedopočítává.
Prázdný Účet = účet pojmenovaný jako stanice. Vynechá se řádek se špatnou sítí, obdobím nebo číslem, účet bez
příspěvků v archivu a rozporné hodnoty pro stejné období; import to vypíše.
"""
import json
import os
import re
import sys
from collections import Counter
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from normalize import num, read_json, tags_of, write_json_atomic  # noqa: E402
from xlsx import excel_date, excel_datetime, read_sheets  # noqa: E402

REQUIRED = {
    "Facebook": ("Stanice", "Stránka", "Publikováno", "Typ obsahu", "Odkaz", "Reakce celkem", "Komentáře", "Měřeno k"),
    "Instagram": ("Stanice", "Účet", "Publikováno", "Typ média", "Odkaz", "Dosah", "Zhlédnutí", "Měřeno k"),
    "YouTube": ("Stanice", "Kanál", "Publikováno", "Typ obsahu", "Odkaz", "Zhlédnutí celkem (za život videa)", "Statistiky k"),
}
FB_TYPE = {"foto": "photo", "video": "reel", "odkaz": "link", "status": "text", "created_event": "link"}
IG_TYPE = {"IMAGE": "photo", "CAROUSEL_ALBUM": "carousel", "VIDEO": "reel"}
YT_TYPE = {"short": "short", "video": "long", "klip": "long"}
VIDEO_TYPES = ("reel", "short", "long")
FB_LINK = re.compile(r"facebook\.com/(?:(?P<page>[^/?]+)/(?:posts|videos)/|reel/|events/|photo\.php\?fbid=)(?P<id>[^/?&]+)")
IG_LINK = re.compile(r"instagram\.com/(?:p|reel)/(?P<id>[^/?]+)")
YT_LINK = re.compile(r"[?&]v=(?P<id>[\w-]+)")
PAID_COLS = ("Placená podpora", "Distribuce")
PAID_YES = {"ano", "a", "true", "1", "placená", "placený", "placené", "podpořený", "podpořená", "podpořené", "sponzorovaný",
            "sponzorovaná", "sponzorované", "kombinovaná", "smíšená", "paid", "boosted", "yes"}
PAID_NO = {"ne", "n", "false", "0", "organická", "organický", "organické", "organic", "no"}


GOAL_COL = "Cíl"
DUR_COL = "Délka (s)"
WATCH_COL = "Průměrná doba sledování (s)"
SKIP_COL = "Míra přeskočení (%)"
THUMB_COL = "Náhled"
RET_COLS = {"Facebook": (DUR_COL,), "Instagram": (DUR_COL, WATCH_COL, SKIP_COL)}
EXTRA_COLS = {"Facebook": (DUR_COL, THUMB_COL), "Instagram": (DUR_COL, WATCH_COL, SKIP_COL, THUMB_COL)}  # z doplňkové tabulky
GOAL_VALUES = {"objevování": "discovery", "objevovani": "discovery", "pozornost": "attention", "návštěvnost": "traffic",
               "navstevnost": "traffic", "registrace": "registration", "komunita": "community", "věrnost": "loyalty",
               "vernost": "loyalty", **{g: g for g in ("discovery", "attention", "traffic", "registration", "community", "loyalty")}}


def _goal_raw(r):
    v = r.get(GOAL_COL)
    return v if v is not None and str(v).strip() != "" else None


def goal_of(r, title, labels):
    """Cíl ze sloupce „Cíl“, jinak ze štítku v textu; neznámá hodnota ve sloupci → None."""
    v = _goal_raw(r)
    if v is None:
        return tags_of(title, labels.get("goal"))
    return GOAL_VALUES.get(str(v).strip().lower())


def _paid_raw(r):
    for c in PAID_COLS:
        v = r.get(c)
        if v is not None and str(v).strip() != "":
            return v
    return None


def paid_of(r):
    """Hodnota sloupce placené podpory → True/False; prázdná nebo neznámá hodnota → None."""
    v = _paid_raw(r)
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        return True if v == 1 else False if v == 0 else None
    t = str(v).strip().lower() if v is not None else ""
    return True if t in PAID_YES else False if t in PAID_NO else None


def _text(v, limit=200):
    s = (str(v).strip() if v is not None else "")[:limit]
    return s or None


def _common(r, station, account, platform, pid, labels):
    title = _text(r.get("Text (prvních 300 znaků)") or r.get("Název videa"))
    at = excel_datetime(r.get("Publikováno"))
    return {"id": f"{platform.lower()}-{pid}", "radio": station, "account": account, "platform": platform,
            "goal": goal_of(r, title, labels), "format": tags_of(title, labels.get("format")),
            "published": excel_date(r.get("Publikováno")), "publishedAt": at.strftime("%Y-%m-%dT%H:%M") if at else None,
            "title": title, "url": _text(r.get("Odkaz"), 300), "paid": paid_of(r), "source": "archiv"}


def _cz(v):
    """Číslo zapsané jako text s desetinnou čárkou („45,5“) převede na tečku; ostatní hodnoty nechá."""
    return v.strip().replace(",", ".") if isinstance(v, str) else v


def _pos(v):
    """Kladné číslo (délka, doba); prázdná, nečíselná nebo nekladná hodnota je null."""
    x = num(_cz(v))
    return x if x is not None and x > 0 else None


def _skip(v):
    """Míra přeskočení v procentech → podíl 0–1; mimo rozsah nebo nečíselná hodnota je null."""
    x = num(_cz(v))
    return round(x / 100, 4) if x is not None and 0 <= x <= 100 else None


def _thumb(v):
    s = str(v).strip() if v is not None else ""
    return s[:500] if re.match(r"https?://", s) else None


def _bad(rows, col, fn, only=None):
    """Kolik vyplněných buněk sloupce nejde převést."""
    return sum(1 for r in rows if (only is None or only(r)) and r.get(col) not in (None, "") and fn(r.get(col)) is None)


def _ret_problems(name, rows, video, problems):
    missing = [c for c in RET_COLS[name] if rows and c not in rows[0]]
    if missing:
        problems.append({"list": name, "problem": f"{'sloupec' if len(missing) == 1 else 'sloupce'} {', '.join('„' + c + '“' for c in missing)} chybí, u videí nevznikne křivka retence"})
    for col, fn in ((DUR_COL, _pos), (WATCH_COL, _pos), (SKIP_COL, _skip)):
        if col in RET_COLS[name]:
            bad = _bad(rows, col, fn, video)
            if bad:
                problems.append({"list": name, "problem": f"{bad} videí má ve sloupci „{col}“ neplatnou hodnotu, ponechána jako N/A"})
    if rows and THUMB_COL not in rows[0]:
        problems.append({"list": name, "problem": "sloupec „Náhled“ chybí, karty příspěvků budou bez obrázku"})
    else:
        bad = _bad(rows, THUMB_COL, _thumb)
        if bad:
            problems.append({"list": name, "problem": f"{bad} náhledů není odkaz http(s), vynecháno"})


def _age(published, measured):
    if not published or not measured:
        return None
    return (date.fromisoformat(measured) - date.fromisoformat(published)).days


FB_REACH_COL = "Dosah"


def _reach(v):
    """Dosah jako nezáporné celé číslo; prázdná, nečíselná nebo záporná hodnota je null."""
    x = num(v, True)
    return x if x is not None and x >= 0 else None


def facebook(rows, labels, problems):
    if rows and FB_REACH_COL not in rows[0]:
        problems.append({"list": "Facebook", "problem": "sloupec „Dosah“ chybí, u Facebooku chybí míra interakce na dosah"})
    parsed = []
    for i, r in enumerate(rows):
        m = FB_LINK.search(str(r.get("Odkaz") or ""))
        if not m:
            problems.append({"list": "Facebook", "radek": i + 2, "problem": f"neznámý tvar odkazu {str(r.get('Odkaz'))[:60]!r}, vynecháno"})
            continue
        parsed.append((r, m.group("page"), m.group("id")))
    # Komu patří stránka v odkazu: stránka, pod kterou se její příspěvky v archivu objevují nejčastěji
    owners = {}
    for r, page, _ in parsed:
        if page:
            owners.setdefault(page, Counter())[r["Stránka"]] += 1
    owner = {page: c.most_common(1)[0][0] for page, c in owners.items()}
    by_id = {}
    for r, page, pid in parsed:
        prev = by_id.get(pid)
        if prev is None or (prev[0]["Stránka"] != owner.get(page) and r["Stránka"] == owner.get(page)):
            by_id[pid] = (r, page)
    if len(parsed) > len(by_id):
        problems.append({"list": "Facebook", "problem": f"{len(parsed) - len(by_id)} příspěvků je ve dvou stránkách, ponechán jen u stránky, které patří"})
    out = []
    for pid, (r, _) in by_id.items():
        mt = FB_TYPE.get(r.get("Typ obsahu"))
        measured = excel_date(r.get("Měřeno k"))
        row = _common(r, r["Stanice"], r["Stránka"], "Facebook", pid, labels)
        views = num(r.get("Zhlédnutí videa (za život)"), True) if mt == "reel" else None
        watch = num(r.get("Čas sledování (s)"))
        row.update({"mediaType": mt, "reach": _reach(r.get(FB_REACH_COL)), "views": views,
                    "durationS": _pos(r.get(DUR_COL)) if mt == "reel" else None, "thumbUrl": _thumb(r.get(THUMB_COL)),
                    "likes": num(r.get("Reakce celkem"), True), "comments": num(r.get("Komentáře"), True),
                    "shares": num(r.get("Sdílení"), True), "linkClicks": num(r.get("Prokliky"), True),
                    "avgWatchS": round(watch / views, 1) if watch is not None and views else None,
                    "ageDays": _age(row["published"], measured), "fetchedAt": measured})
        out.append(row)
    unknown = Counter(r.get("Typ obsahu") for r, _ in by_id.values() if r.get("Typ obsahu") not in FB_TYPE)
    if unknown:
        problems.append({"list": "Facebook", "problem": f"neznámé typy obsahu {dict(unknown)}, mediaType chybí"})
    _ret_problems("Facebook", [r for r, _ in by_id.values()], lambda r: FB_TYPE.get(r.get("Typ obsahu")) == "reel", problems)
    bad_reach = sum(1 for r, _ in by_id.values() if r.get(FB_REACH_COL) not in (None, "") and _reach(r.get(FB_REACH_COL)) is None)
    if bad_reach:
        problems.append({"list": "Facebook", "problem": f"{bad_reach} příspěvků má nečíselný nebo záporný dosah, ponechán jako N/A"})
    no_shares = sum(1 for r in out if r["shares"] is None)
    if no_shares:
        problems.append({"list": "Facebook", "problem": f"{no_shares} příspěvků bez sdílení (Meta pole vynechává, když je nulové); ponecháno jako N/A"})
    return out


def instagram(rows, labels, problems):
    out, mismatch = [], 0
    for i, r in enumerate(rows):
        m = IG_LINK.search(str(r.get("Odkaz") or ""))
        if not m:
            problems.append({"list": "Instagram", "radek": i + 2, "problem": f"neznámý tvar odkazu {str(r.get('Odkaz'))[:60]!r}, vynecháno"})
            continue
        measured = excel_date(r.get("Měřeno k"))
        row = _common(r, r["Stanice"], r["Účet"], "Instagram", m.group("id"), labels)
        counts = {k: num(r.get(c), True) for k, c in (("likes", "To se mi líbí"), ("comments", "Komentáře"), ("saves", "Uložení"), ("shares", "Sdílení"))}
        mt = IG_TYPE.get(r.get("Typ média"))
        video = mt == "reel"
        row.update({"mediaType": mt, "reach": num(r.get("Dosah"), True), "views": num(r.get("Zhlédnutí"), True),
                    "durationS": _pos(r.get(DUR_COL)) if video else None, "avgWatchS": _pos(r.get(WATCH_COL)) if video else None,
                    "skipRate": _skip(r.get(SKIP_COL)) if video else None, "thumbUrl": _thumb(r.get(THUMB_COL)),
                    **counts, "ageDays": _age(row["published"], measured), "fetchedAt": measured})
        total = num(r.get("Interakce"), True)
        if total is not None and None not in counts.values() and total != sum(counts.values()):
            mismatch += 1
        out.append(row)
    _ret_problems("Instagram", rows, lambda r: IG_TYPE.get(r.get("Typ média")) == "reel", problems)
    if mismatch:
        problems.append({"list": "Instagram", "problem": f"u {mismatch} příspěvků je „Interakce“ v archivu vyšší než lajky + komentáře + uložení + sdílení; dashboard počítá ze složek"})
    return out


def youtube(rows, labels, problems):
    out, no_meta, negative, window_over = [], 0, 0, 0
    for i, r in enumerate(rows):
        m = YT_LINK.search(str(r.get("Odkaz") or ""))
        if not m:
            problems.append({"list": "YouTube", "radek": i + 2, "problem": f"neznámý tvar odkazu {str(r.get('Odkaz'))[:60]!r}, vynecháno"})
            continue
        if r.get("Publikováno") is None:
            no_meta += 1
            continue
        lifetime = num(r.get("Zhlédnutí celkem (za život videa)"), True)
        window = num(r.get("Zhlédnutí"), True)
        minutes = num(r.get("Minuty sledování"))
        done = num(r.get("Dokoukanost (%)"))
        negative += any((num(r.get(c)) or 0) < 0 for c in ("Interakce", "To se mi líbí", "Komentáře", "Sdílení"))
        window_over += window is not None and lifetime is not None and window > lifetime
        measured = excel_date(r.get("Statistiky k"))
        row = _common(r, r["Stanice"], r["Kanál"], "YouTube", m.group("id"), labels)
        row.update({"mediaType": YT_TYPE.get(r.get("Typ obsahu")), "reach": None, "views": lifetime,
                    "likes": num(r.get("To se mi líbí celkem"), True), "comments": num(r.get("Komentáře celkem"), True),
                    "durationS": num(r.get("Délka (s)")), "thumbUrl": f"https://i.ytimg.com/vi/{m.group('id')}/mqdefault.jpg",
                    "avgWatchS": round(minutes * 60 / window, 1) if minutes is not None and window else None,
                    "completion": round(done / 100, 4) if done is not None else None,
                    "ageDays": _age(row["published"], measured), "fetchedAt": measured})
        out.append(row)
    if no_meta:
        problems.append({"list": "YouTube", "problem": f"{no_meta} videí bez názvu a data publikace (smazaná nebo soukromá), vynecháno"})
    if negative:
        problems.append({"list": "YouTube", "problem": f"{negative} videí má záporné hodnoty za období sběru (čistý přírůstek); tyto sloupce se nepoužívají"})
    if window_over:
        problems.append({"list": "YouTube", "problem": f"u {window_over} videí jsou zhlédnutí za období vyšší než celková (celkový stav je starší); použita celková"})
    return out


CONVERT = {"Facebook": facebook, "Instagram": instagram, "YouTube": youtube}


def _blank(v):
    return v is None or (isinstance(v, str) and v.strip() == "")


def merge_extra(sheets, extra):
    """Přimíchá doplňkovou tabulku k listům archivu podle „Odkaz“. Vrací (listy, přehled, problémy); vstup nemění.
    Prázdnou buňku archivu doplní, vyplněnou nechá (rozpor spočítá); odkazy mimo archiv spočítá a nepoužije."""
    out, report, problems = dict(sheets), {}, []
    for name, cols in EXTRA_COLS.items():
        rows, add = sheets.get(name), (extra or {}).get(name)
        if not rows or not add:
            continue
        by_url = {}
        for r in add:
            key = str(r.get("Odkaz") or "").strip()
            vals = {c: r.get(c) for c in cols if c in r and not _blank(r.get(c))}
            if key and vals:
                by_url[key] = vals
        merged, used, filled, conflicts = [], set(), 0, 0
        for r in rows:
            r2 = dict(r)
            for c in cols:
                r2.setdefault(c, None)
            vals = by_url.get(str(r.get("Odkaz") or "").strip())
            if vals:
                used.add(str(r.get("Odkaz")).strip())
                for c, v in vals.items():
                    if _blank(r2.get(c)):
                        r2[c] = v
                        filled += 1
                    elif str(r2[c]).strip() != str(v).strip():
                        conflicts += 1
            merged.append(r2)
        out[name] = merged
        outside = len(set(by_url) - used)
        report[name] = {"radku": len(by_url), "doplnenoBunek": filled, "rozporu": conflicts, "mimoArchiv": outside}
        if conflicts:
            problems.append({"list": name, "problem": f"doplňková tabulka: {conflicts} buněk se liší od archivu, platí archiv"})
        if outside:
            problems.append({"list": name, "problem": f"doplňková tabulka: {outside} řádků má odkaz, který v archivu není, nepoužito"})
    return out, report, problems


REACH_SHEET = "Dosah účtů"
REACH_COLS = ("Stanice", "Účet", "Síť", "Od", "Do", "Unikátní dosah")
REACH_NETS = ("Facebook", "Instagram", "TikTok", "YouTube", "X", "Threads")


def _day(v):
    """Den z buňky: excelové číslo, „2026-11-03“ nebo „3. 11. 2026“; jinak None."""
    d = excel_date(v)
    if d:
        return d
    t = str(v or "").strip()
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", t[:10]) or None
    if m:
        y, mo, da = int(m.group(1)), int(m.group(2)), int(m.group(3))
    else:
        m = re.fullmatch(r"(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})", t)
        if not m:
            return None
        da, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        return date(y, mo, da).isoformat()
    except ValueError:
        return None


def unique_reach(rows, content, problems):
    """Volitelný list „Dosah účtů“ → {(stanice, síť): [{account, from, to, value, source}]}.
    Unikátní dosah účtu za období opisuje redakce z přehledů sítí; nic se nedopočítává ani nesčítá.
    Řádek se špatným číslem, datem, neznámým účtem nebo rozporným duplikátem se vynechá a zapíše do problémů."""
    if not rows:
        return {}
    seen = set().union(*rows)  # prázdné buňky na konci řádku čtečka xlsx vynechá, sloupce se berou ze všech řádků
    missing = [c for c in ("Stanice", "Síť", "Od", "Do") if c not in seen]
    if missing:
        problems.append({"list": REACH_SHEET, "problem": f"chybí sloupce {missing}, list vynechán"})
        return {}
    known = {(c["radio"], c["platform"], c.get("account") or c["radio"]) for c in content}
    bad, entries = Counter(), {}
    for r in rows:
        if _blank(r.get("Unikátní dosah")):
            continue  # navržené období, které redakce zatím nevyplnila
        radio, acc, net = (str(r.get(c) or "").strip() for c in ("Stanice", "Účet", "Síť"))
        acc = acc or radio
        start, end, value = _day(r.get("Od")), _day(r.get("Do")), num(r.get("Unikátní dosah"), True)
        if net not in REACH_NETS:
            bad["neznámá síť"] += 1
        elif not start or not end or start > end:
            bad["chybné období Od–Do"] += 1
        elif value is None or value < 0:
            bad["nečíselný nebo záporný dosah"] += 1
        elif (radio, net, acc) not in known:
            bad["účet bez příspěvků v archivu"] += 1
        else:
            key = (radio, net, acc, start, end)
            src = None if _blank(r.get("Zdroj")) else str(r.get("Zdroj")).strip()
            if key in entries and entries[key] is not None and entries[key]["value"] != value:
                entries[key] = None  # rozporné hodnoty pro stejné období: nepoužije se ani jedna
                bad["rozporné hodnoty pro stejné období"] += 1
            elif key not in entries:
                entries[key] = {"account": acc, "from": start, "to": end, "value": value, **({"source": src} if src else {})}
    for why, n in sorted(bad.items()):
        problems.append({"list": REACH_SHEET, "problem": f"{n} řádků vynecháno: {why}"})
    out = {}
    for (radio, net, *_), e in sorted(entries.items()):
        if e is not None:
            out.setdefault((radio, net), []).append(e)
    return out


def accounts(sheets, content, reach=None):
    """Účty stanic podle sítí, na kterých mají příspěvky; sledující jen z Instagramu (poslední stav každého účtu),
    unikátní dosah z listu „Dosah účtů“ (viz unique_reach)."""
    latest = {}  # (stanice, účet) -> (měřeno, sledující)
    for r in sheets.get("Instagram") or []:
        fol, measured = num(r.get("Sledujících účtu"), True), excel_date(r.get("Měřeno k"))
        k = (r.get("Stanice"), r.get("Účet"))
        if fol is not None and measured and (k not in latest or latest[k][0] < measured):
            latest[k] = (measured, fol)
    out = []
    for radio, platform in sorted({(c["radio"], c["platform"]) for c in content}):
        fetched = max((c["fetchedAt"] for c in content if c["radio"] == radio and c["platform"] == platform and c.get("fetchedAt")), default=None)
        fol = [v[1] for k, v in latest.items() if k[0] == radio] if platform == "Instagram" else []
        row = {"radio": radio, "platform": platform, "status": "connected", "followers": sum(fol) if fol else None,
               "fetchedAt": fetched, "stale": False, "source": "archiv"}
        if (reach or {}).get((radio, platform)):
            row["uniqueReach"] = reach[(radio, platform)]
        out.append(row)
    return out


def convert(sheets, config=None):
    """Listy archivu → (content, problemy, souhrn). Stejný vstup dává stejný výstup."""
    labels = (config or {}).get("stitky") or {}
    content, problems, summary = [], [], {}
    for name, fn in CONVERT.items():
        rows = sheets.get(name)
        if rows is None:
            problems.append({"list": name, "problem": "list v archivu chybí"})
            continue
        missing = [c for c in REQUIRED[name] if rows and c not in rows[0]]
        if missing:
            problems.append({"list": name, "problem": f"chybí sloupce {missing}, list vynechán (změnil se formát exportu?)"})
            continue
        out = fn(rows, labels, problems)
        has_col = bool(rows) and any(c in rows[0] for c in PAID_COLS)
        if not has_col:
            problems.append({"list": name, "problem": "sloupec „Placená podpora“ chybí, distribuce příspěvků zůstává neznámá"})
        else:
            odd = Counter(str(_paid_raw(r)) for r in rows if _paid_raw(r) is not None and paid_of(r) is None)
            if odd:
                problems.append({"list": name, "problem": f"neznámé hodnoty placené podpory {dict(odd)}, distribuce ponechána neznámá"})
        if not (rows and GOAL_COL in rows[0]):
            problems.append({"list": name, "problem": "sloupec „Cíl“ chybí, cíl příspěvku jen ze štítků v textu"})
        else:
            odd = Counter(str(_goal_raw(r)) for r in rows if _goal_raw(r) is not None and str(_goal_raw(r)).strip().lower() not in GOAL_VALUES)
            if odd:
                problems.append({"list": name, "problem": f"neznámé hodnoty cíle {dict(odd)}, cíl ponechán neznámý"})
        summary[name] = {"radku": len(rows), "prispevku": len(out),
                         "publikovano": [min((r["published"] for r in out if r["published"]), default=None),
                                         max((r["published"] for r in out if r["published"]), default=None)],
                         "stanice": dict(sorted(Counter(r["radio"] for r in out).items())),
                         "distribuce": {"placene": sum(r["paid"] is True for r in out), "organicke": sum(r["paid"] is False for r in out),
                                        "nezname": sum(r["paid"] is None for r in out)},
                         "cile": dict(sorted(Counter(r["goal"] or "neznámý" for r in out).items())),
                         "sDosahem": sum(r.get("reach") is not None for r in out),
                         "videi": sum(r["mediaType"] in VIDEO_TYPES for r in out),
                         "sRetenci": sum(r["mediaType"] in VIDEO_TYPES and r.get("durationS") is not None and r.get("avgWatchS") is not None for r in out),
                         "sPreskocenim": sum(r.get("skipRate") is not None for r in out),
                         "sNahledem": sum(r.get("thumbUrl") is not None for r in out)}
        content += out
    content.sort(key=lambda r: (r["published"] or "", r["id"]))
    return content, problems, summary


def main():
    args = sys.argv[1:]
    opt = lambda k: args[args.index(k) + 1] if k in args else None
    files = [a for a in args if a.endswith(".xlsx") and a != opt("--doplnky")]
    if not files:
        sys.exit(__doc__)
    root = opt("--root") or os.path.dirname(HERE)
    config = read_json(os.path.join(HERE, "config.json"), {}) or {}
    sheets = read_sheets(files[0])
    extra_report, extra_problems = {}, []
    if opt("--doplnky"):
        extra = read_sheets(opt("--doplnky"))
        sheets, extra_report, extra_problems = merge_extra(sheets, extra)
        if extra.get(REACH_SHEET):
            sheets[REACH_SHEET] = (sheets.get(REACH_SHEET) or []) + extra[REACH_SHEET]
    content, problems, summary = convert(sheets, config)
    problems = extra_problems + problems
    reach = unique_reach(sheets.get(REACH_SHEET), content, problems)
    acc = accounts(sheets, content, reach)
    run_date = opt("--datum") or max((r["fetchedAt"] for r in content if r.get("fetchedAt")), default=date.today().isoformat())
    out_dir = os.path.join(root, "data", "raw", run_date)
    os.makedirs(out_dir, exist_ok=True)
    write_json_atomic(os.path.join(out_dir, "archiv.json"),
                      {"soubor": os.path.basename(files[0]), "content": content, "accounts": acc, "problemy": problems, "souhrn": summary,
                       "doplnky": {"soubor": os.path.basename(opt("--doplnky")), **extra_report} if opt("--doplnky") else None})
    print(f"Archiv {os.path.basename(files[0])} → data/raw/{run_date}/archiv.json")
    for name, s in summary.items():
        print(f"  {name:<10} {s['prispevku']:>6} příspěvků z {s['radku']} řádků, publikováno {s['publikovano'][0]} až {s['publikovano'][1]}")
        d = s["distribuce"]
        print(f"  {'':<10} distribuce: placené {d['placene']}, organické {d['organicke']}, neznámá {d['nezname']}")
        print(f"  {'':<10} cíle: {', '.join(f'{k} {v}' for k, v in s['cile'].items())}; s dosahem {s['sDosahem']}")
        print(f"  {'':<10} videa {s['videi']}, s délkou a dobou sledování {s['sRetenci']}, s mírou přeskočení {s['sPreskocenim']}; s náhledem {s['sNahledem']}")
    for name, d in extra_report.items():
        print(f"  doplňky   {name}: {d['radku']} vyplněných řádků, doplněno {d['doplnenoBunek']} buněk, rozpor {d['rozporu']}, mimo archiv {d['mimoArchiv']}")
    print(f"  účty      {len(acc):>6} (stanice × síť)")
    if reach:
        print(f"  dosah     {sum(len(v) for v in reach.values()):>6} zadaných období unikátního dosahu (list „{REACH_SHEET}“)")
    for p in problems:
        print(f"  ! {p['list']}: {p['problem']}")
    print(f"Další krok: python3 pipeline/normalize.py {run_date}")


if __name__ == "__main__":
    main()
