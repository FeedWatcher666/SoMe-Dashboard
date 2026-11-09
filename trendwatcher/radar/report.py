"""Týdenní report a data pro dashboard. Report nikdy nedoplňuje položky do kvóty."""
import json
import os
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from . import db, scoring

PRAGUE = ZoneInfo("Europe/Prague")
LIMITS = {"WORLD": 10, "CZ": 5, "SK": 5}
WINDOWS = (3, 7, 30, 90)
OUTLIER_LIMIT = 100
COMPLEXITY_TXT = {"low": "nízká", "medium": "střední", "high": "vysoká"}
STATUS_TXT = {"potential_transfer": "možný přenos", "early_local_adoption": "první místní příklady", "confirmed_local_spread": "doložené místní šíření",
              "local_origin": "místní vznik"}


def week_bounds(week):
    """„2026-W45“ na (začátek pondělí, konec neděle) v pražském čase, převedeno do UTC. Řeší přelom měsíce i změnu času."""
    year, num = week.split("-W")
    monday = date.fromisocalendar(int(year), int(num), 1)
    start = datetime(monday.year, monday.month, monday.day, tzinfo=PRAGUE)
    nxt = monday + timedelta(days=7)
    end = datetime(nxt.year, nxt.month, nxt.day, tzinfo=PRAGUE)
    return start.astimezone(timezone.utc), end.astimezone(timezone.utc)


def last_closed_week(now):
    y, w, _ = (now.astimezone(PRAGUE).date() - timedelta(days=7)).isocalendar()
    return f"{y}-W{w:02d}"


def source_health(conn, now):
    out = []
    for s in db.config("sources")["sources"]:
        last = conn.execute("SELECT MAX(started_at) a FROM source_runs WHERE source_id=? AND status='ok' AND started_at<=?", (s["id"], db.utc(now))).fetchone()["a"]
        bad = conn.execute("SELECT status, note, started_at FROM source_runs WHERE source_id=? AND started_at<=? ORDER BY started_at DESC,id DESC LIMIT 1", (s["id"], db.utc(now))).fetchone()
        counts = {m: conn.execute("SELECT COUNT(DISTINCT p.id) c FROM posts p JOIN post_markets k ON k.post_id=p.id WHERE p.source_id=? AND k.market=? AND k.first_observed_at<=? AND (p.published_at IS NULL OR p.published_at<=?)",
                                  (s["id"], m, db.utc(now), db.utc(now))).fetchone()["c"] for m in db.MARKETS}
        state = s["status"]
        if s["id"] == "youtube" and not os.environ.get("YOUTUBE_API_KEY") and not last:
            state = "NOT_CONFIGURED"
        out.append({"id": s["id"], "label": s["label"], "platform": s["platform"], "status": state, "scoring": s["scoring"], "method": s["method"], "note": s["note"], "doc": s.get("doc") or None,
                    "lastOk": last, "lastRun": bad["status"] if bad else None, "lastNote": bad["note"] if bad else None, "records": counts})
    return out


def coverage(conn, market, as_of=None):
    as_of = db.utc(as_of)
    n = conn.execute("""SELECT COUNT(DISTINCT p.id) c FROM posts p JOIN post_markets k ON k.post_id=p.id WHERE k.market=? AND p.scoring_allowed=1
                        AND k.first_observed_at<=? AND (p.published_at IS NULL OR p.published_at<=?)""", (market, as_of, as_of)).fetchone()["c"]
    return {"market": market, "posts": n, "gap": n == 0, "countries": db.config("markets")["markets"][market]["countries"]}


