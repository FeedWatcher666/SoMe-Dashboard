"""Výpočet dynamiky a skóre trendu. Počítá se jen z příspěvků se scoring_allowed=1 a odděleně pro každý trh.
Co nejde spočítat, je None a do skóre nevstupuje. Metodika je v docs/METODIKA.md."""
import json
from datetime import timedelta
from statistics import median

from . import db

STAGES = ("unverified", "seed", "emerging", "breakout", "mainstream", "saturated", "declining")


def _posts(conn, trend_id, market):
    rows = conn.execute(
        """SELECT p.*, m.first_observed_at, m.last_observed_at, m.market_confidence, m.country FROM trend_posts t JOIN posts p ON p.id=t.post_id
           JOIN post_markets m ON m.post_id=p.id WHERE t.trend_id=? AND m.market=? AND p.scoring_allowed=1""", (trend_id, market)).fetchall()
    best = {}
    for r in rows:  # stejný příspěvek ve více zemích trhu se počítá jednou
        if r["id"] not in best or r["first_observed_at"] < best[r["id"]]["first_observed_at"]:
            best[r["id"]] = r
    return list(best.values())


def _when(p):
    return db.parse(p["published_at"]) or db.parse(p["first_observed_at"])


def _snaps(conn, post_id, until):
    return conn.execute("SELECT observed_at, views FROM snapshots WHERE post_id=? AND observed_at<=? ORDER BY observed_at", (post_id, db.utc(until))).fetchall()


def view_velocity(conn, posts, frm, to, days):
    """Přírůstek zhlédnutí za den ze skutečných snímků v okně; příspěvek s jedním snímkem se nepočítá. Bez dat None."""
    total, used = 0, 0
    for p in posts:
        s = [x for x in _snaps(conn, p["id"], to) if x["views"] is not None and db.parse(x["observed_at"]) > frm]
        if len(s) >= 2:
            total += max(0, s[-1]["views"] - s[0]["views"])
            used += 1
    return total / days if used else None


def post_ratio(conn, p, as_of, cfg):
    """Poměr příspěvku k mediánu stejně starých příspěvků téhož autora, bez stropu. Vrací (poměr, počet srovnání); bez dost dlouhé historie (None, n)."""
    s = [x for x in _snaps(conn, p["id"], as_of) if x["views"] is not None]
    when = _when(p)
    if not s or not when:
        return None, 0
    age = (as_of - when).total_seconds()
    base = []
    for o in conn.execute("SELECT id, published_at FROM posts WHERE creator_key=? AND id<>? AND scoring_allowed=1", (p["creator_key"], p["id"])).fetchall():
        ow = db.parse(o["published_at"])
        os_ = [x for x in _snaps(conn, o["id"], as_of) if x["views"] is not None]
        if ow and os_ and age > 0 and 0.5 <= (as_of - ow).total_seconds() / age <= 2:
            base.append(os_[-1]["views"])
    if len(base) < cfg["min_baseline_posts"] or median(base) <= 0:
        return None, len(base)
    return s[-1]["views"] / median(base), len(base)


def outlier(conn, posts, as_of, cfg):
    """Medián poměrů příspěvků, se stropem. Bez dost dlouhé historie None."""
    ratios = [min(cfg["outlier_cap"], x) for x in (post_ratio(conn, p, as_of, cfg)[0] for p in posts) if x is not None]
    return median(ratios) if ratios else None


def outlier_posts(conn, market, days, as_of, cfg):
    """Jednotlivá videa trhu výrazně nad normálem autora, od nejvyššího poměru. Jen data se scoring_allowed=1."""
    frm, out = as_of - timedelta(days=days), []
    rows = conn.execute("""SELECT p.*, MIN(m.first_observed_at) first_observed_at, m.market_confidence, m.country, c.name creator, t.name trend
                           FROM posts p JOIN post_markets m ON m.post_id=p.id JOIN creators c ON c.key=p.creator_key
                           LEFT JOIN trend_posts tp ON tp.post_id=p.id LEFT JOIN trends t ON t.id=tp.trend_id
                           WHERE m.market=? AND p.scoring_allowed=1 GROUP BY p.id""", (market,)).fetchall()
    for p in rows:
        when = _when(p)
        if not (when and frm < when <= as_of):
            continue
        ratio, base = post_ratio(conn, p, as_of, cfg)
        if ratio is None or ratio < cfg["outlier_min_ratio"]:
            continue
        views = [x["views"] for x in _snaps(conn, p["id"], as_of) if x["views"] is not None][-1]
        hours = (as_of - when).total_seconds() / 3600
        out.append({"market": market, "url": p["canonical_url"], "platform": p["platform"], "title": (p["title"] or "")[:120], "creator": p["creator"], "trend": p["trend"],
                    "published": p["published_at"], "ageDays": round(hours / 24, 1), "views": views, "ratio": round(ratio, 1), "baseline": base,
                    "viewsPerHour": round(views / hours) if hours > 0 else None, "origin": p["origin_type"]})
    return sorted(out, key=lambda x: x["ratio"], reverse=True)


