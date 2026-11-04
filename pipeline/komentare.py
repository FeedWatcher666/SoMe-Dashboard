#!/usr/bin/env python3
"""Připraví komentáře k hodnocení nálady a uloží známky do historie.

Texty komentářů jdou stáhnout jen v omezeném okně, proto se známky hromadí v
data/historie/komentare.json a normalize.py z nich skládá počty u příspěvků.
Jména autorů se nikam neukládají. Z textu se před hodnocením odstraní odkazy,
e-maily, telefonní čísla a @zmínky; do historie jde jen krátká ukázka.

Použití:
  python3 pipeline/komentare.py priprav 2026-11-04
  python3 pipeline/komentare.py uloz 2026-11-04

Vstupy (co chybí, se přeskočí):
  data/raw/<datum>/ayrshare_comments_*.json   [{"platform", "nativeId", "response"}], response = odpověď get_comments
  data/raw/<datum>/youtube_comments.json      výstup youtube_comments.py (bere se jen "own": true)
  data/raw/<datum>/komentare_hodnoceni.json   [{"id", "s"}], s = 1 pozitivní, 0 neutrální, -1 negativní

Výstupy:
  data/raw/<datum>/komentare_k_hodnoceni.json [{"id", "post", "text"}], jen dosud neohodnocené komentáře
  data/historie/komentare.json                {id: {"post", "s", "q"}}
"""
import glob
import hashlib
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import normalize  # noqa: E402

TEXT_MAX = 500
QUOTE_WORDS = 15
TODO = "komentare_k_hodnoceni.json"
RATED = "komentare_hodnoceni.json"

SCRUB = (
    re.compile(r"https?://\S+|www\.\S+", re.I),
    re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"),
    re.compile(r"(?<!\w)@[\w.]+"),
    re.compile(r"(?<![\w])\+?\d[\d \-]{7,}\d"),
)


def scrub(text):
    """Text bez odkazů, e-mailů, @zmínek a telefonních čísel, s jednoduchými mezerami."""
    out = str(text or "")
    for rule in SCRUB:
        out = rule.sub(" ", out)
    return " ".join(out.split())[:TEXT_MAX]


def quote(text):
    """Krátká ukázka do dashboardu: nejvýš QUOTE_WORDS slov z očištěného textu."""
    words = scrub(text).split()
    return " ".join(words[:QUOTE_WORDS]) + ("…" if len(words) > QUOTE_WORDS else "")


def comment_id(post, text, published):
    return hashlib.sha1(f"{post}|{published or ''}|{text}".encode("utf-8")).hexdigest()[:16]


def from_ayrshare(raw_dir, mapa):
    spec = mapa.get("comments", {})
    out = []
    for path in sorted(glob.glob(os.path.join(raw_dir, "ayrshare_comments_*.json"))):
        for item in normalize.read_json(path, []) or []:
            platform = str(item.get("platform") or "").lower()
            native = item.get("nativeId")
            if not platform or not native:
                continue
            resp = item.get("response")
            block = resp.get(platform) if isinstance(resp, dict) else None
            rows = block if isinstance(block, list) else normalize.as_list(resp, spec.get("listKeys"))
            for c in rows:
                out.append((f"{platform}-{native}", normalize.first(c, spec.get("text")), normalize.first(c, spec.get("published"))))
    return out


def from_youtube(raw_dir):
    out = []
    for v in normalize.read_json(os.path.join(raw_dir, "youtube_comments.json"), []) or []:
        if v.get("own") and v.get("videoId"):
            out += [(f"youtube-{v['videoId']}", c.get("text"), c.get("published")) for c in v.get("comments") or []]
    return out


def history_path(root):
    return os.path.join(root, "data", "historie", "komentare.json")


def prepare(root, run_date, mapa=None):
    """Zapíše dosud neohodnocené komentáře k hodnocení. Vrací jejich počet."""
    raw_dir = os.path.join(root, "data", "raw", run_date)
    mapa = mapa if mapa is not None else normalize.read_json(os.path.join(HERE, "ayrshare_mapa.json"), {})
    known = normalize.read_json(history_path(root), {}) or {}
    todo = {}
    for post, text, published in from_ayrshare(raw_dir, mapa) + from_youtube(raw_dir):
        clean = scrub(text)
        cid = comment_id(post, clean, published)
        if clean and cid not in known:
            todo[cid] = {"id": cid, "post": post, "text": clean}
    os.makedirs(raw_dir, exist_ok=True)
    normalize.write_json_atomic(os.path.join(raw_dir, TODO), list(todo.values()))
    return len(todo)


def save(root, run_date):
    """Přenese známky do historie. Vrací (uloženo, chybné řádky, neohodnoceno)."""
    raw_dir = os.path.join(root, "data", "raw", run_date)
    todo = {r["id"]: r for r in normalize.read_json(os.path.join(raw_dir, TODO), []) or []}
    history = normalize.read_json(history_path(root), {}) or {}
    saved, bad, seen = 0, 0, set()
    for r in normalize.read_json(os.path.join(raw_dir, RATED), []) or []:
        item, s = todo.get(r.get("id")), r.get("s")
        if item is None or isinstance(s, bool) or s not in (-1, 0, 1):
            bad += 1
            continue
        seen.add(item["id"])
        history[item["id"]] = {"post": item["post"], "s": s, "q": quote(item["text"])}
        saved += 1
    os.makedirs(os.path.dirname(history_path(root)), exist_ok=True)
    normalize.write_json_atomic(history_path(root), history)
    return saved, bad, len(todo) - len(seen)


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("priprav", "uloz"):
        sys.exit("Použití: komentare.py priprav|uloz [datum]")
    from datetime import date
    root = os.path.dirname(HERE)
    run_date = sys.argv[2] if len(sys.argv) > 2 else date.today().isoformat()
    if sys.argv[1] == "priprav":
        print(f"K hodnocení: {prepare(root, run_date)} komentářů ({TODO})")
    else:
        saved, bad, missing = save(root, run_date)
        print(f"Uloženo {saved}, chybných řádků {bad}, neohodnoceno {missing}")
        if bad:
            sys.exit(3)


if __name__ == "__main__":
    main()
