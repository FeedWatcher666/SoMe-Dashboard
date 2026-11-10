"""Vyplňovací tabulka .xlsx pro redaktory a převod jejích českých sloupců na pole importu.

Tabulka má list Návod, tři vyplňovací listy a skrytý list Seznamy s nabídkami. Zapisuje se jen standardní knihovnou.
Popis sloupců je jediný zdroj pro generátor i pro import: SHEETS[druh] = (název listu, [(hlavička, pole, povinné, nápověda, seznam)]).
"""
import zipfile
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

PRAGUE = ZoneInfo("Europe/Prague")
ROWS = 500  # kolik řádků dostane nabídku a formát

LISTS = {
    "market": [("WORLD", "WORLD"), ("CZ", "CZ"), ("SK", "SK")],
    "platform": [(p, p) for p in ("TikTok", "Instagram", "YouTube", "Facebook", "X")],
    "kind": [("Formát videa", "video_format"), ("Vyprávění", "narrative_mechanic"), ("Typ háčku", "hook_type"), ("Zvuk nebo hudba", "audio_pattern"),
             ("Střih", "editing_pattern"), ("Vizuální šablona", "visual_template"), ("Meme", "meme"), ("Zapojení publika", "interaction_mechanic"),
             ("Chování autora", "creator_behavior"), ("Funkce sítě", "platform_feature"), ("Hashtag", "hashtag")],
    "yesno": [("Ano", "yes"), ("Ne", "no"), ("Nevím", "unknown")],
    "origin": [("Původní", "original"), ("Adaptace", "adaptation"), ("Kopie", "copy"), ("Nevím", "unknown")],
    "complexity": [("Nízká", "low"), ("Střední", "medium"), ("Vysoká", "high")],
}

POSTS = [
    ("Trend", "trend", True, "Jméno trendu od redaktora. Stejný trend = vždy stejný název, jinak se rozpadne na dva.", None),
    ("Typ trendu", "trend_kind", False, "Co je na trendu nové. Prázdné = Formát videa.", "kind"),
    ("Odkaz", "url", True, "Celá adresa příspěvku. Jeden řádek = jeden příspěvek.", None),
    ("Síť", "platform", True, "Kde příspěvek vyšel.", "platform"),
    ("Trh", "market", True, "WORLD, CZ nebo SK. Česko a Slovensko se nikdy neslévají.", "market"),
    ("Země", "country", False, "Dvoupísmenný kód země autora, například CZ, US.", None),
    ("Jistota trhu 0–1", "market_confidence", False, "Jak jistě příspěvek patří do trhu: 1 = jistě, 0,5 = odhad.", None),
    ("Autor", "creator", True, "Přezdívka autora, stejně zapsaná u všech jeho příspěvků.", None),
    ("Zveřejněno", "published_at", False, "Datum zveřejnění příspěvku.", None),
    ("Zjištěno", "observed_at", False, "Kdy jste čísla opsali, datum a čas. Prázdné = čas importu.", None),
    ("Zhlédnutí", "views", False, "Prázdné = nevím. Nula jen tehdy, když síť opravdu ukazuje 0.", None),
    ("To se mi líbí", "likes", False, "Prázdné = nevím.", None),
    ("Komentáře", "comments", False, "Prázdné = nevím.", None),
    ("Sdílení", "shares", False, "Prázdné = nevím.", None),
    ("Uložení", "saves", False, "Prázdné = nevím.", None),
    ("Popisek", "title", False, "Text příspěvku nebo jeho začátek.", None),
    ("Hashtagy", "hashtags", False, "Oddělené mezerou, například #tag1 #tag2.", None),
    ("Zvuk", "audio_id", False, "Název nebo ID zvuku, pokud ho síť ukazuje.", None),
    ("Placené", "sponsored", False, "Ano, pokud je příspěvek označený jako reklama nebo spolupráce.", "yesno"),
    ("Ověřený autor", "verified", False, "Ano, pokud má autor ověřený účet.", "yesno"),
    ("Původ", "origin_type", False, "Původní nápad, adaptace cizího, nebo kopie.", "origin"),
]

