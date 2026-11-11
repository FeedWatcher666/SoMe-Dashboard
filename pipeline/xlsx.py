"""Čtení a jednoduchý zápis listů .xlsx jen se standardní knihovnou (bez openpyxl): každý list jako seznam slovníků podle hlavičky.

Čísla vrací jako int nebo float, logické hodnoty jako bool, prázdné buňky jako None.
Data zůstávají excelová pořadová čísla dnů; převádí je excel_date / excel_datetime.
"""
import re
import zipfile
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape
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


def _ref(col, row):
    s, col = "", col + 1
    while col:
        col, r = divmod(col - 1, 26)
        s = chr(65 + r) + s
    return f"{s}{row}"


def _wcell(col, row, v, style=0):
    st = f' s="{style}"' if style else ""
    if v is None or v == "":
        return f'<c r="{_ref(col, row)}"{st}/>' if style else ""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return f'<c r="{_ref(col, row)}" t="inlineStr"{st}><is><t xml:space="preserve">{escape(str(v))}</t></is></c>'
    return f'<c r="{_ref(col, row)}"{st}><v>{v}</v></c>'


_STYLES = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
           '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
           '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
           '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF5"/></patternFill></fill>'
           '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF4D6"/></patternFill></fill></fills>'
           '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
           '<cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf fillId="3" applyFill="1"/>'
           '<xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>')
FILL, WRAP = 2, 3  # styly buněk: k vyplnění, zalomený text


def write_sheets(path, sheets):
    """Zapíše sešit. sheets = [(název, hlavička, řádky, šířky, sloupce k vyplnění)]; hlavička tučně, první řádek zamčený,
    sloupce k vyplnění podbarvené. Pevné časy v zipu: stejný vstup dá stejný soubor."""
    parts = []
    for name, head, rows, widths, fill in sheets:
        cols = "".join(f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths))
        body = [f'<row r="1">{"".join(_wcell(i, 1, h, 1) for i, h in enumerate(head))}</row>'] if head else []
        start = 2 if head else 1
        for r, row in enumerate(rows, start):
            body.append(f'<row r="{r}">{"".join(_wcell(i, r, v, FILL if i in fill else 0) for i, v in enumerate(row))}</row>')
        pane = '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' if head else ""
        parts.append((name, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                            f'<sheetViews><sheetView workbookViewId="0">{pane}</sheetView></sheetViews><cols>{cols}</cols>'
                            f'<sheetData>{"".join(body)}</sheetData></worksheet>'))
    wb = "".join(f'<sheet name="{escape(t)}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, (t, _) in enumerate(parts))
    rels = "".join(f'<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i + 1}.xml"/>'
                   for i in range(len(parts)))
    rels += f'<Relationship Id="rId{len(parts) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    over = "".join(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                   for i in range(len(parts)))
    files = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                               '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                               '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + over + "</Types>",
        "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                           f'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>{wb}</sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                      + rels + "</Relationships>",
        "xl/styles.xml": _STYLES,
    }
    for i, (_, xml) in enumerate(parts):
        files[f"xl/worksheets/sheet{i + 1}.xml"] = xml
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, xml in files.items():
            z.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), xml, zipfile.ZIP_DEFLATED)
    return path
