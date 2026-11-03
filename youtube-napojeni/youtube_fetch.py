#!/usr/bin/env python3
"""Stáhne veřejná čísla YouTube kanálů ze seznamu v config.json a připraví je pro dashboard.

Použití:
  export YOUTUBE_API_KEY=...        # klíč z Google Cloud Console
  python3 youtube_fetch.py          # stáhne data podle config.json
  python3 youtube_fetch.py --selftest   # ověří výpočty bez klíče a bez internetu

Výstup:
  output/youtube.json               # řádky ve stejném tvaru jako dataset konkurence v dashboardu
  snapshots/YYYY-MM-DD.json         # denní snímek počtu odběratelů (z něj se počítá růst za 30 dní)

Spotřeba kvóty: zhruba 3 jednotky na kanál (denní limit je 10 000).
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

API = "https://www.googleapis.com/youtube/v3"
HERE = os.path.dirname(os.path.abspath(__file__))
WINDOW_DAYS = 30


def get(path, params, key):
    url = f"{API}/{path}?" + urllib.parse.urlencode({**params, "key": key})
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        try:
            msg = json.loads(body)["error"]["message"]
        except (ValueError, KeyError):
            msg = body[:300]
        raise RuntimeError(f"YouTube API {e.code}: {msg}") from None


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


def recent_videos(uploads_id, key, limit=50):
    res = get("playlistItems", {"part": "contentDetails", "playlistId": uploads_id, "maxResults": limit}, key)
    ids = [i["contentDetails"]["videoId"] for i in res.get("items", [])]
    if not ids:
        return []
    res = get("videos", {"part": "statistics,snippet", "id": ",".join(ids)}, key)
    out = []
    for v in res.get("items", []):
        s = v.get("statistics", {})
        out.append({
            "id": v["id"],
            "title": v["snippet"]["title"],
            "published": v["snippet"]["publishedAt"],
            "views": int(s.get("viewCount", 0)),
            "likes": int(s.get("likeCount", 0)),
            "comments": int(s.get("commentCount", 0)),
        })
    return out


def metrics(videos, now):
    """Příspěvky za týden a míra interakce za posledních 30 dní.

    Míra interakce = (lajky + komentáře) ÷ zhlédnutí, sečteno přes videa z okna.
    Když kanál za 30 dní nic nevydal, počítá se z posledních 10 videí, ať je s čím srovnávat.
    """
    since = now - timedelta(days=WINDOW_DAYS)
    window = [v for v in videos if datetime.fromisoformat(v["published"].replace("Z", "+00:00")) >= since]
    basis = window or videos[:10]
    views = sum(v["views"] for v in basis)
    er = (sum(v["likes"] + v["comments"] for v in basis) / views) if views else None
    return {
        "postsWeek": round(len(window) / WINDOW_DAYS * 7, 2),
        "er": round(er, 4) if er is not None else None,
        "views30": sum(v["views"] for v in window),
        "videos30": len(window),
    }


def growth(channel_id, followers, now, snapdir):
    """Růst odběratelů za 30 dní ze starších snímků. Dokud historie nemá 30 dní, vrací None."""
    if followers is None or not os.path.isdir(snapdir):
        return None
    target = (now - timedelta(days=WINDOW_DAYS)).date()
    older = sorted(f for f in os.listdir(snapdir) if f.endswith(".json") and f[:10] <= target.isoformat())
    for name in reversed(older):
        with open(os.path.join(snapdir, name), encoding="utf-8") as f:
            then = json.load(f).get(channel_id)
        if then:
            return round(followers / then - 1, 4)
    return None


def run(config, key, now, snapdir, fetch_channel=find_channel, fetch_videos=recent_videos):
    rows, snapshot, errors = [], {}, []
    for c in config["channels"]:
        try:
            ch = fetch_channel(c["channel"], key)
            st = ch.get("statistics", {})
            followers = None if st.get("hiddenSubscriberCount") else int(st.get("subscriberCount", 0))
            vids = fetch_videos(ch["contentDetails"]["relatedPlaylists"]["uploads"], key)
            m = metrics(vids, now)
            rows.append({
                "brand": c["brand"],
                "own": bool(c.get("own")),
                "platform": "YouTube",
                "followers": followers,
                "growth30": growth(ch["id"], followers, now, snapdir),
                **m,
                "channelId": ch["id"],
                "channelTitle": ch["snippet"]["title"],
                "fetchedAt": now.isoformat(timespec="seconds"),
            })
            if followers is not None:
                snapshot[ch["id"]] = followers
        except RuntimeError as e:
            errors.append(f"{c['brand']}: {e}")
    return rows, snapshot, errors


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
        rows, shot, errs = run({"channels": [{"brand": "Test", "channel": "@test", "own": False}]}, "k", now, snap, fake_ch, lambda u, k: vids)
        assert not errs and shot == {"UCx": 1100}, (errs, shot)
        assert rows[0]["followers"] == 1100 and rows[0]["growth30"] == 0.1 and rows[0]["er"] == 0.0375, rows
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

    os.makedirs(os.path.join(HERE, "output"), exist_ok=True)
    os.makedirs(snapdir, exist_ok=True)
    with open(os.path.join(HERE, "output", "youtube.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)
    with open(os.path.join(snapdir, now.date().isoformat() + ".json"), "w", encoding="utf-8") as f:
        json.dump(snapshot, f, indent=2)

    for r in rows:
        er = f"{r['er'] * 100:.1f} %" if r["er"] is not None else "–"
        subs = f"{r['followers']:,}".replace(",", " ") if r["followers"] is not None else "skryto"
        print(f"{r['brand']:<24} {subs:>10} odběratelů  {r['videos30']:>3} videí/30 dní  interakce {er}")
    for e in errors:
        print("CHYBA", e, file=sys.stderr)
    print(f"\nUloženo {len(rows)} kanálů do output/youtube.json")
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