CARDS = [
    ("Trend", "trend", True, "Přesně stejný název jako na listu Příspěvky.", None),
    ("Háček", "hook", False, "Co diváka chytí v prvních vteřinách.", None),
    ("Stavba", "structure", False, "Jak se video odvíjí.", None),
    ("Obraz", "visual_pattern", False, "Obrazový vzor.", None),
    ("Zvuk", "audio_pattern", False, "Zvukový vzor.", None),
    ("Zapojení publika", "interaction_mechanic", False, "Jak se zapojuje publikum.", None),
    ("Trh vzniku", "origin_market", False, "Kde trend podle vás vznikl.", "market"),
    ("Ověřeno dne", "last_verified_at", False, "Kdy jste rozbor naposledy zkontrolovali.", None),
    ("Co vzorek nepokrývá", "coverage_notes", False, "Co jste neviděli, například jinou síť nebo zemi.", None),
    ("Nápad pro rádia", "radio_concept", False, "Jak to natočit s moderátorem nebo ve studiu.", None),
    ("Proč by to fungovalo", "radio_why", False, "Krátké zdůvodnění.", None),
    ("Náročnost", "radio_complexity", False, "Kolik práce natočení dá.", "complexity"),
]

WATCH = [
    ("Autor", "creator", True, "Stejně zapsaný jako na listu Příspěvky.", None),
    ("Trh", "market", True, "Watchlist se vede zvlášť pro každý trh.", "market"),
    ("Síť", "platform", True, "Hlavní síť autora.", "platform"),
    ("Profil", "profile_url", False, "Adresa profilu.", None),
    ("Jazyk", "language", False, "Například cs, sk, en.", None),
    ("Téma", "topic", False, "Čemu se autor věnuje.", None),
    ("Sledující", "followers", False, "Prázdné = nevím.", None),
    ("Jistota trhu 0–1", "market_confidence", False, "Jak jistě autor patří do trhu.", None),
    ("Poznámka", "note", False, "Proč ho sledujeme.", None),
]

SHEETS = {"import": ("Příspěvky", POSTS), "cards": ("Karty trendů", CARDS), "watchlist": ("Sledovaní autoři", WATCH)}
DATES = {"published_at": "date", "observed_at": "datetime", "last_verified_at": "date"}

GUIDE = [
    ("Sběr trendů pro TrendWatcher", 1),
    ("Tabulku vyplňuje redaktor. Dashboard nic neodhaduje: co v tabulce není, zůstane neznámé.", 0),
    ("", 0),
    ("Postup", 1),
    ("1. Najděte trend, který se šíří: TikTok Creative Center (Trendy), zvuky a efekty v Reels, opakující se formát u více autorů.", 0),
    ("2. Na listu Příspěvky vyplňte jeden řádek za každý příspěvek, který trend používá. Trend pojmenujte vždy stejně.", 0),
    ("3. Skóre dostane trend, který má v trhu aspoň 3 příspěvky za posledních 7 dní. Čím víc různých autorů, tím spolehlivější.", 0),
    ("4. Čísla opište tak, jak je síť ukazuje, a do sloupce Zjištěno dejte, kdy jste je opsali. Neznámé nechte prázdné, nepište 0.", 0),
    ("5. Za týden můžete stejné odkazy vyplnit znovu s novými čísly. Import je přidá jako nový snímek, nic nezdvojí.", 0),
    ("6. Na list Karty trendů napište rozbor a nápad pro rádia. Bez nápadu se trend v ContentBrainu ukáže jako Připravit nápad.", 0),
    ("7. List Sledovaní autoři je nepovinný: autoři, kterým chcete věnovat pozornost.", 0),
    ("", 0),
    ("Pravidla", 1),
    ("Povinné sloupce mají hvězdičku. Řádek bez nich import vypíše a přeskočí.", 0),
    ("Česko, Slovensko a svět (WORLD) se vedou zvlášť. Příspěvek z Česka patří do CZ, i když trend přišel ze světa.", 0),
    ("Před použitím nápadu je vždy nutné ověřit práva k hudbě, záběrům i nápadu.", 0),
    ("YouTube čísla z API se do skóre nepočítají. Ručně opsaný příspěvek z YouTube se počítá.", 0),
    ("", 0),
    ("Import", 1),
    ("python3 trendwatcher/cli.py import tabulka.xlsx      list Příspěvky", 0),
    ("python3 trendwatcher/cli.py cards tabulka.xlsx       list Karty trendů", 0),
    ("python3 trendwatcher/cli.py watchlist tabulka.xlsx   list Sledovaní autoři", 0),
]