def daily_series(posts, frm, as_of):
    """Nové příspěvky po dnech. Začíná prvním doloženým příspěvkem, období před ním se nekreslí."""
    when = [w for w in map(_when, posts) if w and w <= as_of]
    if not when:
        return []
    day, last, counts = max(frm.date(), min(when).date()), as_of.date(), {}
    for w in when:
        if w > frm:
            counts[w.date()] = counts.get(w.date(), 0) + 1
    out = []
    while day <= last:
        out.append([day.isoformat(), counts.get(day, 0)])
        day += timedelta(days=1)
    return out


def confidence_label(value, cfg):
    if value is None:
        return None
    return "high" if value >= cfg["confidence_high"] else "medium" if value >= cfg["confidence_medium"] else "low"


def diversity(conn, posts, as_of):
    """Efektivní počet autorů (1 ÷ součet čtverců podílů): obří autor ho stlačí k jedné. Podíly podle zhlédnutí, když je mají všichni."""
    weights, known = {}, True
    for p in posts:
        s = [x for x in _snaps(conn, p["id"], as_of) if x["views"] is not None]
        known = known and bool(s)
        weights.setdefault(p["creator_key"], []).append(s[-1]["views"] if s else 1)
    vals = [sum(v) if known else len(v) for v in weights.values()]
    tot = sum(vals)
    if not tot:
        return float(len(vals)), (1 / len(vals) if vals else 0)
    shares = [v / tot for v in vals]
    return 1 / sum(s * s for s in shares), max(shares)


def degraded_runs(conn, source_ids, frm, to):
    marks = ",".join("?" * len(source_ids)) or "''"
    return conn.execute(f"SELECT COUNT(*) c FROM source_runs WHERE status<>'ok' AND source_id IN ({marks}) AND started_at>? AND started_at<=?",
                        (*source_ids, db.utc(frm), db.utc(to))).fetchone()["c"]


def confidence(conn, posts, creators, as_of):
    n = len(posts)
    snaps = [len(_snaps(conn, p["id"], as_of)) for p in posts]
    with_views = sum(1 for p in posts if any(x["views"] is not None for x in _snaps(conn, p["id"], as_of)))
    geo = [p["market_confidence"] for p in posts if p["market_confidence"] is not None]
    observations = [db.parse(x["observed_at"]) for p in posts for x in _snaps(conn, p["id"], as_of)]
    observations += [db.parse(p["last_observed_at"]) if db.parse(p["last_observed_at"]) <= as_of
                     else db.parse(p["first_observed_at"]) for p in posts]
    last = max((x for x in observations if x and x <= as_of), default=None)
    age = (as_of - last).days if last else 30
    parts = {"autori": min(1, creators / 5), "pozorovani": min(1, (sum(snaps) / n) / 3), "metriky": with_views / n,
             "geografie": sum(geo) / len(geo) if geo else 0, "cerstvost": max(0, 1 - max(0, age - 7) / 23), "overeno": sum(p["verified"] for p in posts) / n}
    return round(100 * sum(parts.values()) / len(parts), 1), parts


def _sat(x, k):
    return x / (x + k) if x is not None and x >= 0 else None


def stage_of(s, cfg):
    t = cfg["stage"]
    if s["status"] != "scored":
        return "unverified"
    c, v, vp = s["creators"], s["velocity"], s["velocity_prev"]
    if vp and v < 0.5 * vp and "pokles_pokryti" not in s["flags"]:
        return "saturated" if c >= t["breakout_creators"] else "declining"
    if c >= t["mainstream_creators"] and s["platforms"] >= t["mainstream_platforms"]:
        return "mainstream"
    if c >= t["breakout_creators"]:
        return "breakout"
    return "emerging" if c >= t["seed_creators"] else "seed"


