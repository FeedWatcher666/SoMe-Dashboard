#!/usr/bin/env python3
"""Sestaví balík pro přenos dashboardu do firemního Claude (viz PRENOS.md).

Stránku bere z commitnutého stavu (git archive HEAD dashboard), spustí výpočtové
testy, zabalí devět dokumentů a zkontroluje limit 256 kB. Data kopíruje ze schválených
souborů v data/ (nejsou v gitu). Výstup: data/prenos-firma/ a data/radia-na-sitich-prenos.zip.

  python3 dashboard/prenos_balik.py
"""
import hashlib
import io
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "prenos-firma"
ZIP = ROOT / "data" / "radia-na-sitich-prenos.zip"
LIMIT = 256 * 1024

# Zabalený soubor → dokument v úložišti dashboardu
STRANKA = [
    ("index.json", "files/index.html"), ("rn.css.json", "files/rn.css"), ("rn.js.json", "files/rn.js"),
    ("rn-viz.js.json", "files/rn-viz.js"), ("rn-tw.js.json", "files/rn-tw.js"), ("rn-cb.js.json", "files/rn-cb.js"),
    ("rn-rep.js.json", "files/rn-rep.js"), ("rn-exp.js.json", "files/rn-exp.js"), ("anime.json", "files/anime.js"),
]
# Datová sada → schválený zdroj v data/ a popis z osobního dashboardu
SLICE = "data/clean/2026-11-03/dashboard"
DATA = {
    "content": (f"{SLICE}/content.json", {"title": "Příspěvky (archiv 3. 11. 2026, posledních 120 dní, s hashtagy)"}),
    "accounts": (f"{SLICE}/accounts.json", {"title": "Účty stanic podle sítí (archiv 3. 11. 2026)",
        "description": "4 stanice × Facebook, Instagram, YouTube z archivu příspěvků. Sledující jen u Instagramu; příspěvky a míra interakce za 30 dní dopočítané z příspěvků."}),
    "sources": (f"{SLICE}/sources.json", {"title": "Zdroje dat a jejich čerstvost"}),
    "runs": (f"{SLICE}/runs.json", {"title": "Záznam stažení dat", "description": "Kdy proběhlo poslední stažení dat z API a s jakým výsledkem; zapisuje ho denní běh.",
        "schedule": "Denně ráno, automatický běh", "staleAfterHours": 48}),
    "nahledy": (f"{SLICE}/nahledy.json", {"title": "Náhledy příspěvků (archiv 3. 11. 2026)",
        "description": "Zmenšené náhledy příspěvků z výřezu jako data URI (120 px), klíč je odkaz příspěvku; první řádek „#“ říká, kolik náhledů se nevešlo do limitu. Zatím jen YouTube; Facebook a Instagram až ze sloupce „Náhled“ v archivu nebo v doplňkové tabulce. Připravuje pipeline/nahledy.py."}),
    "tagy": ("data/tagy/dataset-tagy.json", {"title": "Tagy příspěvků (vzorek 3. 11.)",
        "description": "Otagovaný vzorek 3 002 příspěvků: hity a běžné příspěvky 1 : 1, tagy téma, zabarvení, spouštěč a výzva z textu příspěvku."}),
    "trendwatcher": ("data/trendwatcher/dashboard/trendwatcher-demo.json", {"title": "TrendWatcher (SYNTHETIC DEMO)",
        "description": "Modelová data z trendwatcher/cli.py demo, ne skutečné trendy. Ostrý export je nahradí."}),
}
# Datová sada bez souboru: řádky zapisuje stránka do úložiště (data/ čtou všichni, zapisují editoři)
STORE = {
    "experimenty": {"title": "Experimenty redakce", "path": "data/redakce/experimenty",
        "description": "Experimenty ze záložky Experimenty: hypotéza, varianty A/B z příspěvků archivu, primární metrika, verdikt a úkol pro redakci. Zakládají a uzavírají je editoři dashboardu ve formuláři; na začátku je sada prázdná."},
}


def sh(*cmd, cwd=None):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"Selhalo: {' '.join(cmd)}\n{r.stdout}\n{r.stderr}")
    return r.stdout


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()[:12]


