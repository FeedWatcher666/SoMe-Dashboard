"""Ruční import CSV a JSON. Vadné řádky se vypíší a přeskočí, opakovaný import nic nezdvojí."""
import csv
import hashlib
import json
import os
import re
import sys
from urllib.parse import urlsplit, urlunsplit

from . import db, sablona

COLUMNS = ("trend", "url", "platform", "market", "creator")
KINDS = ("video_format", "narrative_mechanic", "hook_type", "audio_pattern", "editing_pattern", "visual_template", "meme",
         "interaction_mechanic", "creator_behavior", "platform_feature", "hashtag")
ORIGINS = ("original", "adaptation", "copy", "unknown")
COMPLEXITY = ("low", "medium", "high")
CARD_TEXT = ("hook", "structure", "visual_pattern", "audio_pattern", "interaction_mechanic", "coverage_notes", "radio_concept", "radio_why")


def canon_url(url):
    p = urlsplit(str(url).strip())
    if p.scheme not in ("http", "https") or not p.netloc:
        return None
    # Parametry sledování nesou jiné adresy téhož videa; u YouTube je ale id videa ve v=, proto se nechává
    query = "&".join(q for q in p.query.split("&") if q.startswith("v="))
    return urlunsplit(("https", p.netloc.lower().replace("www.", ""), p.path.rstrip("/"), query, ""))


def count(v):
    """Počet ze vstupu; prázdné je neznámé (None). Vrací (hodnota, chyba)."""
    t = str(v if v is not None else "").strip().replace(" ", "")
    if not t:
        return None, None
    return (int(t), None) if t.isdigit() else (None, f"není počet: {v!r}")


def slug(text):
    return re.sub(r"\s+", " ", str(text).strip()).casefold()


def _conf_errors(r):
    conf = str(r.get("market_confidence") if r.get("market_confidence") is not None else "").strip()
    if not conf:
        return []
    try:
        return [] if 0 <= float(conf) <= 1 else ["market_confidence mimo 0 až 1"]
    except ValueError:
        return ["market_confidence není číslo"]


def row_errors(r, platforms):
    errs = [f"chybí {c}" for c in COLUMNS if not str(r.get(c) or "").strip()]
    if str(r.get("url") or "").strip() and not canon_url(r["url"]):
        errs.append("neplatná adresa")
    if str(r.get("market") or "").strip() and r["market"].strip() not in db.MARKETS + ("UNKNOWN",):
        errs.append(f"neznámý trh {r['market']!r}")
    if str(r.get("platform") or "").strip() and r["platform"].strip() not in platforms:
        errs.append(f"neznámá síť {r['platform']!r}")
    if str(r.get("trend_kind") or "").strip() and r["trend_kind"].strip() not in KINDS:
        errs.append(f"neznámý typ trendu {r['trend_kind']!r}")
    for f in ("published_at", "observed_at"):
        if str(r.get(f) or "").strip() and not db.parse(r[f]):
            errs.append(f"nečitelné datum {f}")
    if str(r.get("origin_type") or "").strip() and r["origin_type"].strip() not in ORIGINS:
        errs.append(f"neznámý původ {r['origin_type']!r}")
    errs += _conf_errors(r)
    for f in ("sponsored", "verified"):
        value = str(r.get(f) or "").strip().lower()
        if value not in ("", "yes", "no", "unknown"):
            errs.append(f"{f} musí být yes, no nebo unknown")
    return errs + [e for f in ("views", "likes", "comments", "shares", "saves") for e in [count(r.get(f))[1]] if e]


