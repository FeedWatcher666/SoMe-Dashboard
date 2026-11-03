#!/usr/bin/env python3
"""Stáhne veřejná čísla YouTube kanálů ze seznamu v config.json a připraví je pro dashboard.

Použití:
  export YOUTUBE_API_KEY=...        # klíč z Google Cloud Console
  python3 youtube_fetch.py          # stáhne data podle config.json
  python3 youtube_fetch.py --selftest   # ověří výpočty bez klíče a bez internetu

Výstup:
  output/youtube.json               # řádky ve stejném tvaru jako dataset konkurence v dashboardu
  output/youtube.status.json        # stav běhu: ok / partial / error, chyby a které řádky jsou staré
  snapshots/YYYY-MM-DD.json         # denní snímek počtu odběratelů (z něj se počítá růst za 30 dní)

Videa se stránkují, dokud nepokryjí 30denní okno (nejvýš MAX_PAGES stránek po 50). Když strop nestačí,
řádek má "complete": false. Kanál, který se nepodaří stáhnout, si ponechá poslední dobrý řádek
s původním "fetchedAt" a "stale": true; výstup se zapisuje atomicky a při úplném selhání se nepřepíše.

Spotřeba kvóty: zhruba 3 jednotky na kanál a stránku videí (denní limit je 10 000).
"""
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

API = "https://www.googleapis.com/youtube/v3"
HERE = os.path.dirname(os.path.abspath(__file__))
WINDOW_DAYS = 30
# Růst za 30 dní se počítá jen ze snímku starého 30 ± GROWTH_TOLERANCE_DAYS dní, jinak je N/A.
GROWTH_TOLERANCE_DAYS = 3
MAX_PAGES = 10
RETRIES = 3


def get(path, params, key, opener=urllib.request.urlopen, sleep=time.sleep):
    """Jedno volání API. Výpadek sítě, časový limit, 429 a 5xx zkusí znovu (nejvýš RETRIES pokusů), pak RuntimeError."""
    url = f"{API}/{path}?" + urllib.parse.urlencode({**params, "key": key})
    for attempt in range(1, RETRIES + 1):
        try:
            with opener(url, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            try:
                msg = json.loads(body)["error"]["message"]
            except (ValueError, KeyError, TypeError):
                msg = body[:300]
            if (e.code == 429 or e.code >= 500) and attempt < RETRIES:
                sleep(2 ** attempt)
                continue
            raise RuntimeError(f"YouTube API {e.code}: {msg}") from None
        except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError) as e:
            if attempt < RETRIES:
                sleep(2 ** attempt)
                continue
            raise RuntimeError(f"YouTube API nedostupné po {RETRIES} pokusech: {getattr(e, 'reason', e)}") from None
        except ValueError as e:
            raise RuntimeError(f"YouTube API vrátilo neplatnou odpověď: {e}") from None


def write_json_atomic(path, data, **kw):
    """Zapíše JSON přes dočasný soubor a přejmenování, takže se nikdy nečte napůl zapsaný výstup."""
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, **kw)
    os.replace(tmp, path)


def find_channel(ref, key):
    """ref může být @handle, ID kanálu (UC…) nebo odkaz na kanál."""
    ref = ref.strip()
    if "youtube.com/" in ref:
        ref = ref.rstrip("/").split("youtube.com/")[1]
        if ref.startswith("channel/"):
            ref = ref.split("/")[1]
    parts = "snippet,statistics,contentDetails"
    if ref.startswith("UC") and len(ref) == 24:
        res = get("channels", {"part": parts, "id": ref}, key)
    else:
        res = get("channels", {"part": parts, "forHandle": ref if ref.startswith("@") else "@" + ref}, key)
    items = res.get("items") or []
    if not items:
        raise RuntimeError(f"Kanál „{ref}“ nebyl nalezen")
    return items[0]