def measure(conn, trend, market, days, as_of, cfg):
    """Surová měření jednoho trendu v jednom trhu; None, když v trhu nejsou žádné příspěvky."""
    posts = _posts(conn, trend["id"], market)
    if not posts:
        return None
    w = timedelta(days=days)
    frm, prv = as_of - w, as_of - 2 * w
    known = [p for p in posts if db.parse(p["first_observed_at"]) <= as_of]
    cur = [p for p in known if _when(p) and frm < _when(p) <= as_of]
    prev = [p for p in known if _when(p) and prv < _when(p) <= frm]
    if not known:
        return None
    base = {"trend_id": trend["id"], "key": trend["key"], "name": trend["name"], "kind": trend["kind"], "market": market, "days": days,
            "first_observed": min(p["first_observed_at"] for p in known), "volume": len(cur), "posts_all": len(known), "status": "insufficient_data",
            "creators": len({p["creator_key"] for p in cur}), "emergence": None, "confidence": None, "velocity": len(cur) / days, "velocity_prev": len(prev) / days,
            "view_velocity": None, "acceleration": None, "effective_creators": None, "outlier": None, "platforms": len({p["platform"] for p in cur}),
            "flags": [], "countries": sorted({p["country"] for p in known if p["country"]}), "cur": cur, "components": {},
            "series": daily_series(known, frm, as_of), "confidence_label": None, "origins": {}}
    for p in cur:
        base["origins"][p["origin_type"]] = base["origins"].get(p["origin_type"], 0) + 1
    if not cur:
        base["flags"].append("bez_prispevku_v_okne")
        return base
    eff, top = diversity(conn, cur, as_of)
    base.update(effective_creators=round(eff, 2), view_velocity=view_velocity(conn, cur, frm, as_of, days), outlier=outlier(conn, cur, as_of, cfg))
    if prev:
        base["acceleration"] = (base["velocity"] - base["velocity_prev"]) / base["velocity_prev"]
    else:
        base["flags"].append("bez_predchoziho_okna")
    if top > cfg["single_creator_share"]:
        base["flags"].append("jeden_autor")
    if len(cur) < cfg["min_posts"]:
        base["flags"].append("maly_vzorek")
    if sum(1 for p in cur if p["sponsored_status"] == "yes") * 2 >= len(cur):
        base["flags"].append("placeny_obsah")
    if degraded_runs(conn, sorted({p["source_id"] for p in cur + prev}), frm, as_of):
        base["flags"].append("pokles_pokryti")
    base["confidence"], base["confidence_parts"] = confidence(conn, cur, base["creators"], as_of)
    base["confidence_label"] = confidence_label(base["confidence"], cfg)
    return base


def _component_table(rows, cfg):
    """Hodnoty 0 až 1: pořadí v kohortě trhu a okna, u malé kohorty pevná křivka. None zůstává None."""
    raw = {
        # Jedna jednotka pro všechny trendy i počty měření: nové příspěvky/den.
        # Přírůstek views zůstává samostatná diagnostická metrika, ne náhradní jednotka.
        "momentum": (lambda r: r["velocity"], 1.0),
        "acceleration": (lambda r: None if r["acceleration"] is None else max(0, r["acceleration"]), 1.0),
        "creator_diversity": (lambda r: None if r["effective_creators"] is None else r["effective_creators"] - 1, 4.0),
        "performance_outlier": (lambda r: r["outlier"], 2.0),
        "cross_platform": (lambda r: r["platforms"] - 1 if r["platforms"] else None, 1.0),
    }
    for name, (get, k) in raw.items():
        vals = [v for v in (get(r) for r in rows) if v is not None]
        for r in rows:
            v = get(r)
            if v is None:
                r["components"][name] = None
            elif len(vals) >= cfg["cohort_min"] and name not in ("creator_diversity", "cross_platform"):
                r["components"][name] = sum(1 for x in vals if x <= v) / len(vals)
            else:
                r["components"][name] = _sat(v, k)
        for r in rows:
            r["components"].setdefault("novelty", None)  # sémantická novost přijde s kreativními klastry


