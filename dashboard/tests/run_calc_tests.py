#!/usr/bin/env python3
"""Regresní testy výpočtů dashboardu.

Vezme hlavní <script> z dashboard/index.html, obalí ho náhradou za runtime
dashboardu (dash, document, d3) a spustí v něm calc_tests.js. Testy tak
volají přímo výpočty (dash.calc) i pomocné funkce stránky (weekly12, kpiScoped…).

Běží přes Node, a když Node není, přes JavaScriptCore (osascript na macOS).

  python3 dashboard/tests/run_calc_tests.py
"""
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
DASH = HERE.parent


def build_bundle():
    html = (DASH / "index.html").read_text(encoding="utf-8")
    scripts = re.findall(r"<script(?![^>]*src)[^>]*>(.*?)</script>", html, re.S)
    script = max(scripts, key=len)
    sample = {}
    for f in sorted((DASH / "ukazkova-data").glob("*.json")):
        data = json.loads(f.read_text(encoding="utf-8"))
        sample[f.stem] = data["rows"] if isinstance(data, dict) and "rows" in data else data
    prelude = (HERE / "stub_runtime.js").read_text(encoding="utf-8")
    tests = (HERE / "calc_tests.js").read_text(encoding="utf-8")
    return (
        "var SAMPLE = " + json.dumps(sample, ensure_ascii=False) + ";\n"
        # Kotvy metodiky, na které vedou karty (otazník u nadpisu, odkazy v kódu): test ověří, že každá existuje
        + "var HOW_KEYS = " + json.dumps(sorted(set(re.findall(r'data-how="(\w+)"', html) + re.findall(r"how(?:Btn|Go)\('(\w+)'\)", html)))) + ";\n"
        # Styly stránky a reportu: test typografie ověří, že velikosti písma jdou ze stupnice
        + "var STYLE_CSS = " + json.dumps(html[: html.index("</style>")], ensure_ascii=False) + ";\n"
        + "var REP_CSS = " + json.dumps(re.search(r"const RP_CSS = `(.*?)`;", (DASH / "rn-rep.js").read_text(encoding="utf-8"), re.S).group(1), ensure_ascii=False) + ";\n"
        + prelude
        + "\n(function (dash, d3, document, requestAnimationFrame) {\n"
        + script
        + "\n;\n"
        + (DASH / "rn-viz.js").read_text(encoding="utf-8")
        + "\n;\n"
        + (DASH / "rn-tw.js").read_text(encoding="utf-8")
        + "\n;\n"
        + (DASH / "rn-cb.js").read_text(encoding="utf-8")
        + "\n;\n"
        + (DASH / "rn-rep.js").read_text(encoding="utf-8")
        + "\n;\n"
        + (DASH / "rn-exp.js").read_text(encoding="utf-8")
        + "\n;const {hitContrast, hitLow, hitSlot, hitSlotName, hitStats, kvDow, kvStats, rankStats, sameKey, sameStats, tagGraph, tagMatrix, tagOdds, tagScope, tagStats} = globalThis.RNVIZ;\nconst {cbVerdict, cbPlace, cbTrends, cbTags, cbActions, cbRecipe, cbTagNet, cbTagNetSvg, cbFlow, cbFlowSvg, cbLife, cbLifeSvg, cbAuthors, cbAuthorsSvg} = globalThis.RNCB;\nconst {renderTW, tipText, twAria, httpUrl, twData, twTrends, twCard, twOutliers, twSpark, twDetail, twPeer, twSize, twOrigins, twStageCounts, twStageBar, twMapSvg, twScatterSvg, twOutlierPts, twCreatorPts, twFlow, twFlowSvg, twHover, twMapTable, twOutlierTable, twCreatorTable, twFlowTable} = globalThis.RNTW;\nconst {csvCell, exportFile, reportHtml, slug} = globalThis.RNREP;\nconst {evalExp, coverage, allowedFor, metricOptions, secondaryOptions, reasonText, draftErr, closeErr, nextTemplate, learnings, strip, ALLOWED} = globalThis.RNEXP;\n"
        + tests
        + "\n})(dash, d3, document, requestAnimationFrame);\n"
        + "__finish();\n"
    )


def run(bundle):
    tmp = pathlib.Path(tempfile.mkdtemp())
    try:
        if shutil.which("node"):
            p = tmp / "bundle.js"
            p.write_text("var print = console.log;\n" + bundle, encoding="utf-8")
            r = subprocess.run(["node", str(p)], capture_output=True, text=True)
        elif shutil.which("osascript"):
            p = tmp / "bundle.js"
            # JXA: výstup přes console.log jde na stderr
            p.write_text("var print = function (s) { console.log(s); };\n" + bundle, encoding="utf-8")
            r = subprocess.run(["osascript", "-l", "JavaScript", str(p)], capture_output=True, text=True)
        else:
            sys.exit("Chybí Node i osascript, testy nejde spustit.")
        out = (r.stdout or "") + (r.stderr or "")
        print(out.strip())
        return r.returncode == 0 and "TESTS FAILED" not in out and "TESTS PASSED" in out
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(0 if run(build_bundle()) else 1)
