#!/usr/bin/env python3
"""Stáhne a zmenší náhledy příspěvků z výřezu pro dashboard a uloží je jako sadu `nahledy`.

Použití:
  python3 pipeline/nahledy.py 2026-11-03
  python3 pipeline/nahledy.py 2026-11-03 --root /cesta/k/projektu --bez-stahovani

Dashboard běží na claude.ai a obrázky z cizích serverů načíst nesmí, proto je musí přinést data.
Zdroj obrázku je pole `thumbUrl` v plné sadě data/clean/<datum>/content.json: u YouTube veřejný náhled videa,
u Facebooku a Instagramu jen volitelný sloupec „Náhled“ v archivu. Nic jiného se nestahuje a nic se neodhaduje.

Výstup: data/clean/<datum>/dashboard/nahledy.json = [{"url": "#", "od": datum, "vypadlo": n}, {"url": odkaz příspěvku,
"img": "data:image/jpeg;base64,…"}, …], jen pro příspěvky ve výřezu (dashboard/content.json). První řádek říká, od kterého
data publikace sada náhledy drží, když se kvůli limitu musela zkrátit (jinak "od" chybí); dashboard podle něj u staršího
příspěvku napíše, že se náhled nevešel. Stažené obrázky se ukládají do data/nahledy/ a znovu se nestahují.
Zmenšení dělá `sips` (macOS) na NAHLED_PX px delší strany; bez něj se použije původní obrázek, pokud není větší než MAX_RAW.
Limit sady je nahledyMaxKB z config.json (jinak dashboardMaxKB); když ho sada přeroste, vypadnou nejstarší příspěvky.
Vejde se zhruba 1 800 náhledů na 5 000 kB.
"""
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from normalize import DASHBOARD_MAX_KB, read_json  # noqa: E402

NAHLED_PX, KVALITA = 120, 40
MAX_DOWNLOAD, MAX_RAW = 3_000_000, 20_000
UA = "Mozilla/5.0 (compatible; radia-dashboard-nahledy)"


def cache_name(url):
    return hashlib.sha1(url.encode("utf-8")).hexdigest() + ".jpg"


def download(url, path):
    """Stáhne obrázek do `path`; vrátí None, nebo text chyby. Jen http(s) a jen obrázky."""
    if not url.startswith(("http://", "https://")):
        return "není odkaz http(s)"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=15) as res:
            if not (res.headers.get("Content-Type") or "").startswith("image/"):
                return f"není obrázek ({res.headers.get('Content-Type')})"
            data = res.read(MAX_DOWNLOAD + 1)
        if len(data) > MAX_DOWNLOAD:
            return "obrázek je větší než 3 MB"
        tmp = path + ".tmp"
        with open(tmp, "wb") as f:
            f.write(data)
        os.replace(tmp, path)
        return None
    except Exception as e:  # síť, 404, timeout: náhled jen chybí
        return f"{type(e).__name__}: {str(e)[:80]}"


def shrink(path):
    """Zmenšený JPEG jako bytes; bez sips původní soubor, pokud je dost malý, jinak None."""
    if shutil.which("sips"):
        with tempfile.TemporaryDirectory() as d:
            out = os.path.join(d, "n.jpg")
            r = subprocess.run(["sips", "-Z", str(NAHLED_PX), "-s", "format", "jpeg", "-s", "formatOptions", str(KVALITA), path, "--out", out],
                               capture_output=True)
            if r.returncode == 0 and os.path.exists(out):
                with open(out, "rb") as f:
                    return f.read()
            return None
    with open(path, "rb") as f:
        data = f.read()
    return data if len(data) <= MAX_RAW else None


