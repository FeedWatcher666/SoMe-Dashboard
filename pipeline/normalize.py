#!/usr/bin/env python3
"""Převede surová data z data/raw/<datum>/ na čisté sady dashboardu v data/clean/<datum>/ a zkontroluje je.

Převod je pevný (stejný vstup = stejný výstup), takže jde otestovat a zpětně dohledat.
Agent kontrola-dat ho jen spouští a hodnotí výsledek.

Použití:
  python3 pipeline/normalize.py              # dnešní datum
  python3 pipeline/normalize.py 2026-11-03   # konkrétní běh
  python3 pipeline/normalize.py 2026-11-03 --root /cesta/k/projektu

Vstupy (co chybí, se přeskočí):
  data/raw/<datum>/youtube.json         výstup youtube_fetch.py (ověřený tvar)
  data/raw/<datum>/instagram.json       výstup ig_discovery.py (ověřený tvar)
  data/raw/<datum>/ayrshare_*.json      odpovědi Ayrshare; převádí se podle pipeline/ayrshare_mapa.json
  data/raw/<datum>/archiv.json          výstup import_archiv.py (archiv příspěvků z .xlsx)
  data/historie/sledujici.csv           datum,radio,platform,followers (pro weekly)
  data/historie/komentare.json          známky nálady z komentare.py (počty a ukázky u příspěvků)
  pipeline/config.json                  stanice, profily Ayrshare, štítky cílů a formátů

Výstupy:
  data/clean/<datum>/<sada>.json        jen neprázdné sady: content, accounts, competitors, weekly, sources
  data/clean/<datum>/kontrola.json      verdikt, problémy, pokrytí metrik, čerstvost zdrojů
  data/clean/<datum>/dashboard/         výřez k nahrání do dashboardu: příspěvky za posledních
                                        dashboardDni dní (config.json), bez prázdných polí, zhuštěný JSON

Verdikt „připraveno“ vyžaduje: žádný problém se schématem, aspoň jeden čerstvý zdroj a u dat
z Ayrshare ověřené mapování polí ("verified": true v ayrshare_mapa.json).
Chybějící hodnota zůstává null, nikdy se nenahrazuje nulou.
"""
import csv
import glob
import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import schema  # noqa: E402

PLAT_NAME = {p.lower(): p for p in schema.PLATFORMS}
PLAT_NAME["twitter"] = "X"
REACH_PLATFORMS = ("Facebook", "Instagram")  # síť vrací dosah; jinde je jmenovatel zhlédnutí
COVERAGE_METRICS = ("reach", "views", "likes", "comments", "shares", "saves", "goal", "format")
SETS = ("content", "accounts", "competitors", "weekly", "sources")
DASHBOARD_DAYS, DASHBOARD_MAX_KB = 120, 5000  # výchozí hodnoty, přepíše config.json
DASHBOARD_DROP = ("id", "fetchedAt", "ageDays", "source", "thumbUrl")  # stránka je nečte; zůstávají v plné sadě
DASHBOARD_TITLE = 70
DASHBOARD_QUOTE_DAYS = 30  # ukázky komentářů jen u novějších příspěvků, aby výřez nepřerostl limit
REACTIONS = ("rLove", "rCare", "rHaha", "rWow", "rSad", "rAngry")
HASHTAG = re.compile(r"#(\w+)")


def is_placeholder(v):
    return v is None or not str(v).strip() or "DOPLNIT" in str(v).upper()