def _ref(col, row):
    s = ""
    col += 1
    while col:
        col, r = divmod(col - 1, 26)
        s = chr(65 + r) + s
    return f"{s}{row}"


def _cell(col, row, text, style=0):
    st = f' s="{style}"' if style else ""
    return f'<c r="{_ref(col, row)}" t="inlineStr"{st}><is><t xml:space="preserve">{escape(str(text))}</t></is></c>'


def _sheet(rows, widths, freeze=False, validations=(), styles=None):
    cols = "".join(f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"{f" style={chr(34)}{styles[i]}{chr(34)}" if styles and styles[i] else ""}/>'
                   for i, w in enumerate(widths))
    pane = ('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            if freeze else '<sheetViews><sheetView workbookViewId="0"/></sheetViews>')
    body = "".join(f'<row r="{r}">{"".join(cells)}</row>' for r, cells in rows)
    dv = ""
    if validations:
        dv = f'<dataValidations count="{len(validations)}">' + "".join(
            f'<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Neznámá hodnota" error="Vyberte hodnotu z nabídky." sqref="{sq}">'
            f'<formula1>{f}</formula1></dataValidation>' for sq, f in validations) + "</dataValidations>"
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'{pane}<cols>{cols}</cols><sheetData>{body}</sheetData>{dv}</worksheet>')


STYLES = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
          '<numFmts count="2"><numFmt numFmtId="164" formatCode="d.m.yyyy"/><numFmt numFmtId="165" formatCode="d.m.yyyy h:mm"/></numFmts>'
          '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font>'
          '<font><b/><sz val="13"/><name val="Calibri"/></font></fonts>'
          '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
          '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF5"/></patternFill></fill></fills>'
          '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
          '<cellXfs count="6"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf fontId="2" applyFont="1"/>'
          '<xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/>'
          '<xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>')