def build(full, cut, cache_dir, fetch=True, max_kb=DASHBOARD_MAX_KB):
    """Plná sada příspěvků a výřez → (řádky sady nahledy, přehled). Pořadí: nejnovější příspěvky první."""
    in_cut = {r.get("url") for r in cut if r.get("url")}
    todo = {}
    for r in full:
        if r.get("url") in in_cut and r.get("thumbUrl"):
            todo[r["url"]] = (r["thumbUrl"], r.get("publishedAt") or r.get("published") or "")
    os.makedirs(cache_dir, exist_ok=True)
    errors = {}

    def get(item):
        url, (src, _) = item
        path = os.path.join(cache_dir, cache_name(src))
        if not os.path.exists(path):
            err = download(src, path) if fetch else "nestaženo (--bez-stahovani)"
            if err:
                errors[url] = err
                return url, None
        img = shrink(path)
        if img is None:
            errors[url] = "obrázek nejde zmenšit"
        return url, img

    with ThreadPoolExecutor(8) as ex:
        imgs = dict(ex.map(get, todo.items()))
    rows = [{"url": u, "img": "data:image/jpeg;base64," + base64.b64encode(b).decode("ascii")}
            for u, b in sorted(((u, b) for u, b in imgs.items() if b), key=lambda x: todo[x[0]][1], reverse=True)]
    size, kept = 64, []  # rezerva na první řádek s datem
    for row in rows:
        n = len(json.dumps(row, separators=(",", ":"))) + 1
        if size + n > max_kb * 1024:
            break
        kept.append(row)
        size += n
    dropped = len(rows) - len(kept)
    meta = {"url": "#", "vypadlo": dropped}
    if dropped and kept:
        meta["od"] = todo[kept[-1]["url"]][1][:10]
    summary = {"vyrez": len(in_cut), "sOdkazem": len(todo), "nahledu": len(kept), "chyby": len(errors),
               "vypadloPresLimit": dropped, "od": meta.get("od"), "kB": round(size / 1024),
               "ukazkaChyb": dict(list(errors.items())[:5])}
    return ([meta] + kept if kept else []), summary


def main():
    args = sys.argv[1:]
    opt = lambda k: args[args.index(k) + 1] if k in args else None
    dates = [a for a in args if len(a) == 10 and a[4] == "-"]
    if not dates:
        sys.exit(__doc__)
    root = opt("--root") or os.path.dirname(HERE)
    config = read_json(os.path.join(HERE, "config.json"), {}) or {}
    clean = os.path.join(root, "data", "clean", dates[0])
    full = read_json(os.path.join(clean, "content.json"))
    cut = read_json(os.path.join(clean, "dashboard", "content.json"))
    if full is None or cut is None:
        sys.exit(f"Chybí {clean}/content.json nebo dashboard/content.json, nejdřív spusť normalize.py {dates[0]}.")
    limit = config.get("nahledyMaxKB", config.get("dashboardMaxKB", DASHBOARD_MAX_KB))
    rows, s = build(full, cut, os.path.join(root, "data", "nahledy"), "--bez-stahovani" not in args, limit)
    out = os.path.join(clean, "dashboard", "nahledy.json")
    if rows:
        tmp = f"{out}.tmp-{os.getpid()}"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(rows, f, ensure_ascii=False, separators=(",", ":"))  # zhuštěně jako ostatní výřez
        os.replace(tmp, out)
    elif os.path.exists(out):
        os.remove(out)
    print(f"Náhledy {dates[0]}: {s['nahledu']} z {s['sOdkazem']} příspěvků s odkazem na obrázek (výřez má {s['vyrez']}), {s['kB']} kB")
    if s["vypadloPresLimit"]:
        print(f"  ! {s['vypadloPresLimit']} nejstarších náhledů vypadlo kvůli limitu {limit} kB; sada drží náhledy příspěvků od {s['od']}")
    if s["chyby"]:
        print(f"  ! {s['chyby']} náhledů se nepodařilo získat, např.:")
        for u, e in s["ukazkaChyb"].items():
            print(f"    {u[:70]}: {e}")


if __name__ == "__main__":
    main()