def _int(v):
    """Počet z API; skrytý nebo chybějící údaj zůstane None, ne 0."""
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def videos_window(uploads_id, key, since=None, min_videos=10, max_pages=MAX_PAGES, get=get):
    """Videa od nejnovějšího, stránkovaně, dokud nepokryjí okno od `since` a aspoň `min_videos` videí.

    Vrací (videa, complete). complete = False, když strop stránek nestačil.
    """
    ids, token, complete = [], None, True
    for page in range(max_pages):
        params = {"part": "contentDetails", "playlistId": uploads_id, "maxResults": 50}
        if token:
            params["pageToken"] = token
        res = get("playlistItems", params, key)
        items = res.get("items", [])
        ids += [i["contentDetails"]["videoId"] for i in items]
        token = res.get("nextPageToken")
        last = items[-1]["contentDetails"].get("videoPublishedAt") if items else None
        covered = since is None or (last and datetime.fromisoformat(last.replace("Z", "+00:00")) < since)
        if not token or (covered and len(ids) >= min_videos):
            break
    else:
        complete = not token
    out = []
    for i in range(0, len(ids), 50):  # videos.list bere nejvýš 50 ID
        res = get("videos", {"part": "statistics,snippet", "id": ",".join(ids[i:i + 50])}, key)
        for v in res.get("items", []):
            s = v.get("statistics", {})
            out.append({
                "id": v["id"],
                "title": v["snippet"]["title"],
                "published": v["snippet"]["publishedAt"],
                "views": _int(s.get("viewCount")),
                "likes": _int(s.get("likeCount")),
                "comments": _int(s.get("commentCount")),
            })
    out.sort(key=lambda v: v["published"], reverse=True)
    return out, complete