def upsert_post(conn, r, source_id, scoring, now):
    """Zapíše příspěvek a jeho trh. Vrací id příspěvku."""
    url = canon_url(r["url"])
    pid = hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]
    if scoring:  # ruční záznam nahrazuje objevovací záznam téhož videa i s čísly z API, ta do skóre nesmí
        conn.execute("DELETE FROM posts WHERE id=? AND scoring_allowed=0", (pid,))
    before = conn.execute("SELECT * FROM posts WHERE id=?", (pid,)).fetchone()
    before_market = conn.execute("SELECT market_confidence FROM post_markets WHERE post_id=? AND market=? AND country=?",
                                 (pid, r["market"].strip(), (r.get("country") or "").strip().upper())).fetchone()
    platform, name = r["platform"].strip(), str(r["creator"]).strip()
    creator = slug(name)  # stejný název na dvou sítích se počítá jako jeden autor, opatrnější varianta pro nezávislé autory
    conn.execute("INSERT OR IGNORE INTO creators (key, platform, name) VALUES (?,?,?)", (creator, platform, name))
    published = db.parse(r.get("published_at"))
    conn.execute(
        """INSERT INTO posts (id, platform, canonical_url, creator_key, published_at, duration_seconds, title, hashtags, audio_id, source_id,
             scoring_allowed, sponsored_status, verified, created_at, updated_at, origin_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET title=COALESCE(excluded.title, title), updated_at=excluded.updated_at, verified=MAX(verified, excluded.verified),
             origin_type=CASE WHEN excluded.origin_type='unknown' THEN origin_type ELSE excluded.origin_type END""",
        (pid, platform, url, creator, db.utc(published) if published else None, r.get("duration_seconds"), (r.get("title") or "").strip() or None,
         (r.get("hashtags") or "").strip() or None, (r.get("audio_id") or "").strip() or None, source_id, 1 if scoring else 0,
         {"yes": "yes", "no": "no"}.get(str(r.get("sponsored") or "").strip().lower(), "unknown"),
         1 if str(r.get("verified") or "").strip().lower() == "yes" else 0, db.utc(now), db.utc(now), (r.get("origin_type") or "").strip() or "unknown"))
    observed = db.utc(db.parse(r.get("observed_at")) or now)
    conf = str(r.get("market_confidence") if r.get("market_confidence") is not None else "").strip()
    conn.execute(
        """INSERT INTO post_markets (post_id, market, country, market_confidence, first_observed_at, last_observed_at) VALUES (?,?,?,?,?,?)
           ON CONFLICT(post_id, market, country) DO UPDATE SET first_observed_at=MIN(first_observed_at, excluded.first_observed_at),
             last_observed_at=MAX(last_observed_at, excluded.last_observed_at),
             market_confidence=COALESCE(excluded.market_confidence, market_confidence)""",
        (pid, r["market"].strip(), (r.get("country") or "").strip().upper(), float(conf) if conf else None, observed, observed))
    if scoring and before:
        # Ruční reimport je oprava výslovně dodaných metadat. Prázdné hodnoty
        # nepřepisují známá data; metriky zůstávají časovanými snapshots.
        updates = {"creator_key": creator, "platform": platform}
        if published:
            updates["published_at"] = db.utc(published)
        for source, target in (("title", "title"), ("hashtags", "hashtags"), ("audio_id", "audio_id")):
            if str(r.get(source) or "").strip():
                updates[target] = str(r[source]).strip()
        for source, target in (("sponsored", "sponsored_status"), ("verified", "verified")):
            value = str(r.get(source) or "").strip().lower()
            if value in ("yes", "no"):
                updates[target] = (1 if value == "yes" else 0) if target == "verified" else value
        if r.get("origin_type") in ORIGINS and r["origin_type"] != "unknown":
            updates["origin_type"] = r["origin_type"]
        old = {k: before[k] for k, value in updates.items() if before[k] != value}
        new = {k: updates[k] for k in old}
        if updates:
            conn.execute("UPDATE posts SET " + ",".join(k + "=?" for k in updates) + " WHERE id=?", (*updates.values(), pid))
        if before_market and conf and before_market["market_confidence"] != float(conf):
            key = "market_confidence:" + r["market"].strip() + ":" + (r.get("country") or "").strip().upper()
            old[key], new[key] = before_market["market_confidence"], float(conf)
        if new:
            conn.execute("INSERT INTO post_corrections (post_id, corrected_at, before_json, after_json) VALUES (?,?,?,?)",
                         (pid, db.utc(now), json.dumps(old, ensure_ascii=False), json.dumps(new, ensure_ascii=False)))
    vals = [count(r.get(f))[0] for f in ("views", "likes", "comments", "shares", "saves")]
    if any(v is not None for v in vals):
        conn.execute("""INSERT INTO snapshots (post_id, observed_at, views, likes, comments, shares, saves, source_id) VALUES (?,?,?,?,?,?,?,?)
                        ON CONFLICT(post_id, observed_at) DO UPDATE SET
                          views=COALESCE(excluded.views, views), likes=COALESCE(excluded.likes, likes),
                          comments=COALESCE(excluded.comments, comments), shares=COALESCE(excluded.shares, shares),
                          saves=COALESCE(excluded.saves, saves), source_id=excluded.source_id""",
                     (pid, observed, *vals, source_id))
    return pid


def import_rows(conn, rows, now, platforms):
    """Vrací {"pridano", "chyby": [{radek, chyby}]}. Zápis běží v jedné transakci."""
    done, bad = 0, []
    with conn:
        for i, r in enumerate(rows, 2):
            i = r.get("_radek") or i  # z tabulky .xlsx skutečné číslo řádku
            errs = row_errors(r, platforms)
            if errs:
                bad.append({"radek": i, "chyby": errs})
                continue
            pid = upsert_post(conn, r, "manual", True, now)
            key = slug(r["trend"])
            kind = (r.get("trend_kind") or "").strip() or "video_format"
            conn.execute("INSERT OR IGNORE INTO trends (key, name, kind) VALUES (?,?,?)", (key, r["trend"].strip(), kind))
            tid = conn.execute("SELECT id FROM trends WHERE key=?", (key,)).fetchone()["id"]
            conn.execute("INSERT OR IGNORE INTO trend_posts (trend_id, post_id) VALUES (?,?)", (tid, pid))
            done += 1
        status = "ok" if not bad else "degraded"
        conn.execute("INSERT INTO source_runs (source_id, started_at, finished_at, status, records, note) VALUES ('manual',?,?,?,?,?)",
                     (db.utc(now), db.utc(now), status, done, f"{len(bad)} vadných řádků" if bad else None))
    return {"pridano": done, "chyby": bad}