def write(path):
    """Zapíše prázdnou vyplňovací tabulku. Vrací cestu."""
    sheets = [("Návod", _sheet([(i + 1, [_cell(0, i + 1, t, 2 if h else 0)] if t else []) for i, (t, h) in enumerate(GUIDE)], [120]))]
    names = list(LISTS)
    for kind in ("import", "cards", "watchlist"):
        title, cols = SHEETS[kind]
        head = [_cell(i, 1, h + (" *" if req else ""), 1) for i, (h, _, req, _, _) in enumerate(cols)]
        val = [(f"{_ref(i, 2)}:{_ref(i, ROWS)}", f"Seznamy!${_ref(names.index(lst), 2)[:-1]}$2:${_ref(names.index(lst), 2)[:-1]}${len(LISTS[lst]) + 1}")
               for i, (_, _, _, _, lst) in enumerate(cols) if lst]
        styles = [3 if DATES.get(f) == "date" else 4 if DATES.get(f) == "datetime" else 0 for _, f, *_ in cols]
        widths = [max(12, min(40, len(h) + 4)) if f not in ("url", "trend", "title", "radio_concept", "radio_why", "profile_url") else 32 for h, f, *_ in cols]
        sheets.append((title, _sheet([(1, head)], widths, True, val, styles)))
    # Návod ke sloupcům: list pod listem Návod, aby hlavičky vyplňovacích listů zůstaly jen hlavičkami
    help_rows = [(1, [_cell(0, 1, "List", 1), _cell(1, 1, "Sloupec", 1), _cell(2, 1, "Povinný", 1), _cell(3, 1, "Co do něj patří", 1)])]
    n = 2
    for kind in ("import", "cards", "watchlist"):
        title, cols = SHEETS[kind]
        for h, _, req, note, _ in cols:
            help_rows.append((n, [_cell(0, n, title), _cell(1, n, h), _cell(2, n, "ano" if req else ""), _cell(3, n, note, 5)]))
            n += 1
    sheets.insert(1, ("Sloupce", _sheet(help_rows, [18, 22, 9, 90], True)))
    depth = max(len(v) for v in LISTS.values())
    list_rows = [(1, [_cell(i, 1, k, 1) for i, k in enumerate(names)])] + [
        (r + 2, [_cell(i, r + 2, LISTS[k][r][0]) for i, k in enumerate(names) if r < len(LISTS[k])]) for r in range(depth)]
    sheets.append(("Seznamy", _sheet(list_rows, [18] * len(names))))

    wb_sheets = "".join(f'<sheet name="{escape(t)}" sheetId="{i + 1}" r:id="rId{i + 1}"{" state=" + chr(34) + "hidden" + chr(34) if t == "Seznamy" else ""}/>'
                        for i, (t, _) in enumerate(sheets))
    rels = "".join(f'<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i + 1}.xml"/>'
                   for i in range(len(sheets)))
    rels += f'<Relationship Id="rId{len(sheets) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    over = "".join(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                   for i in range(len(sheets)))
    files = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                               '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                               '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + over + "</Types>",
        "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                           f'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>{wb_sheets}</sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                      + rels + "</Relationships>",
        "xl/styles.xml": STYLES,
    }
    for i, (_, xml) in enumerate(sheets):
        files[f"xl/worksheets/sheet{i + 1}.xml"] = xml
    fixed = (2026, 1, 1, 0, 0, 0)  # pevné časy v zipu: stejná tabulka dá stejný soubor
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, xml in files.items():
            z.writestr(zipfile.ZipInfo(name, fixed), xml, zipfile.ZIP_DEFLATED)
    return path


def _value(field, lst, v):
    """Hodnota buňky na text, jaký čeká import. Prázdná buňka zůstává prázdná."""
    if v is None or v == "":
        return ""
    if field in DATES and isinstance(v, (int, float)) and not isinstance(v, bool):
        from xlsx import excel_datetime  # noqa: E402  (pipeline/xlsx.py, cestu přidá read_rows)
        dt = excel_datetime(v)
        if DATES[field] == "date":
            return dt.date().isoformat()
        return dt.replace(tzinfo=PRAGUE).isoformat()  # čas v tabulce je pražský
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, float) and v.is_integer() and field != "market_confidence":
        v = int(v)
    text = str(v).strip()
    if field == "market_confidence":
        text = text.replace(",", ".")
    if lst:
        for label, code in LISTS[lst]:
            if text.casefold() in (label.casefold(), code.casefold()):
                return code
    return text


def rows_from_sheet(rows, kind):
    """Řádky listu (slovníky podle české hlavičky) na slovníky polí importu; hvězdička u hlavičky se ignoruje."""
    cols = SHEETS[kind][1]
    out = []
    for r in rows:
        by = {str(k).rstrip(" *").strip().casefold(): v for k, v in r.items() if k is not None and k != "_radek"}
        d = {f: _value(f, lst, by.get(h.casefold())) for h, f, _, _, lst in cols}
        if "_radek" in r:
            d["_radek"] = r["_radek"]
        out.append(d)
    return out
