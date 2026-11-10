"""Čtení listů .xlsx jen se standardní knihovnou (bez openpyxl): každý list jako seznam slovníků podle hlavičky.

Čísla vrací jako int nebo float, logické hodnoty jako bool, prázdné buňky jako None.
Data zůstávají excelová pořadová čísla dnů; převádí je excel_date / excel_datetime.
"""
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
EPOCH = datetime(1899, 12, 30)


def excel_datetime(v):
    """Excelové pořadové číslo dne (s desetinnou částí = čas) → datetime bez časové zóny, jinak None."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    return EPOCH + timedelta(days=v)


def excel_date(v):
    dt = excel_datetime(v)
    return dt.date().isoformat() if dt else None


def _col(ref):
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def _cells(z, shared, part, numbered=False):
    for _, el in ET.iterparse(z.open(part)):
        if el.tag != NS + "row":
            continue
        out = {}
        for c in el.iter(NS + "c"):
            t, v = c.get("t"), c.find(NS + "v")
            if t == "inlineStr":
                val = "".join(x.text or "" for x in c.iter(NS + "t"))
            elif v is None:
                continue
            elif t == "s":
                val = shared[int(v.text)]
            elif t == "b":
                val = v.text == "1"
            elif t in ("str", "e"):
                val = v.text
            else:
                f = float(v.text)
                val = int(f) if f.is_integer() else f
            out[_col(c.get("r"))] = val
        n = int(el.get("r") or 0)
        el.clear()
        cells = [out.get(i) for i in range(max(out) + 1)] if out else []
        yield (n, cells) if numbered else cells


def read_sheets(path, row_key=None):
    """{název listu: [řádek jako slovník]}; prázdné řádky se vynechají. S row_key dostane každý řádek pod tímto klíčem číslo řádku v Excelu."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for _, el in ET.iterparse(z.open("xl/sharedStrings.xml")):
                if el.tag == NS + "si":
                    shared.append("".join(t.text or "" for t in el.iter(NS + "t")))
                    el.clear()
        rels = {r.get("Id"): r.get("Target") for r in ET.parse(z.open("xl/_rels/workbook.xml.rels")).getroot()}
        out = {}
        for s in ET.parse(z.open("xl/workbook.xml")).getroot().iter(NS + "sheet"):
            target = rels[s.get(RNS + "id")].lstrip("/")
            part = target if target.startswith("xl/") else "xl/" + target
            if row_key is None:
                rows = _cells(z, shared, part)
                header = next(rows, [])
                out[s.get("name")] = [dict(zip(header, r)) for r in rows if any(x not in (None, "") for x in r)]
                continue
            rows = _cells(z, shared, part, True)
            header = next(rows, (0, []))[1]
            out[s.get("name")] = [{**dict(zip(header, r)), row_key: n} for n, r in rows if any(x not in (None, "") for x in r)]
        return out