def build(conn, week, cfg, demo=False):
    start, end = week_bounds(week)
    as_of = end - timedelta(seconds=1)
    rows = {m: scoring.compute(conn, m, 7, as_of, cfg) for m in db.MARKETS}
    picked = {m: [scoring.public(r) for r in rows[m] if r["status"] == "scored" and r["confidence"] >= cfg["report_min_confidence"] and r["cur"]][:LIMITS[m]]
              for m in db.MARKETS}
    empty = not any(picked.values())
    return {"week": week, "from": db.utc(start), "to": db.utc(end), "demo": demo, "status": "NO_VERIFIED_TRENDS" if empty else "OK",
            "reason": "V týdnu není trend s dost důkazy (skóre, důvěra a aspoň jeden zdrojový odkaz)." if empty else None,
            "markets": picked, "transfers": [t for t in scoring.transfers(rows) if t["worldScore"] is not None][:5],
            "coverage": [coverage(conn, m, as_of) for m in db.MARKETS], "sources": source_health(conn, as_of),
            "ideas": [c for c in cards(conn, rows) if c["radio_concept"] and any(t["key"] == c["key"] for v in picked.values() for t in v)]}


def card(t):
    a = f"{t['acceleration']:+.0%}" if t["acceleration"] is not None else "neznámé"
    lines = [f"### {t['name']}", f"- Fáze: {t['stage']} · skóre {t['emergence']} · důvěra {t['confidence']}",
             f"- Autorů: {t['creators']} · příspěvků: {t['volume']} · zrychlení: {a} · první pozorování: {t['first_observed'][:10]}"]
    if t["flags"]:
        lines.append("- Varování: " + ", ".join(t["flags"]))
    lines += [f"- {x['platform']}: {x['url']}" for x in t["examples"]]
    return "\n".join(lines)


def markdown(r):
    out = []
    if r["demo"]:
        out.append("> **SYNTHETIC DEMO: vymyšlená data, nejde o skutečné trendy.**\n")
    out.append(f"# SOCIAL TRENDS WEEKLY {r['week']}\n\nObdobí: {r['from'][:10]} až {r['to'][:10]}. Stav: {r['status']}.\n")
    if r["reason"]:
        out.append(r["reason"] + "\n")
    for market, title in (("WORLD", "WORLD"), ("CZ", "CZ"), ("SK", "SK")):
        out.append(f"## {title}\n")
        cov = next(c for c in r["coverage"] if c["market"] == market)
        items = r["markets"][market]
        out.append("\n\n".join(card(t) for t in items) if items else ("Mezera v pokrytí: v tomto trhu nejsou data." if cov["gap"] else "V týdnu nic s dost důkazy."))
        out.append("")
    out.append("## Přenos mezi trhy\n")
    out += [f"- {t['name']} → {t['market']}: {STATUS_TXT[t['status']]}. {t['note']}" for t in r["transfers"]] or ["Žádná doložená příležitost."]
    out.append("\n## Pokrytí a zdroje\n")
    out += [f"- {s['label']}: {s['status']}" for s in r["sources"]]
    out.append("\n## Nápady pro rádia\n")
    ideas = r.get("ideas") or []
    out += [f"### {c['name']}\n- Nápad: {c['radio_concept']}\n- Proč: {c['radio_why'] or 'neuvedeno'}\n- Náročnost: {COMPLEXITY_TXT.get(c['radio_complexity'], 'neuvedena')}\n- Před použitím ověřit práva.\n"
            for c in ideas] or ["Žádný nápad od redakce k trendům tohoto týdne.\n"]
    return "\n".join(out)


def write(root, r):
    """Zapíše data/trendwatcher/reports/<týden>.md a .json. Atomicky, poslední dobrý report se při chybě nepřepíše."""
    base = os.path.join(root, "data", "trendwatcher", "reports-demo" if r["demo"] else "reports", r["week"])
    db.write_atomic(base + ".json", json.dumps(r, ensure_ascii=False, indent=1))
    db.write_atomic(base + ".md", markdown(r))
    return base


def cards(conn, rows):
    """Karty trendů: rozbor od redaktora a první zachycení ve vzorku. Kontrola práv je povinná vždy, u každého nápadu."""
    first = {}
    for market, items in rows.items():
        for r in items:
            if r["key"] not in first or r["first_observed"] < first[r["key"]][0]:
                first[r["key"]] = (r["first_observed"], market)
    out = []
    for t in conn.execute("SELECT t.key, t.name, c.* FROM trends t LEFT JOIN trend_cards c ON c.trend_id=t.id ORDER BY t.id").fetchall():
        if t["key"] in first:
            d = dict(t)
            d.pop("trend_id")
            out.append({**d, "first_seen_market": first[t["key"]][1], "first_seen_at": first[t["key"]][0], "rights_check_required": True})
    return out