def import_watchlist(conn, rows, now, platforms):
    """Watchlist autorů, zvlášť pro každý trh. Datum zařazení se při opakovaném importu nemění: sledování začíná tehdy, ne dřív."""
    done, bad = 0, []
    with conn:
        for i, r in enumerate(rows, 2):
            i = r.get("_radek") or i  # z tabulky .xlsx skutečné číslo řádku
            errs = [f"chybí {c}" for c in ("creator", "market", "platform") if not str(r.get(c) or "").strip()]
            market, platform, url = str(r.get("market") or "").strip(), str(r.get("platform") or "").strip(), str(r.get("profile_url") or "").strip()
            if market and market not in db.MARKETS:
                errs.append(f"neznámý trh {market!r}")
            if platform and platform not in platforms:
                errs.append(f"neznámá síť {platform!r}")
            if url and not canon_url(url):
                errs.append("neplatná adresa")
            followers, err = count(r.get("followers"))
            errs += ([err] if err else []) + _conf_errors(r)
            if errs:
                bad.append({"radek": i, "chyby": errs})
                continue
            conf = str(r.get("market_confidence") or "").strip()
            vals = (str(r["creator"]).strip(), platform, url or None, (r.get("language") or "").strip() or None, (r.get("topic") or "").strip() or None, followers,
                    float(conf) if conf else None, (r.get("note") or "").strip() or None)
            conn.execute("""INSERT INTO watchlist (creator_key, market, name, platform, profile_url, language, topic, followers, market_confidence, note, added_at)
                            VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(creator_key, market) DO UPDATE SET name=excluded.name, platform=excluded.platform,
                              profile_url=excluded.profile_url, language=excluded.language, topic=excluded.topic, followers=excluded.followers,
                              market_confidence=excluded.market_confidence, note=excluded.note""",
                         (slug(r["creator"]), market, *vals, db.utc(now)))
            done += 1
    return {"pridano": done, "chyby": bad}


def import_cards(conn, rows):
    """Kreativní rozbor a nápad pro rádia k existujícímu trendu. Vyplňuje redaktor, nic se neodvozuje."""
    done, bad = 0, []
    with conn:
        for i, r in enumerate(rows, 2):
            i = r.get("_radek") or i  # z tabulky .xlsx skutečné číslo řádku
            errs = []
            name = str(r.get("trend") or "").strip()
            t = conn.execute("SELECT id FROM trends WHERE key=?", (slug(name),)).fetchone() if name else None
            if not t:
                errs.append(f"neznámý trend {name!r}" if name else "chybí trend")
            origin, cx, ver = (str(r.get(k) or "").strip() for k in ("origin_market", "radio_complexity", "last_verified_at"))
            if origin and origin not in db.MARKETS:
                errs.append(f"neznámý trh {origin!r}")
            if cx and cx not in COMPLEXITY:
                errs.append(f"neznámá náročnost {cx!r}")
            if ver and not db.parse(ver):
                errs.append("nečitelné datum last_verified_at")
            if errs:
                bad.append({"radek": i, "chyby": errs})
                continue
            text = [str(r.get(k) or "").strip() or None for k in CARD_TEXT]
            conn.execute(f"""INSERT OR REPLACE INTO trend_cards (trend_id, {', '.join(CARD_TEXT)}, origin_market, last_verified_at, radio_complexity)
                             VALUES (?,{','.join('?' * len(CARD_TEXT))},?,?,?)""", (t["id"], *text, origin or None, db.utc(db.parse(ver)) if ver else None, cx or None))
            done += 1
    return {"pridano": done, "chyby": bad}


def read_file(path, kind="import"):
    """Řádky ze souboru CSV, JSON nebo z vyplňovací tabulky .xlsx (list podle druhu: import, cards, watchlist)."""
    if path.lower().endswith(".xlsx"):
        sys.path.insert(0, os.path.join(db.ROOT, "pipeline"))
        from xlsx import read_sheets  # noqa: E402
        title = sablona.SHEETS[kind][0]
        sheets = read_sheets(path, row_key="_radek")
        if title not in sheets:
            raise ValueError(f"tabulka nemá list {title!r}")
        return sablona.rows_from_sheet(sheets[title], kind)
    if path.lower().endswith(".json"):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))