def compute(conn, market, days, as_of, cfg):
    """Vrací řádky trendů trhu seřazené od nejvyššího skóre. Nic nezapisuje, takže jde použít i zpětně pro report."""
    rows = [m for t in conn.execute("SELECT * FROM trends ORDER BY id").fetchall() for m in [measure(conn, t, market, days, as_of, cfg)] if m]
    live = [r for r in rows if r["volume"] >= cfg["min_posts"]]
    _component_table(live, cfg)
    for r in live:
        have = {k: v for k, v in r["components"].items() if v is not None}
        weight = sum(cfg["weights"][k] for k in have)
        if "momentum" in have and "creator_diversity" in have and weight:
            r["emergence"] = round(100 * sum(cfg["weights"][k] * v for k, v in have.items()) / weight, 1)
            r["status"] = "scored"
    for r in rows:
        r["stage"] = stage_of(r, cfg)
    return sorted(rows, key=lambda r: (r["status"] == "scored", r["emergence"] or 0), reverse=True)


def detect(conn, market, days, as_of, cfg):
    """Spočítá trh a zapíše změny fáze do historie."""
    rows = compute(conn, market, days, as_of, cfg)
    with conn:
        for r in rows:
            last = conn.execute("SELECT stage FROM stage_history WHERE trend_id=? AND market=? ORDER BY at DESC LIMIT 1", (r["trend_id"], market)).fetchone()
            if not last or last["stage"] != r["stage"]:
                conn.execute("INSERT OR REPLACE INTO stage_history (trend_id, market, at, stage) VALUES (?,?,?,?)", (r["trend_id"], market, db.utc(as_of), r["stage"]))
    return rows


def _lag(first, second):
    """Rozestup prvních pozorování ve dnech; kladný znamená, že `second` přišel později."""
    if not first or not second:
        return None
    return round((db.parse(second["first_observed"]) - db.parse(first["first_observed"])).total_seconds() / 86400, 1)


def transfers(all_rows):
    """Porovná stejný trend mezi trhy. Chybějící příklady znamenají „nezachyceno ve vzorku“, ne že trend v trhu není."""
    by = {}
    for market, rows in all_rows.items():
        for r in rows:
            by.setdefault(r["key"], {})[market] = r
    out = []
    for key, seen in by.items():
        world = seen.get("WORLD")
        name = next(iter(seen.values()))["name"]
        for market in ("CZ", "SK"):
            local = seen.get(market)
            if not world and not local:
                continue
            if not world:
                status, note = "local_origin", "Ve světovém vzorku nedohledán předchůdce."
            elif not local:
                status, note = "potential_transfer", "Zatím nezachyceno v monitorovaném vzorku."
            else:
                status = "confirmed_local_spread" if local["creators"] >= 3 else "early_local_adoption"
                note = "Doložené místní příklady."
            lag = _lag(world, local)
            out.append({"key": key, "name": name, "market": market, "status": status, "note": note, "lagDays": lag, "peerLagDays": _lag(seen.get("SK" if market == "CZ" else "CZ"), local),
                        "worldFirst": world and world["first_observed"], "localFirst": local and local["first_observed"],
                        "worldScore": world and world["emergence"], "worldStage": world and world["stage"], "localCreators": local["creators"] if local else None})
    return sorted(out, key=lambda t: (t["worldScore"] or 0), reverse=True)


def public(r):
    """Řádek pro report a dashboard: bez vnitřních polí."""
    d = {k: r[k] for k in ("key", "name", "kind", "market", "days", "status", "stage", "emergence", "confidence", "volume", "creators", "effective_creators",
                           "velocity", "velocity_prev", "acceleration", "view_velocity", "outlier", "platforms", "first_observed", "flags", "countries", "series", "confidence_label", "origins")}
    d["velocity"], d["velocity_prev"] = round(d["velocity"], 3), round(d["velocity_prev"], 3)
    if d["acceleration"] is not None:
        d["acceleration"] = round(d["acceleration"], 3)
    d["examples"] = [{"url": p["canonical_url"], "platform": p["platform"], "title": (p["title"] or "")[:120], "published": p["published_at"]}
                     for p in sorted(r["cur"], key=lambda p: p["published_at"] or "", reverse=True)[:3]]
    d["analysis"] = {"visual": "NOT_AVAILABLE", "audio": "METADATA_ONLY"}
    return d


def dumps(x):
    return json.dumps(x, ensure_ascii=False, indent=1)