def recent_videos(uploads_id, key, limit=50, get=get):
    """Posledních `limit` videí jako seznam (rozhraní pro youtube_comments.py)."""
    vids, _ = videos_window(uploads_id, key, since=None, min_videos=limit, max_pages=max(1, -(-limit // 50)), get=get)
    return vids[:limit]


def metrics(videos, now):
    """Příspěvky za týden a míra interakce za posledních 30 dní.

    Míra interakce = (lajky + komentáře) ÷ zhlédnutí, sečteno přes videa z okna.
    Když kanál za 30 dní nic nevydal, počítá se z posledních 10 videí, ať je s čím srovnávat.
    """
    since = now - timedelta(days=WINDOW_DAYS)
    window = [v for v in videos if datetime.fromisoformat(v["published"].replace("Z", "+00:00")) >= since]
    basis = window or videos[:10]
    # Do míry interakce jen videa se známými zhlédnutími a lajky (skryté lajky by ji stáhly k nule)
    rated = [v for v in basis if v.get("views") is not None and v.get("likes") is not None]
    views = sum(v["views"] for v in rated)
    er = (sum(v["likes"] + (v.get("comments") or 0) for v in rated) / views) if views else None
    return {
        "postsWeek": round(len(window) / WINDOW_DAYS * 7, 2),
        "er": round(er, 4) if er is not None else None,
        "views30": sum(v["views"] or 0 for v in window),
        "videos30": len(window),
    }


def growth_info(key, followers, now, snapdir, prefix=""):
    """Růst za 30 dní proti snímku starému 30 ± GROWTH_TOLERANCE_DAYS dní (nejbližšímu 30 dnům).

    Vrací {"growth30", "growth30Baseline", "growth30Days"}; bez vhodného snímku jsou všechny None.
    """
    none = {"growth30": None, "growth30Baseline": None, "growth30Days": None}
    if followers is None or not os.path.isdir(snapdir):
        return none
    today = now.date()
    cands = []
    for name in os.listdir(snapdir):
        if not (name.startswith(prefix) and name.endswith(".json")):
            continue
        try:
            d = datetime.strptime(name[len(prefix):len(prefix) + 10], "%Y-%m-%d").date()
        except ValueError:
            continue
        days = (today - d).days
        if abs(days - WINDOW_DAYS) <= GROWTH_TOLERANCE_DAYS:
            cands.append((abs(days - WINDOW_DAYS), -days, name, d, days))
    for _, _, name, d, days in sorted(cands):
        try:
            with open(os.path.join(snapdir, name), encoding="utf-8") as f:
                then = json.load(f).get(key)
        except (OSError, ValueError):
            continue
        if isinstance(then, (int, float)) and then > 0:
            return {"growth30": round(followers / then - 1, 4), "growth30Baseline": d.isoformat(), "growth30Days": days}
    return none


def growth(channel_id, followers, now, snapdir):
    return growth_info(channel_id, followers, now, snapdir)["growth30"]


def merge_last_good(rows, previous, failed, key="brand"):
    """Ke kanálům, které se teď nestáhly, doplní poslední dobrý řádek s původním fetchedAt a stale = True."""
    have = {r[key] for r in rows}
    old = [{**p, "stale": True} for p in previous if p.get(key) in failed and p.get(key) not in have]
    return rows + old


def run_status(rows, errors, now):
    fresh = [r for r in rows if not r.get("stale")]
    status = "ok" if not errors and all(r.get("complete", True) for r in fresh) else "partial" if fresh else "error"
    return {"status": status, "at": now.isoformat(timespec="seconds"), "fresh": len(fresh),
            "stale": [r["brand"] for r in rows if r.get("stale")],
            "incomplete": [r["brand"] for r in fresh if r.get("complete") is False], "errors": errors}


def run(config, key, now, snapdir, fetch_channel=find_channel, fetch_videos=None):
    """fetch_videos(uploads, key, since) vrací (videa, complete); výchozí je videos_window."""
    fetch_videos = fetch_videos or (lambda u, k, since: videos_window(u, k, since=since))
    since = now - timedelta(days=WINDOW_DAYS)
    rows, snapshot, errors = [], {}, []
    for c in config["channels"]:
        try:
            ch = fetch_channel(c["channel"], key)
            st = ch.get("statistics", {})
            followers = None if st.get("hiddenSubscriberCount") else _int(st.get("subscriberCount"))
            vids, complete = fetch_videos(ch["contentDetails"]["relatedPlaylists"]["uploads"], key, since)
            m = metrics(vids, now)
            rows.append({
                "brand": c["brand"],
                "own": bool(c.get("own")),
                "platform": "YouTube",
                "followers": followers,
                **growth_info(ch["id"], followers, now, snapdir),
                **m,
                "complete": complete,
                "channelId": ch["id"],
                "channelTitle": ch["snippet"]["title"],
                "fetchedAt": now.isoformat(timespec="seconds"),
            })
            if followers is not None:
                snapshot[ch["id"]] = followers
        except (RuntimeError, KeyError, TypeError, ValueError) as e:
            errors.append(f"{c['brand']}: {e}")
    return rows, snapshot, errors


def save(rows, snapshot, errors, now, outdir, snapdir):
    """Zapíše výstup, stav a denní snímek tak, aby neúspěšný běh nepřepsal poslední dobrá data."""
    os.makedirs(outdir, exist_ok=True)
    os.makedirs(snapdir, exist_ok=True)
    out = os.path.join(outdir, "youtube.json")
    previous = []
    if os.path.exists(out):
        try:
            with open(out, encoding="utf-8") as f:
                previous = json.load(f)
        except (OSError, ValueError):
            previous = []
    failed = {e.split(":", 1)[0] for e in errors}
    rows = merge_last_good(rows, previous, failed)
    status = run_status(rows, errors, now)
    if status["fresh"]:
        write_json_atomic(out, rows, ensure_ascii=False, indent=2)
    if snapshot:  # do dnešního snímku jen úspěšně stažené kanály, ostatní z dřívějšího běhu téhož dne zůstanou
        path = os.path.join(snapdir, now.date().isoformat() + ".json")
        day = {}
        if os.path.exists(path):
            try:
                with open(path, encoding="utf-8") as f:
                    day = json.load(f)
            except (OSError, ValueError):
                day = {}
        write_json_atomic(path, {**day, **snapshot}, indent=2)
    write_json_atomic(os.path.join(outdir, "youtube.status.json"), status, ensure_ascii=False, indent=2)
    return rows, status


def selftest():
    now = datetime(2026, 11, 2, tzinfo=timezone.utc)
    day = lambda d: (now - timedelta(days=d)).isoformat().replace("+00:00", "Z")
    vids = [
        {"id": "a", "title": "A", "published": day(2), "views": 1000, "likes": 40, "comments": 10},
        {"id": "b", "title": "B", "published": day(20), "views": 3000, "likes": 80, "comments": 20},
        {"id": "c", "title": "C", "published": day(45), "views": 9000, "likes": 900, "comments": 0},
    ]
    m = metrics(vids, now)
    assert m["videos30"] == 2 and m["views30"] == 4000, m
    assert m["er"] == 0.0375, m  # (50 + 100) / 4000
    assert m["postsWeek"] == round(2 / 30 * 7, 2), m
    assert metrics(vids[2:], now)["er"] == 0.1  # nic za 30 dní → posledních 10 videí

    import tempfile
    with tempfile.TemporaryDirectory() as snap:
        with open(os.path.join(snap, "2026-09-30.json"), "w") as f:
            json.dump({"UCx": 1000}, f)
        assert growth("UCx", 1100, now, snap) == 0.1
        assert growth("UCy", 1100, now, snap) is None

        fake_ch = lambda ref, key: {"id": "UCx", "snippet": {"title": ref}, "statistics": {"subscriberCount": "1100"}, "contentDetails": {"relatedPlaylists": {"uploads": "UUx"}}}
        rows, shot, errs = run({"channels": [{"brand": "Test", "channel": "@test", "own": False}]}, "k", now, snap, fake_ch, lambda u, k, s: (vids, True))
        assert not errs and shot == {"UCx": 1100}, (errs, shot)
        assert rows[0]["followers"] == 1100 and rows[0]["growth30"] == 0.1 and rows[0]["er"] == 0.0375, rows
        assert rows[0]["growth30Baseline"] == "2026-09-30" and rows[0]["growth30Days"] == 33, rows
    print("Selftest OK")


def main():
    if "--selftest" in sys.argv:
        selftest()
        return
    key = os.environ.get("YOUTUBE_API_KEY")
    if not key:
        sys.exit("Chybí YOUTUBE_API_KEY. Nastavte ho: export YOUTUBE_API_KEY=váš_klíč")
    with open(os.path.join(HERE, "config.json"), encoding="utf-8") as f:
        config = json.load(f)
    todo = [c for c in config["channels"] if "DOPLNIT" in c["channel"]]
    if todo:
        sys.exit("V config.json ještě chybí kanály: " + ", ".join(c["brand"] for c in todo))

    now = datetime.now(timezone.utc)
    snapdir = os.path.join(HERE, "snapshots")
    rows, snapshot, errors = run(config, key, now, snapdir)
    rows, status = save(rows, snapshot, errors, now, os.path.join(HERE, "output"), snapdir)

    for r in rows:
        er = f"{r['er'] * 100:.1f} %" if r["er"] is not None else "–"
        subs = f"{r['followers']:,}".replace(",", " ") if r["followers"] is not None else "skryto"
        flag = " STARÉ z " + r["fetchedAt"][:10] if r.get("stale") else " NEÚPLNÉ" if r.get("complete") is False else ""
        print(f"{r['brand']:<24} {subs:>10} odběratelů  {r['videos30']:>3} videí/30 dní  interakce {er}{flag}")
    for e in errors:
        print("CHYBA", e, file=sys.stderr)
    if status["fresh"]:
        print(f"\nStav {status['status']}: uloženo {len(rows)} kanálů do output/youtube.json")
    else:
        print("\nNic se nestáhlo, output/youtube.json zůstal beze změny (stav error).", file=sys.stderr)
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