def main():
    missing = [src for src, _ in DATA.values() if not (ROOT / src).exists()]
    if missing:
        sys.exit("Chybí schválená data (složka data/ není v gitu):\n  " + "\n  ".join(missing))
    if sh("git", "status", "--porcelain", "--", "dashboard", cwd=ROOT).strip():
        print("Pozor: dashboard/ má necommitnuté změny; do balíku jdou jen commitnuté.")
    commit = sh("git", "rev-parse", "--short", "HEAD", cwd=ROOT).strip()
    m = re.search(r"Aktuální verze:\*\* ([0-9.]+) z ([^\n]+)", (ROOT / "README.md").read_text(encoding="utf-8"))
    version, vdate = (m.group(1), m.group(2).strip()) if m else ("?", "?")

    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        arch = subprocess.run(["git", "archive", "HEAD", "dashboard"], cwd=ROOT, capture_output=True, check=True).stdout
        tarfile.open(fileobj=io.BytesIO(arch)).extractall(tmp)
        dash = tmp / "dashboard"
        tests = sh(sys.executable, "tests/run_calc_tests.py", cwd=dash).strip().splitlines()[-1]
        if "TESTS PASSED" not in tests:
            sys.exit(f"Výpočtové testy neprošly: {tests}")
        sh(sys.executable, "pack.py", cwd=dash)
        if OUT.exists():
            shutil.rmtree(OUT)
        (OUT / "stranka").mkdir(parents=True)
        (OUT / "data").mkdir()
        rows = []
        for f, doc in STRANKA:
            size = (dash / f).stat().st_size
            if size > LIMIT:
                sys.exit(f"{f} má {size} B, víc než limit 256 kB")
            shutil.copy2(dash / f, OUT / "stranka" / f)
            rows.append(f"| `stranka/{f}` | `{doc}` | {size / 1024:.1f} kB | `{sha(OUT / 'stranka' / f)}` |")

    meta = {}
    drows = []
    for ds, (src, info) in DATA.items():
        dst = OUT / "data" / f"{ds}.json"
        shutil.copy2(ROOT / src, dst)
        data = json.loads(dst.read_text(encoding="utf-8"))
        n = len(data) if isinstance(data, list) else len(data.get("rows", data)) if isinstance(data, dict) else None
        meta[ds] = dict(info, file=f"data/{ds}.json", sourceInProject=src)
        drows.append(f"| `data/{ds}.json` | `{ds}` | {n if n is not None else '—'} | {dst.stat().st_size / 1024:.0f} kB | `{src}` |")
    for ds, info in STORE.items():
        meta[ds] = {"title": info["title"], "description": info["description"], "source": {"kind": "store", "path": info["path"]}}
        drows.append(f"| — | `{ds}` | 0 | — | úložiště `{info['path']}` (zapisuje stránka) |")
    (OUT / "datasets.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    (OUT / "MANIFEST.md").write_text("\n".join([
        "# Balík pro přenos dashboardu",
        "",
        f"Verze {version} ({vdate}), commit `{commit}`. Výpočtové testy: {tests}. Postup je v `PRENOS.md`.",
        "",
        "## Stránka",
        "",
        "| Soubor | Dokument v úložišti | Velikost | SHA-256 (začátek) |",
        "|---|---|---|---|",
        *rows,
        "",
        "Do dokumentu se zapisuje hodnota `text`. Pořadí skriptů v index.html: Anime.js, rn.js, rn-viz.js, rn-tw.js, rn-cb.js, rn-rep.js, rn-exp.js.",
        "",
        "## Data",
        "",
        "| Soubor | Datová sada | Řádků | Velikost | Zdroj v projektu |",
        "|---|---|---|---|---|",
        *drows,
        "",
        "Názvy a popisy sad jsou v `datasets.json`. Sada `experimenty` nemá soubor: založí se jako `{kind: \"store\", path: \"data/redakce/experimenty\"}` a plní ji editoři ve stránce. TrendWatcher jsou modelová data (SYNTHETIC DEMO).",
        "",
    ]), encoding="utf-8")

    if ZIP.exists():
        ZIP.unlink()
    with zipfile.ZipFile(ZIP, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(OUT.rglob("*")):
            if p.is_file():
                z.write(p, p.relative_to(OUT.parent))
    print(f"Balík verze {version} (commit {commit}): {OUT.relative_to(ROOT)}/ a {ZIP.relative_to(ROOT)} ({ZIP.stat().st_size / 1024 / 1024:.1f} MB)")


if __name__ == "__main__":
    main()
