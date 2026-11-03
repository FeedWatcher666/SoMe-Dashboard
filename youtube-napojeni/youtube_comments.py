#!/usr/bin/env python3
"""Stáhne komentáře k posledním videím kanálů z config.json (YouTube Data API, commentThreads).

Použití:
  export YOUTUBE_API_KEY=...
  python3 youtube_comments.py               # 10 posledních videí na kanál, 50 nejrelevantnějších komentářů na video
  python3 youtube_comments.py --videos 5 --per-video 100
  python3 youtube_comments.py --selftest

Výstup:
  output/youtube_comments.json   # bez jmen autorů: jen text, lajky, počet odpovědí a datum

Spotřeba kvóty: zhruba 3 jednotky na kanál + 1 na každé video.
"""
import json
import os
import sys
from datetime import datetime, timezone

import youtube_fetch as yt

HERE = os.path.dirname(os.path.abspath(__file__))


def video_comments(video_id, key, limit=50, get=yt.get):
    """Top komentáře videa. Když má video komentáře vypnuté, vrací None."""
    try:
        res = get("commentThreads", {"part": "snippet", "videoId": video_id, "maxResults": min(limit, 100), "order": "relevance", "textFormat": "plainText"}, key)
    except RuntimeError as e:
        if "disabled comments" in str(e) or "commentsDisabled" in str(e):
            return None
        raise
    out = []
    for it in res.get("items", []):
        top = it["snippet"]["topLevelComment"]["snippet"]
        out.append({
            "text": top.get("textDisplay", ""),
            "likes": int(top.get("likeCount", 0)),
            "replies": int(it["snippet"].get("totalReplyCount", 0)),
            "published": top.get("publishedAt"),
        })
    return out


def run(config, key, videos=10, per_video=50, fetch_channel=yt.find_channel, fetch_videos=yt.recent_videos, fetch_comments=video_comments):
    rows, errors = [], []
    for c in config["channels"]:
        try:
            ch = fetch_channel(c["channel"], key)
            vids = sorted(fetch_videos(ch["contentDetails"]["relatedPlaylists"]["uploads"], key), key=lambda v: v["published"], reverse=True)[:videos]
            for v in vids:
                cm = fetch_comments(v["id"], key, per_video)
                rows.append({
                    "brand": c["brand"], "own": bool(c.get("own")), "platform": "YouTube",
                    "videoId": v["id"], "title": v["title"], "published": v["published"], "views": v["views"],
                    "commentsDisabled": cm is None, "comments": cm or [],
                })
        except RuntimeError as e:
            errors.append(f"{c['brand']}: {e}")
    return rows, errors


def selftest():
    fake_items = {"items": [
        {"snippet": {"totalReplyCount": 2, "topLevelComment": {"snippet": {"textDisplay": "Kdy bude další díl?", "likeCount": 7, "publishedAt": "2026-11-01T10:00:00Z", "authorDisplayName": "Někdo"}}}},
        {"snippet": {"totalReplyCount": 0, "topLevelComment": {"snippet": {"textDisplay": "Super", "likeCount": 1, "publishedAt": "2026-11-01T11:00:00Z"}}}},
    ]}
    cm = video_comments("v1", "k", get=lambda p, q, k: fake_items)
    assert cm == [
        {"text": "Kdy bude další díl?", "likes": 7, "replies": 2, "published": "2026-11-01T10:00:00Z"},
        {"text": "Super", "likes": 1, "replies": 0, "published": "2026-11-01T11:00:00Z"},
    ], cm
    assert all("author" not in str(c).lower() for c in cm)  # jména autorů neukládáme

    def disabled(p, q, k):
        raise RuntimeError("YouTube API 403: The video identified by the videoId parameter has disabled comments.")
    assert video_comments("v2", "k", get=disabled) is None

    ch = {"id": "UCx", "contentDetails": {"relatedPlaylists": {"uploads": "UUx"}}}
    vids = [{"id": "a", "title": "A", "published": "2026-10-01T00:00:00Z", "views": 10},
            {"id": "b", "title": "B", "published": "2026-10-20T00:00:00Z", "views": 20}]
    rows, errs = run({"channels": [{"brand": "Test", "channel": "@t", "own": True}]}, "k", videos=1,
                     fetch_channel=lambda r, k: ch, fetch_videos=lambda u, k: vids, fetch_comments=lambda v, k, n: [{"text": v}])
    assert not errs and len(rows) == 1 and rows[0]["videoId"] == "b" and rows[0]["comments"] == [{"text": "b"}], rows
    print("Selftest OK")


def main():
    if "--selftest" in sys.argv:
        selftest()
        return
    arg = lambda name, default: int(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else default
    key = os.environ.get("YOUTUBE_API_KEY")
    if not key:
        sys.exit("Chybí YOUTUBE_API_KEY. Nastavte ho: export YOUTUBE_API_KEY=váš_klíč")
    with open(os.path.join(HERE, "config.json"), encoding="utf-8") as f:
        config = json.load(f)
    todo = [c for c in config["channels"] if "DOPLNIT" in c["channel"]]
    if todo:
        sys.exit("V config.json ještě chybí kanály: " + ", ".join(c["brand"] for c in todo))

    rows, errors = run(config, key, arg("--videos", 10), arg("--per-video", 50))
    if not rows:  # nic se nestáhlo: poslední dobrý výstup nepřepisovat
        for e in errors:
            print("CHYBA", e, file=sys.stderr)
        sys.exit("Nic se nestáhlo, output/youtube_comments.json zůstal beze změny.")
    os.makedirs(os.path.join(HERE, "output"), exist_ok=True)
    out = {"fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "status": "partial" if errors else "ok", "errors": errors, "videos": rows}
    yt.write_json_atomic(os.path.join(HERE, "output", "youtube_comments.json"), out, ensure_ascii=False, indent=2)
    total = sum(len(r["comments"]) for r in rows)
    print(f"Uloženo {total} komentářů k {len(rows)} videím do output/youtube_comments.json")
    for e in errors:
        print("CHYBA", e, file=sys.stderr)
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
