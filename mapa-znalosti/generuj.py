#!/usr/bin/env python3
"""Mapa znalostí projektu jako 3D hvězdokupy.

Uzly: markdown z repozitáře (dokumenty s víc kapitolami rozdělené na kapitoly H2), agenti, skilly,
paměť Claude Code tohoto projektu a soubory kódu, které dokumentace zmiňuje.
Hrany: wikilinky [[x]], markdownové odkazy na .md a zmínky jmen v textu.

Výstup: mapa-znalosti/mapa.html (stránka s vloženými daty) a mapa-znalosti/graph-data.json.
Obojí je mimo git, protože obsahuje i texty paměti Clauda.

  python3 mapa-znalosti/generuj.py            vygeneruje mapu a vypíše souhrn
  python3 mapa-znalosti/generuj.py --hook     pro hook Claude Code: čte JSON ze stdin,
                                              přegeneruje mapu jen po změně souboru .md, nic nevypisuje
  volby: --repo CESTA  --pamet CESTA  --vystup CESTA
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys
from collections import Counter

HERE = pathlib.Path(__file__).resolve().parent


def default_memory(repo):
    slug = re.sub(r"[^A-Za-z0-9]", "-", str(repo))
    return pathlib.Path.home() / ".claude" / "projects" / slug / "memory"


def kind_of(path):
    if path.startswith(".claude/agents/"):
        return "agent"
    if path.startswith(".claude/skills/"):
        return "skill"
    return "dokument"


def label_of(path):
    p = pathlib.PurePath(path)
    if path.startswith(".claude/agents/"):
        return p.stem
    if p.name == "SKILL.md":
        return p.parent.name
    if p.name == "README.md" and len(p.parts) > 1:
        return f"{p.parent.name}/README"
    return p.name


def strip_md(t):
    t = re.sub(r"```.*?```", " ", t, flags=re.S)
    t = re.sub(r"^---\n.*?\n---\n", "", t, flags=re.S)
    return re.sub(r"\n{3,}", "\n\n", t)


def build(repo, mem):
    files = subprocess.run(["git", "ls-files", "--cached", "--others", "--exclude-standard"],
                           cwd=repo, capture_output=True, text=True, check=True).stdout.split("\n")
    files = sorted({f for f in files if f and (repo / f).is_file()})
    mds = [f for f in files if f.endswith(".md")]
    code = [f for f in files if re.search(r"\.(py|js|html|sh)$", f) and "/tests/fixtures" not in f]
    nodes, edges = {}, Counter()

    def add(nid, label, kind, text="", path=""):
        if nid not in nodes:
            nodes[nid] = {"id": nid, "label": label, "kind": kind, "text": text.strip()[:900], "path": path}
        return nid

    chunks = []  # (id uzlu, text, cesta)
    for f in mds:
        raw = (repo / f).read_text(encoding="utf-8", errors="replace")
        did = add(f"doc:{f}", label_of(f), kind_of(f), strip_md(raw), f)
        parts = re.split(r"^## +(.+)$", raw, flags=re.M)
        if len(parts) > 3:  # rozdělit jen dokumenty s víc kapitolami
            chunks.append((did, parts[0], f))
            for i in range(1, len(parts), 2):
                title, body = parts[i].strip(), parts[i + 1]
                sid = add(f"sec:{f}#{title}", title, "kapitola", strip_md(body), f)
                edges[(did, sid, "obsahuje")] += 1
                chunks.append((sid, body, f))
        else:
            chunks.append((did, raw, f))

    if mem.is_dir():
        for p in sorted(mem.glob("*.md")):
            if p.name == "MEMORY.md":
                continue
            raw = p.read_text(encoding="utf-8", errors="replace")
            m = re.search(r"^name:\s*(.+)$", raw, flags=re.M)
            name = m.group(1).strip() if m else p.stem
            mid = add(f"mem:{name}", name, "pamet", strip_md(raw), f"paměť/{p.name}")
            chunks.append((mid, raw, None))

    # Cíle zmínek: jméno → uzel
    targets = {}
    for f in mds:
        p = pathlib.PurePath(f)
        if f.startswith(".claude/agents/"):
            targets[p.stem] = f"doc:{f}"
        elif p.name == "SKILL.md":
            targets[p.parent.name] = f"doc:{f}"
        elif p.name != "README.md":
            targets[p.name] = f"doc:{f}"
    for f in sorted(code, key=lambda x: (not x.startswith("dashboard/"), x)):
        targets.setdefault(pathlib.PurePath(f).name, f"code:{f}")
    mem_ids = {n["label"]: n["id"] for n in nodes.values() if n["kind"] == "pamet"}
    patterns = {name: re.compile(r"(?<![\w/.-])" + re.escape(name) + r"(?![\w-])") for name in targets}

    for src, text, path in chunks:
        for w in re.findall(r"\[\[([^\]|#]+)", text):
            t = mem_ids.get(w.strip())
            if t and t != src:
                edges[(src, t, "wikilink")] += 1
        if path:
            for link in re.findall(r"\]\(([^)#\s]+\.md)", text):
                tp = (pathlib.PurePath(path).parent / link).as_posix()
                tp = re.sub(r"[^/]+/\.\./", "", tp)
                if f"doc:{tp}" in nodes and f"doc:{tp}" != src:
                    edges[(src, f"doc:{tp}", "odkaz")] += 1
        for name, t in targets.items():
            if t == src or (path and t == f"doc:{path}"):
                continue
            n = len(patterns[name].findall(text))
            if n:
                if t.startswith("code:"):
                    add(t, pathlib.PurePath(t[5:]).name, "kod", "", t[5:])
                edges[(src, t, "zmínka")] += n

    links = [{"source": s, "target": t, "type": k, "weight": w} for (s, t, k), w in edges.items()]
    deg = Counter()
    for l in links:
        deg[l["source"]] += 1
        deg[l["target"]] += 1
    for n in nodes.values():
        n["deg"] = deg[n["id"]]
    return {"nodes": list(nodes.values()), "links": links}


def main():
    ap = argparse.ArgumentParser(description="Mapa znalostí projektu jako 3D hvězdokupy")
    ap.add_argument("--repo", type=pathlib.Path, default=HERE.parent)
    ap.add_argument("--pamet", type=pathlib.Path)
    ap.add_argument("--vystup", type=pathlib.Path, default=HERE / "mapa.html")
    ap.add_argument("--hook", action="store_true")
    a = ap.parse_args()
    if a.hook:
        try:
            path = json.load(sys.stdin).get("tool_input", {}).get("file_path", "")
        except ValueError:
            return
        if not path.endswith(".md"):
            return
    repo = a.repo.resolve()
    mem = a.pamet or default_memory(repo)
    data = build(repo, mem)
    a.vystup.parent.mkdir(parents=True, exist_ok=True)
    (a.vystup.parent / "graph-data.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    tpl = (HERE / "sablona.html").read_text(encoding="utf-8")
    html = tpl.replace("/*DATA*/null", json.dumps(data, ensure_ascii=False).replace("<", "\\u003c"))
    a.vystup.write_text(html, encoding="utf-8")
    if a.hook:
        return
    kinds = Counter(n["kind"] for n in data["nodes"])
    deg = sorted(data["nodes"], key=lambda n: -n["deg"])
    print(f"{len(data['nodes'])} uzlů, {len(data['links'])} hran; {dict(kinds)}")
    print("největší huby:", [(n["label"], n["deg"]) for n in deg[:8]])
    print("osamělé:", [n["label"] for n in data["nodes"] if n["deg"] == 0])
    print("mapa:", a.vystup)


if __name__ == "__main__":
    main()