def read_json(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json_atomic(path, data):
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def num(v, integer=False):
    """Číslo z odpovědi API; chybějící nebo neplatná hodnota je None (N/A), ne 0."""
    if v is None or isinstance(v, bool) or v == "":
        return None
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    if x != x or x in (float("inf"), float("-inf")):
        return None
    return int(round(x)) if integer else x


def dig(obj, path):
    """Hodnota na tečkové cestě („analytics.reachCount“), jinak None."""
    for part in path.split("."):
        if isinstance(obj, dict) and part in obj:
            obj = obj[part]
        elif isinstance(obj, list) and part.isdigit() and int(part) < len(obj):
            obj = obj[int(part)]
        else:
            return None
    return obj


def first(obj, paths):
    for p in paths or []:
        v = dig(obj, p)
        if v is not None:
            return v
    return None


def day_of(ts):
    return str(ts)[:10] if ts else None


def parse_ts(ts):
    try:
        d = datetime.fromisoformat(str(ts).replace("Z", "+00:00").replace("+0000", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def tags_of(text, table):
    """Hodnota podle prvního štítku z tabulky, který se v textu vyskytuje (bez ohledu na velikost písmen)."""
    low = (text or "").lower()
    for tag, value in (table or {}).items():
        if not is_placeholder(tag) and re.search(r"(?<![\w#])" + re.escape(tag.lower()) + r"(?!\w)", low):
            return value
    return None


# ---------- vlastní konektory (ověřený tvar) ----------

def from_connector(rows, platform, er_basis, source):
    """Řádky youtube_fetch.py / ig_discovery.py rozdělí na vlastní účty a konkurenci."""
    accounts, competitors = [], []
    for r in rows or []:
        er = r.get("er") if platform == "YouTube" else r.get("erFollowers")
        common = {
            "platform": platform, "followers": num(r.get("followers"), True), "growth30": num(r.get("growth30")),
            "growth30Baseline": r.get("growth30Baseline"), "growth30Days": num(r.get("growth30Days"), True),
            "er": num(er), "erBasis": er_basis, "fetchedAt": r.get("fetchedAt"), "stale": bool(r.get("stale")), "source": source,
        }
        if r.get("own"):
            posts30 = r.get("videos30") if platform == "YouTube" else r.get("posts30")
            accounts.append({"radio": r["brand"], "status": "connected", **common, "posts30": num(posts30, True),
                             "complete": r.get("complete", True) is not False})
        else:
            competitors.append({"brand": r["brand"], **common, "postsWeek": num(r.get("postsWeek")), "complete": r.get("complete", True) is not False})
    return accounts, competitors


# ---------- Ayrshare (tvar podle mapy, dokud není ověřený) ----------

def as_list(data, keys):
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for k in keys or []:
            if isinstance(data.get(k), list):
                return data[k]
    return []


def from_ayrshare(raw_dir, mapa, config, run_at, problems):
    """Příspěvky a účty z Ayrshare. Každé pole se hledá podle seznamu cest v mapě; co se nenajde, je null."""
    profiles = {k: v for k, v in (config.get("ayrshareProfily") or {}).items() if not is_placeholder(k) and not is_placeholder(v)}
    content, accounts = [], []
    hist_map, post_map, acc_map = mapa.get("history", {}), mapa.get("post", {}), mapa.get("account", {})
    labels = config.get("stitky") or {}
    for path in sorted(glob.glob(os.path.join(raw_dir, "ayrshare_posts_*.json"))):
        prof = os.path.basename(path)[len("ayrshare_posts_"):-5]
        radio = profiles.get(prof)
        if not radio:
            problems.append({"zdroj": "ayrshare", "problem": f"profil „{prof}“ není v config.json → ayrshareProfily, příspěvky vynechány"})
            continue
        posts = as_list(read_json(path, []), hist_map.get("listKeys"))
        analytics = {}
        for resp in as_list(read_json(os.path.join(raw_dir, f"ayrshare_analytics_{prof}.json"), []), mapa.get("analyticsListKeys")):
            aid = first(resp, hist_map.get("id"))
            if aid is not None:
                analytics[str(aid)] = resp
        for p in posts:
            aid = first(p, hist_map.get("id"))
            published = first(p, hist_map.get("published"))
            title = first(p, hist_map.get("title"))
            resp = analytics.get(str(aid), {})
            for pid in first(p, hist_map.get("platformIds")) or []:
                plat = PLAT_NAME.get(str(dig(pid, hist_map.get("platformKey", "platform")) or "").lower())
                pm = post_map.get(plat.lower() if plat else "", None)
                if not plat or pm is None:
                    continue
                block = resp.get(plat.lower()) if isinstance(resp, dict) else None
                block = block if isinstance(block, dict) else {}
                metric = lambda m, integer=True: num(first(block, pm.get(m)), integer)
                mt = pm.get("mediaType") or {}
                raw_mt = first(block, mt.get("paths")) or first(p, mt.get("historyPaths"))
                media = (mt.get("values") or {}).get(str(raw_mt)) if raw_mt is not None else None
                media = media or mt.get("default")
                paid = first(block, pm.get("paid"))
                paid = paid if isinstance(paid, bool) else None
                pub_ts, fetched = parse_ts(published), run_at
                content.append({
                    "id": f"{plat.lower()}-{dig(pid, hist_map.get('nativeIdKey', 'id')) or aid}",
                    "radio": radio, "platform": plat, "mediaType": media,
                    "goal": tags_of(title, labels.get("goal")), "format": tags_of(title, labels.get("format")),
                    "published": day_of(published), "title": (title or "")[:200] or None,
                    "reach": metric("reach") if plat in REACH_PLATFORMS else None,
                    "views": metric("views"), "likes": metric("likes"), "comments": metric("comments"),
                    "shares": metric("shares"), "saves": metric("saves"), "linkClicks": metric("linkClicks"),
                    "durationS": metric("durationS", False), "paid": paid,
                    **{k: metric(k) for k in REACTIONS},
                    "ageHours": round((fetched - pub_ts).total_seconds() / 3600, 1) if pub_ts else None,
                    "fetchedAt": fetched.isoformat(timespec="seconds"), "source": "ayrshare",
                })
    for path in sorted(glob.glob(os.path.join(raw_dir, "ayrshare_accounts_*.json"))):
        prof = os.path.basename(path)[len("ayrshare_accounts_"):-5]
        radio = profiles.get(prof)
        if not radio:
            problems.append({"zdroj": "ayrshare", "problem": f"profil „{prof}“ není v config.json → ayrshareProfily, účty vynechány"})
            continue
        resp = read_json(path, {}) or {}
        for key, am in acc_map.items():
            block = resp.get(key) if isinstance(resp, dict) else None
            if not isinstance(block, dict):
                continue
            accounts.append({"radio": radio, "platform": PLAT_NAME[key], "status": "connected",
                             "followers": num(first(block, am.get("followers")), True),
                             "fetchedAt": run_at.isoformat(timespec="seconds"), "stale": False, "source": "ayrshare"})
    return content, accounts


def account_rates(accounts, content, run_at):
    """U účtů z Ayrshare a archivu doplní příspěvky a míru interakce za 30 dní z příspěvků (jen se známými interakcemi)."""
    since = (run_at - timedelta(days=30)).date().isoformat()
    until = run_at.date().isoformat()
    for a in accounts:
        if a.get("source") not in ("ayrshare", "archiv"):
            continue
        rows = [c for c in content if c["radio"] == a["radio"] and c["platform"] == a["platform"]
                and since <= (c["published"] or "") <= until]
        a["posts30"] = len(rows)
        den_key = "reach" if a["platform"] in REACH_PLATFORMS else "views"
        components = ("likes", "comments", "shares", "saves")
        rated = [c for c in rows if num(c.get(den_key)) is not None and num(c.get(den_key)) > 0
                 and any(c.get(k) is not None for k in components)
                 and all(c.get(k) is None or (num(c[k]) is not None and num(c[k]) >= 0) for k in components)]
        den = sum(num(c[den_key]) for c in rated)
        inter = sum(sum(num(c.get(k)) or 0 for k in components) for c in rated)
        a["er"], a["erBasis"] = (round(inter / den, 4), den_key) if den else (None, None)
    return accounts


# ---------- historie sledujících ----------

def build_weekly(csv_path, stations, weeks=52):
    """Jeden řádek na stanici a týden (označený pondělím): součet sledujících za sítě k poslednímu dni týdne.

    Síť, která v týdnu nemá snímek, se počítá posledním známým stavem; před prvním snímkem se nepočítá.
    """
    if not os.path.exists(csv_path):
        return []
    last = {}  # (radio, platform, monday) -> (datum, followers)
    with open(csv_path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            radio, d, fol = r.get("radio"), r.get("datum"), num(r.get("followers"), True)
            if radio not in stations or fol is None:
                continue
            try:
                day = date.fromisoformat(d)
            except (TypeError, ValueError):
                continue
            k = (radio, r.get("platform"), (day - timedelta(days=day.weekday())).isoformat())
            if k not in last or last[k][0] < d:
                last[k] = (d, fol)
    mondays = sorted({k[2] for k in last})
    retained = set(mondays[-weeks:]) if weeks > 0 else set()
    out = []
    for radio in sorted({k[0] for k in last}):
        plats, carry = sorted({k[1] for k in last if k[0] == radio}), {}
        for m in mondays:
            for p in plats:
                if (radio, p, m) in last:
                    carry[p] = last[(radio, p, m)][1]
            if carry and m in retained:
                out.append({"radio": radio, "week": m, "followers": sum(carry.values())})
    return out


# ---------- kontrola ----------

def merge_content(*groups):
    """Příspěvky ze všech zdrojů; stejné id se počítá jednou, platí novější měření."""
    best = {}
    for rows in groups:
        for r in rows:
            prev = best.get(r["id"])
            if prev is None or str(r.get("fetchedAt") or "") > str(prev.get("fetchedAt") or ""):
                best[r["id"]] = r
    return sorted(best.values(), key=lambda r: (r.get("published") or "", r["id"]))


def apply_mood(content, history):
    """Doplní k příspěvkům počty známek a nejvýš dvě ukázky (negativní a pozitivní). Vrací přehled pro kontrolu."""
    by_post = {}
    for c in (history or {}).values():
        by_post.setdefault(c.get("post"), []).append(c)
    total = sum(len(v) for v in by_post.values())
    posts = 0
    for r in content:
        rated = by_post.pop(r["id"], None)
        if not rated:
            continue
        posts += 1
        count = lambda s: sum(1 for c in rated if c.get("s") == s)
        ordered = sorted(rated, key=lambda c: (-len(c.get("q") or ""), c.get("q") or ""))
        quotes = [{"s": s, "t": c["q"]} for s in (-1, 1) for c in [next((x for x in ordered if x.get("s") == s and x.get("q")), None)] if c]
        r.update({"cPos": count(1), "cNeu": count(0), "cNeg": count(-1), "quotes": quotes or None})
    return {"komentaru": total, "prispevku": posts, "bezPrispevku": sum(len(v) for v in by_post.values())}


def without_denominator(content):
    """Kolik příspěvků na síti nemá dosah ani zhlédnutí: počítají se do počtu a interakcí, ne do měr."""
    out = {}
    for c in content:
        if c.get("reach") is None and c.get("views") is None:
            out[c["platform"]] = out.get(c["platform"], 0) + 1
    return dict(sorted(out.items()))


def hashtags(text):
    """Hashtagy z celého textu příspěvku, malými písmeny, bez opakování; ve výřezu se text zkracuje, proto se berou předem."""
    out = []
    for t in HASHTAG.findall(text or ""):
        t = t.lower()
        if t not in out and not t.isdigit():
            out.append(t)
    return out or None


def dashboard_cut(sets, run_date, days, max_kb):
    """Výřez sad pro dashboard: příspěvky publikované za posledních `days` dní (počítáno od data běhu),
    u všech řádků bez polí s null (stránka chybějící pole čte jako N/A); u příspěvků navíc bez polí,
    která stránka nečte, s názvem zkráceným na DASHBOARD_TITLE znaků a s hashtagy z celého textu (`tags`). Vrací {sada: text JSON} a přehled."""
    since = (date.fromisoformat(run_date) - timedelta(days=days)).isoformat()
    quotes_since = (date.fromisoformat(run_date) - timedelta(days=DASHBOARD_QUOTE_DAYS)).isoformat()
    files, summary, too_big = {}, {}, []
    for name in SETS:
        rows = sets[name]
        if name == "content":
            rows = [{**{k: v for k, v in r.items() if k not in DASHBOARD_DROP}, "title": (r.get("title") or "")[:DASHBOARD_TITLE] or None,
                     "tags": hashtags(r.get("title")),
                     "quotes": r.get("quotes") if (r.get("published") or "") >= quotes_since else None}
                    for r in rows if (r.get("published") or "") >= since]
        if not rows:
            continue
        text = json.dumps([{k: v for k, v in r.items() if v is not None} for r in rows], ensure_ascii=False, separators=(",", ":"))
        kb = round(len(text.encode("utf-8")) / 1024)
        files[name] = text
        summary[name] = {"radku": len(rows), "kB": kb}
        if kb > max_kb:
            too_big.append(f"{name} {kb} kB")
    return files, {"odData": since, "dni": days, "maxKB": max_kb, "sady": summary}, too_big


def coverage(content):
    cov = {}
    for c in content:
        cell = cov.setdefault(c["platform"], {}).setdefault(c.get("mediaType") or "neznámý", {"n": 0, **{m: 0 for m in COVERAGE_METRICS}})
        cell["n"] += 1
        for m in COVERAGE_METRICS:
            cell[m] += c.get(m) is not None
    return {p: {mt: {"n": v["n"], **{m: round(v[m] / v["n"], 3) for m in COVERAGE_METRICS}} for mt, v in mts.items()} for p, mts in cov.items()}


def suspicious_zeros(content):
    """Nuly, které můžou být chybějící hodnota: nulový jmenovatel, nebo metrika nulová u celé sítě."""
    out = [{"id": c["id"], "pole": f, "problem": "nulový jmenovatel, ověř, že nejde o chybějící hodnotu"}
           for c in content for f in ("reach", "views") if c.get(f) == 0]
    for plat in sorted({c["platform"] for c in content}):
        rows = [c for c in content if c["platform"] == plat]
        for m in ("reach", "views", "likes", "comments"):
            vals = [c.get(m) for c in rows if c.get(m) is not None]
            if len(vals) >= 5 and not any(vals):
                out.append({"id": None, "pole": m, "problem": f"{plat}: {m} je nulové u všech {len(vals)} příspěvků"})
    return out


def source_rows(groups, run_at, fresh_days):
    out = []
    for sid, label, phase, covers, rows in groups:
        if rows is None:
            continue
        stamps = [parse_ts(r.get("fetchedAt")) for r in rows]
        fresh = [s is not None and not r.get("stale") and timedelta(0) <= run_at - s <= timedelta(days=fresh_days)
                 for r, s in zip(rows, stamps)]
        complete = all(r.get("complete") is not False for r in rows)
        if not rows:
            status, note = "error", "zdroj nic nevrátil"
        elif not any(fresh):
            status, note = "stale", "žádný řádek nemá čerstvé platné měření"
        elif not all(fresh) or not complete:
            status, note = "partial", "část účtů je stará nebo neúplná"
        else:
            status, note = "connected", None
        # A partial/current mix does not establish a complete source snapshot.
        last_complete = (min(stamps).date().isoformat()
                         if stamps and all(stamps) and all(s <= run_at for s in stamps)
                         and complete and status != "partial" else None)
        out.append({"id": sid, "label": label, "phase": phase, "status": status, "real": True,
                    "lastComplete": last_complete, "covers": covers, **({"note": note} if note else {})})
    return out


def normalize(root, run_date, run_at=None, config=None, mapa=None):
    """Celý převod a kontrola jednoho běhu; config a mapa jdou předat (testy), jinak se čtou z pipeline/."""
    run_at = run_at or datetime.combine(date.fromisoformat(run_date), datetime.min.time(), timezone.utc).replace(hour=6)
    raw_dir = os.path.join(root, "data", "raw", run_date)
    config = config if config is not None else read_json(os.path.join(HERE, "config.json"), {}) or {}
    mapa = mapa if mapa is not None else read_json(os.path.join(HERE, "ayrshare_mapa.json"), {}) or {}
    fresh_days = config.get("cerstvostDni", 2)
    problems, blockers = [], []

    yt_rows, ig_rows = read_json(os.path.join(raw_dir, "youtube.json")), read_json(os.path.join(raw_dir, "instagram.json"))
    yt_acc, yt_comp = from_connector(yt_rows, "YouTube", "views", "youtube")
    ig_acc, ig_comp = from_connector(ig_rows, "Instagram", "followers", "instagram")
    ay_content, ay_acc = from_ayrshare(raw_dir, mapa, config, run_at, problems)
    archiv = read_json(os.path.join(raw_dir, "archiv.json"))
    ar_content = (archiv or {}).get("content") or []
    problems += [{"zdroj": "archiv", **p} for p in (archiv or {}).get("problemy") or []]
    content = merge_content(ar_content, ay_content)
    mood = apply_mood(content, read_json(os.path.join(root, "data", "historie", "komentare.json")))
    ay_acc = account_rates(ay_acc, content, run_at)
    ar_acc = account_rates([dict(a) for a in (archiv or {}).get("accounts") or []], content, run_at)
    used_ayrshare = bool(ay_content or ay_acc)
    if used_ayrshare and not mapa.get("verified"):
        blockers.append("mapování polí Ayrshare není ověřené na skutečné odpovědi (pipeline/ayrshare_mapa.json)")

    # Vlastní účty: přednost mají ověřené konektory, pak Ayrshare, archiv doplní zbytek
    accounts, seen = [], set()
    for a in yt_acc + ig_acc + ay_acc + ar_acc:
        if (a["radio"], a["platform"]) not in seen:
            seen.add((a["radio"], a["platform"]))
            accounts.append(a)
    stations = {s for s in config.get("stanice") or [] if not is_placeholder(s)} | {a["radio"] for a in accounts}

    sets = {
        "content": content,
        "accounts": accounts,
        "competitors": yt_comp + ig_comp,
        "weekly": build_weekly(os.path.join(root, "data", "historie", "sledujici.csv"), stations),
    }
    ay_rows = ay_content + ay_acc if used_ayrshare else (None if not glob.glob(os.path.join(raw_dir, "ayrshare_*.json")) else [])
    sets["sources"] = source_rows([
        ("ayrshare", "Vlastní účty (Ayrshare)", 1, "příspěvky, dosah, zhlédnutí, interakce, sledující", ay_rows),
        ("youtube", "YouTube Data API", 1, "odběratelé, videa, zhlédnutí, interakce (vlastní i konkurence)", yt_rows),
        ("instagram", "Instagram Business Discovery", 2, "sledující a příspěvky konkurence", ig_rows),
        ("archiv", "Archiv příspěvků (xlsx)", 1, "příspěvky Facebook, Instagram, YouTube", None if archiv is None else ar_content),
    ], run_at, fresh_days)

    schema_problems = [p for name in SETS for p in schema.validate(name, sets[name])]
    if schema_problems:
        blockers.append(f"{len(schema_problems)} problémů se schématem")
    if not any(s["status"] in ("connected", "partial") for s in sets["sources"]):
        blockers.append("žádný čerstvý zdroj")

    cut, cut_summary, too_big = dashboard_cut(sets, run_date, config.get("dashboardDni", DASHBOARD_DAYS), config.get("dashboardMaxKB", DASHBOARD_MAX_KB))
    if too_big:
        blockers.append("výřez pro dashboard je větší než limit: " + ", ".join(too_big))

    out_dir = os.path.join(root, "data", "clean", run_date)
    os.makedirs(out_dir, exist_ok=True)
    if cut:
        os.makedirs(os.path.join(out_dir, "dashboard"), exist_ok=True)
    written, kept = {}, []
    for name in SETS:
        path = os.path.join(out_dir, f"{name}.json")
        if sets[name]:
            write_json_atomic(path, sets[name])
            written[name] = len(sets[name])
        elif os.path.exists(path):
            # Prázdný opakovaný běh může být jen výpadek zdroje: dřívější soubor zůstane, ale běh není „připraveno“
            # a výřez pro dashboard se o tuto sadu zkrátí, aby se stará data nevydávala za nová.
            kept.append(name)
    if kept:
        blockers.append("opakovaný běh nedal data pro: " + ", ".join(kept) + "; v data/clean zůstaly soubory z dřívějšího běhu")
    for name in SETS:
        path = os.path.join(out_dir, "dashboard", f"{name}.json")
        if name in cut:
            tmp = f"{path}.tmp-{os.getpid()}"
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(cut[name])
            os.replace(tmp, path)
        elif os.path.exists(path):
            os.remove(path)  # starý výřez by se jinak nahrál s novými daty
    report = {
        "datum": run_date, "at": run_at.isoformat(timespec="seconds"),
        "verdikt": "připraveno" if not blockers else "blokováno: " + "; ".join(blockers),
        "sady": written, "ponechano": kept, "dashboard": cut_summary, "zdroje": sets["sources"], "coverage": coverage(content),
        "bezJmenovatele": without_denominator(content), "podezreleNuly": suspicious_zeros(content), "nalada": mood, "problemy": problems + schema_problems,
        "ayrshareMapaOverena": bool(mapa.get("verified")),
    }
    write_json_atomic(os.path.join(out_dir, "kontrola.json"), report)
    return report


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    root = sys.argv[sys.argv.index("--root") + 1] if "--root" in sys.argv else os.path.dirname(HERE)
    args = [a for a in args if a != root]
    run_date = args[0] if args else date.today().isoformat()
    rep = normalize(root, run_date, datetime.now(timezone.utc) if not args else None)
    print(f"Datum {run_date}: {rep['verdikt']}")
    for name, n in rep["sady"].items():
        print(f"  {name:<12} {n:>6} řádků")
    d = rep["dashboard"]
    print(f"  výřez pro dashboard (od {d['odData']}): " + ", ".join(f"{k} {v['radku']} řádků / {v['kB']} kB" for k, v in d["sady"].items()))
    for s in rep["zdroje"]:
        print(f"  zdroj {s['id']:<10} {s['status']:<10} {s['lastComplete'] or '–'}")
    if rep["problemy"]:
        print(f"  problémy: {len(rep['problemy'])} (viz kontrola.json)")
    sys.exit(0 if rep["verdikt"] == "připraveno" else 3)


if __name__ == "__main__":
    main()