def watchlist(conn, market, as_of, cfg):
    """Autoři sledovaní v trhu a co o nich ve vzorku víme. Autor bez příspěvku zůstává v seznamu s nulou příspěvků ve vzorku."""
    out = []
    for w in conn.execute("SELECT * FROM watchlist WHERE market=? AND added_at<=? ORDER BY name", (market, db.utc(as_of))).fetchall():
        posts = conn.execute("""SELECT p.*, MIN(m.first_observed_at) first_observed_at FROM posts p JOIN post_markets m ON m.post_id=p.id
                                WHERE p.creator_key=? AND m.market=? AND p.scoring_allowed=1 AND m.first_observed_at<=?
                                AND (p.published_at IS NULL OR p.published_at<=?) GROUP BY p.id""", (w["creator_key"], market, db.utc(as_of), db.utc(as_of))).fetchall()
        ratios = [x for x in (scoring.post_ratio(conn, p, as_of, cfg)[0] for p in posts) if x is not None]
        out.append({"market": market, "name": w["name"], "platform": w["platform"], "url": w["profile_url"], "language": w["language"], "topic": w["topic"], "followers": w["followers"],
                    "marketConfidence": w["market_confidence"], "note": w["note"], "since": w["added_at"], "posts": len(posts), "lastPost": max((p["published_at"] or "" for p in posts), default="") or None,
                    "bestRatio": round(max(ratios), 1) if ratios else None})
    return out


def export(conn, as_of, cfg, demo=False):
    """Řádky datové sady `trendwatcher`: meta, trend (po oknech), card, outlier, creator, transfer, discovery a source."""
    rows = {m: scoring.compute(conn, m, 7, as_of, cfg) for m in db.MARKETS}
    out = [{"t": "meta", "at": db.utc(as_of), "demo": demo, "coverage": [coverage(conn, m, as_of) for m in db.MARKETS], "windows": list(WINDOWS)}]
    for days in WINDOWS:
        win = rows if days == 7 else {m: scoring.compute(conn, m, days, as_of, cfg) for m in db.MARKETS}
        out += [{"t": "trend", **scoring.public(r)} for m in db.MARKETS for r in win[m] if r["volume"]]
    wide = {m: scoring.compute(conn, m, WINDOWS[-1], as_of, cfg) for m in db.MARKETS}
    out += [{"t": "card", **c} for c in cards(conn, wide)]
    out += [{"t": "outlier", **x} for m in db.MARKETS for x in scoring.outlier_posts(conn, m, WINDOWS[-1], as_of, cfg)[:OUTLIER_LIMIT]]
    out += [{"t": "creator", **x} for m in db.MARKETS for x in watchlist(conn, m, as_of, cfg)]
    out += [{"t": "transfer", **x} for x in scoring.transfers(rows)]
    out += [{"t": "source", **s} for s in source_health(conn, as_of)]
    # YouTube: jen oficiální čísla u jednotlivých videí, bez součtů a bez skóre
    for r in conn.execute("""SELECT p.canonical_url url, p.title, c.name channel, k.market, k.country,
                               COALESCE((SELECT MAX(observed_at) FROM snapshots s WHERE s.post_id=p.id AND observed_at<=?), k.first_observed_at) at,
                               (SELECT views FROM snapshots s WHERE s.post_id=p.id AND observed_at<=? ORDER BY observed_at DESC LIMIT 1) views
                             FROM posts p JOIN post_markets k ON k.post_id=p.id JOIN creators c ON c.key=p.creator_key
                             WHERE p.source_id='youtube' AND k.first_observed_at<=?
                               AND (p.published_at IS NULL OR p.published_at<=?)
                             ORDER BY k.market, k.country, views DESC""", (db.utc(as_of),) * 4).fetchall():
        out.append({"t": "discovery", **dict(r)})
    return out
