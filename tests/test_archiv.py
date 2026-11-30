#!/usr/bin/env python3
"""Regresní testy importu archivu (pipeline/import_archiv.py, pipeline/xlsx.py): python3 tests/test_archiv.py

Vzorek je vymyšlený a anonymní; má stejné sloupce a stejné zvláštnosti jako skutečný export.
"""
import json
import os
import sys
import tempfile
import unittest
import zipfile
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))

import import_archiv  # noqa: E402
import normalize  # noqa: E402
import schema  # noqa: E402
import xlsx  # noqa: E402
import doplnky  # noqa: E402

D = 46329  # 2026-11-03 jako excelové pořadové číslo dne
LABELS = {"stitky": {"goal": {"#objevovani": "discovery"}}}


def fb(**o):
    r = {"Stanice": "Rádio A", "Stránka": "Rádio A", "Publikováno": D - 2 + 0.5, "Datum vydání": D - 2, "Typ obsahu": "foto",
         "Text (prvních 300 znaků)": "Ranní show #objevovani", "Odkaz": "https://www.facebook.com/photo.php?fbid=111&set=a.1&type=3",
         "Interakce": 12, "Reakce celkem": 10, "Komentáře": 2, "Sdílení": None, "Prokliky": None,
         "Zhlédnutí videa (za život)": None, "Čas sledování (s)": None, "Měřeno k": D}
    r.update(o)
    return r


def ig(**o):
    r = {"Stanice": "Rádio A", "Účet": "Rádio A", "Sledujících účtu": 1000, "Publikováno": D - 1 + 0.3, "Typ obsahu": "FEED",
         "Typ média": "CAROUSEL_ALBUM", "Text (prvních 300 znaků)": "Soutěž", "Odkaz": "https://www.instagram.com/p/AbC123/",
         "Dosah": 400, "Zhlédnutí": 900, "Interakce": 50, "To se mi líbí": 30, "Komentáře": 5, "Uložení": 3, "Sdílení": 2, "Měřeno k": D}
    r.update(o)
    return r


def yt(**o):
    r = {"Stanice": "Rádio A", "Kanál": "Rádio A", "Název videa": "Klip", "Publikováno": D - 30 + 0.7, "Délka (s)": 200, "Typ obsahu": "klip",
         "Odkaz": "https://www.youtube.com/watch?v=vid_1", "Zhlédnutí celkem (za život videa)": 5000, "To se mi líbí celkem": 80,
         "Komentáře celkem": 4, "Statistiky k": D - 3 + 0.5, "Zhlédnutí": 100, "Minuty sledování": 150.0, "Interakce": 3,
         "To se mi líbí": 2, "Komentáře": 1, "Sdílení": 0, "Dokoukanost (%)": 45.5}
    r.update(o)
    return r


def write_xlsx(path, sheets):
    """Minimální .xlsx (vložené řetězce), aby šlo otestovat čtení bez openpyxl."""
    def cell(ci, ri, v):
        ref = chr(65 + ci) + str(ri)
        if v is None:
            return ""
        if isinstance(v, bool):
            return f'<c r="{ref}" t="b"><v>{int(v)}</v></c>'
        if isinstance(v, (int, float)):
            return f'<c r="{ref}"><v>{v}</v></c>'
        return f'<c r="{ref}" t="inlineStr"><is><t>{escape(v)}</t></is></c>'
    with zipfile.ZipFile(path, "w") as z:
        names = list(sheets)
        z.writestr("xl/workbook.xml", '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                   'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
                   + "".join(f'<sheet name="{n}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, n in enumerate(names)) + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   + "".join(f'<Relationship Id="rId{i + 1}" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(len(names))) + "</Relationships>")
        for i, n in enumerate(names):
            rows = sheets[n]
            header = list(rows[0])
            body = [f'<row r="1">{"".join(cell(c, 1, h) for c, h in enumerate(header))}</row>']
            body += [f'<row r="{ri}">{"".join(cell(c, ri, r.get(h)) for c, h in enumerate(header))}</row>' for ri, r in enumerate(rows, 2)]
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml", '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
                       + "".join(body) + "</sheetData></worksheet>")


class TestXlsx(unittest.TestCase):
    def test_reads_sheets_types_and_empty_cells(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "a.xlsx")
            write_xlsx(p, {"Facebook": [fb(), fb(Odkaz="x", **{"Reakce celkem": 0})]})
            rows = xlsx.read_sheets(p)["Facebook"]
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["Reakce celkem"], 10)
        self.assertIsNone(rows[0]["Sdílení"])
        self.assertEqual(rows[1]["Reakce celkem"], 0)
        self.assertEqual(xlsx.excel_date(rows[0]["Měřeno k"]), "2026-11-03")
        self.assertEqual(xlsx.excel_date(rows[0]["Publikováno"]), "2026-11-01")


class TestConvert(unittest.TestCase):
    def convert(self, **sheets):
        base = {"Facebook": [fb()], "Instagram": [ig()], "YouTube": [yt()]}
        base.update(sheets)
        return import_archiv.convert(base, LABELS)

    def test_rows_match_schema(self):
        content, problems, summary = self.convert()
        self.assertEqual(schema.validate("content", content), [])
        self.assertTrue(all(r.get("paid") is None for r in content))  # bez sloupce placené podpory je distribuce neznámá
        self.assertEqual(sum("sloupec „Placená podpora“ chybí" in p["problem"] for p in problems), 3)
        self.assertEqual(summary["Facebook"]["distribuce"], {"placene": 0, "organicke": 0, "nezname": 1})
        self.assertEqual({s: v["prispevku"] for s, v in summary.items()}, {"Facebook": 1, "Instagram": 1, "YouTube": 1})

    def test_facebook_has_no_reach_and_keeps_missing_shares_na(self):
        content, problems, _ = self.convert()
        f = next(r for r in content if r["platform"] == "Facebook")
        self.assertEqual((f["id"], f["mediaType"], f["reach"], f["views"]), ("facebook-111", "photo", None, None))
        self.assertEqual((f["likes"], f["comments"], f["shares"]), (10, 2, None))
        self.assertEqual((f["goal"], f["published"], f["fetchedAt"], f["ageDays"]), ("discovery", "2026-11-01", "2026-11-03", 2))
        self.assertTrue(any("bez sdílení" in p["problem"] for p in problems))

    def test_facebook_types_and_video_views(self):
        rows = [fb(**{"Typ obsahu": "status", "Odkaz": "https://www.facebook.com/123/posts/pfbidX1"}),
                fb(**{"Typ obsahu": "video", "Odkaz": "https://www.facebook.com/reel/77/", "Zhlédnutí videa (za život)": 500, "Čas sledování (s)": 2500}),
                fb(**{"Typ obsahu": "created_event", "Odkaz": "https://www.facebook.com/events/88/"})]
        content, _, _ = self.convert(Facebook=rows)
        by = {r["id"]: r for r in content if r["platform"] == "Facebook"}
        self.assertEqual(by["facebook-pfbidX1"]["mediaType"], "text")
        self.assertEqual((by["facebook-77"]["mediaType"], by["facebook-77"]["views"], by["facebook-77"]["avgWatchS"]), ("reel", 500, 5.0))
        self.assertEqual(by["facebook-88"]["mediaType"], "link")

    def test_cross_posted_facebook_post_stays_with_owner_page(self):
        link = "https://www.facebook.com/900/posts/555"
        rows = [fb(Stránka="Rádio A", Odkaz="https://www.facebook.com/900/posts/1"), fb(Stránka="Rádio A", Odkaz="https://www.facebook.com/900/posts/2"),
                fb(Stanice="Rádio B", Stránka="Rádio B", Odkaz=link), fb(Stránka="Rádio A", Odkaz=link)]
        content, problems, _ = self.convert(Facebook=rows)
        dup = [r for r in content if r["id"] == "facebook-555"]
        self.assertEqual([(r["radio"], r["account"]) for r in dup], [("Rádio A", "Rádio A")])
        self.assertEqual(schema.validate("content", content), [])
        self.assertTrue(any("dvou stránkách" in p["problem"] for p in problems))

    def test_instagram_uses_components_not_archive_total(self):
        content, problems, _ = self.convert(Instagram=[ig(Interakce=99)])
        i = next(r for r in content if r["platform"] == "Instagram")
        self.assertEqual((i["id"], i["mediaType"], i["reach"], i["views"]), ("instagram-AbC123", "carousel", 400, 900))
        self.assertEqual((i["likes"], i["comments"], i["saves"], i["shares"]), (30, 5, 3, 2))
        self.assertTrue(any("Interakce" in p["problem"] for p in problems))

    def test_youtube_lifetime_values_and_skipped_rows(self):
        rows = [yt(), yt(Odkaz="https://www.youtube.com/watch?v=gone", Publikováno=None, **{"Název videa": None}),
                yt(Odkaz="https://www.youtube.com/watch?v=neg", **{"To se mi líbí": -2, "Typ obsahu": "short", "Zhlédnutí": 9000})]
        content, problems, _ = self.convert(YouTube=rows)
        by = {r["id"]: r for r in content if r["platform"] == "YouTube"}
        self.assertEqual(set(by), {"youtube-vid_1", "youtube-neg"})
        v = by["youtube-vid_1"]
        self.assertEqual((v["mediaType"], v["views"], v["likes"], v["comments"], v["reach"]), ("long", 5000, 80, 4, None))
        self.assertEqual((v["avgWatchS"], v["completion"], v["fetchedAt"], v["ageDays"]), (90.0, 0.455, "2026-10-31", 27))
        self.assertNotIn("shares", v)
        self.assertEqual(by["youtube-neg"]["mediaType"], "short")
        text = " ".join(p["problem"] for p in problems)
        self.assertIn("bez názvu", text)
        self.assertIn("záporné", text)
        self.assertIn("vyšší než celková", text)

    def test_paid_column_values(self):
        posts = [fb(Odkaz=f"https://www.facebook.com/photo.php?fbid={i}", **{"Placená podpora": v}) for i, v in
                 enumerate(["ano", "Ne", None, "", "podpořený", True, 0, "možná"], 1)]
        content, problems, summary = self.convert(Facebook=posts, Instagram=[ig(Distribuce="organická"), ig(Odkaz="https://www.instagram.com/p/X2/", Distribuce="Placená")])
        paid = {r["id"]: r["paid"] for r in content}
        self.assertEqual([paid[f"facebook-{i}"] for i in range(1, 9)], [True, False, None, None, True, True, False, None])
        self.assertEqual((paid["instagram-AbC123"], paid["instagram-X2"]), (False, True))
        self.assertEqual(summary["Facebook"]["distribuce"], {"placene": 3, "organicke": 2, "nezname": 3})
        self.assertTrue(any("neznámé hodnoty placené podpory {'možná': 1}" in p["problem"] for p in problems))
        self.assertFalse(any(p["list"] in ("Facebook", "Instagram") and "Placená podpora“ chybí" in p["problem"] for p in problems))
        self.assertEqual(schema.validate("content", content), [])

    def test_goal_column_values(self):
        posts = [fb(Odkaz=f"https://www.facebook.com/photo.php?fbid={i}", **{"Cíl": v}) for i, v in
                 enumerate(["Objevování", "komunita", "VERNOST", "loyalty", None, "", "propagace"], 1)]
        posts.append(fb(Odkaz="https://www.facebook.com/photo.php?fbid=8", **{"Cíl": "Pozornost", "Text (prvních 300 znaků)": "#objevovani"}))
        posts.append(fb(Odkaz="https://www.facebook.com/photo.php?fbid=9", **{"Cíl": None, "Text (prvních 300 znaků)": "Ahoj #objevovani"}))
        content, problems, summary = self.convert(Facebook=posts)
        goal = {r["id"]: r["goal"] for r in content}
        self.assertEqual([goal[f"facebook-{i}"] for i in range(1, 10)],
                         ["discovery", "community", "loyalty", "loyalty", "discovery", "discovery", None, "attention", "discovery"])  # prázdná buňka = štítek v textu
        self.assertEqual(summary["Facebook"]["cile"], {"attention": 1, "community": 1, "discovery": 4, "loyalty": 2, "neznámý": 1})
        self.assertTrue(any("neznámé hodnoty cíle {'propagace': 1}" in p["problem"] for p in problems))
        self.assertTrue(any(p["list"] == "Instagram" and "sloupec „Cíl“ chybí" in p["problem"] for p in problems))
        self.assertFalse(any(p["list"] == "Facebook" and "sloupec „Cíl“ chybí" in p["problem"] for p in problems))
        self.assertEqual(schema.validate("content", content), [])

    def test_facebook_reach_column(self):
        posts = [fb(Odkaz=f"https://www.facebook.com/photo.php?fbid={i}", Dosah=v) for i, v in enumerate([1200, "350", None, "", -5, "hodně", 0], 1)]
        content, problems, summary = self.convert(Facebook=posts)
        reach = {r["id"]: r["reach"] for r in content}
        self.assertEqual([reach[f"facebook-{i}"] for i in range(1, 8)], [1200, 350, None, None, None, None, 0])
        self.assertEqual(summary["Facebook"]["sDosahem"], 3)
        self.assertTrue(any("2 příspěvků má nečíselný nebo záporný dosah" in p["problem"] for p in problems))
        self.assertFalse(any("sloupec „Dosah“ chybí" in p["problem"] for p in problems))
        self.assertEqual(schema.validate("content", content), [])
        _, without, _ = self.convert(Facebook=[fb()])
        self.assertTrue(any(p["list"] == "Facebook" and "sloupec „Dosah“ chybí" in p["problem"] for p in without))

    def test_retention_columns(self):
        reels = [ig(**{"Typ média": "VIDEO", "Odkaz": f"https://www.instagram.com/reel/R{i}/", "Délka (s)": d, "Průměrná doba sledování (s)": w, "Míra přeskočení (%)": sk})
                 for i, (d, w, sk) in enumerate([(30, 12, 35), ("45,5", None, None), (0, -3, 140), (None, "x", "")], 1)]
        photo = ig(**{"Odkaz": "https://www.instagram.com/p/F1/", "Délka (s)": 30, "Průměrná doba sledování (s)": 9, "Míra přeskočení (%)": 10})
        fbv = [fb(**{"Typ obsahu": "video", "Odkaz": "https://www.facebook.com/reel/7/", "Zhlédnutí videa (za život)": 100, "Čas sledování (s)": 800, "Délka (s)": 20}),
               fb(**{"Odkaz": "https://www.facebook.com/photo.php?fbid=8", "Délka (s)": 20})]
        content, problems, summary = self.convert(Instagram=reels + [photo], Facebook=fbv)
        by = {r["id"]: r for r in content}
        self.assertEqual([(by[f"instagram-R{i}"].get("durationS"), by[f"instagram-R{i}"].get("avgWatchS"), by[f"instagram-R{i}"].get("skipRate")) for i in range(1, 5)],
                         [(30, 12, 0.35), (45.5, None, None), (None, None, None), (None, None, None)])
        self.assertEqual((by["instagram-F1"].get("durationS"), by["instagram-F1"].get("skipRate")), (None, None), "fotka nemá retenci")
        self.assertEqual((by["facebook-7"]["durationS"], by["facebook-7"]["avgWatchS"], by["facebook-8"].get("durationS")), (20, 8.0, None))
        self.assertEqual((summary["Instagram"]["videi"], summary["Instagram"]["sRetenci"], summary["Instagram"]["sPreskocenim"]), (4, 1, 1))
        self.assertEqual(summary["Facebook"]["sRetenci"], 1)
        self.assertTrue(any("1 videí má ve sloupci „Délka (s)“ neplatnou" in p["problem"] for p in problems))
        self.assertTrue(any("2 videí má ve sloupci „Průměrná doba sledování (s)“ neplatnou" in p["problem"] for p in problems))
        self.assertTrue(any("1 videí má ve sloupci „Míra přeskočení (%)“ neplatnou" in p["problem"] for p in problems))
        self.assertFalse(any("křivka retence" in p["problem"] and "chybí" in p["problem"] for p in problems))
        self.assertEqual(schema.validate("content", content), [])
        _, without, _ = self.convert()
        self.assertTrue(any(p["list"] == "Instagram" and "sloupce „Délka (s)“, „Průměrná doba sledování (s)“, „Míra přeskočení (%)“ chybí" in p["problem"] for p in without))
        self.assertTrue(any(p["list"] == "Facebook" and "sloupec „Délka (s)“ chybí" in p["problem"] for p in without))

    def test_thumbnail_column_and_youtube_thumbnail(self):
        content, problems, summary = self.convert(Instagram=[ig(**{"Náhled": "https://cdn.example/a.jpg"}), ig(**{"Odkaz": "https://www.instagram.com/p/B2/", "Náhled": "javascript:x"})])
        by = {r["id"]: r for r in content}
        self.assertEqual((by["instagram-AbC123"]["thumbUrl"], by["instagram-B2"].get("thumbUrl")), ("https://cdn.example/a.jpg", None))
        self.assertEqual(by["youtube-vid_1"]["thumbUrl"], "https://i.ytimg.com/vi/vid_1/mqdefault.jpg")
        self.assertTrue(any(p["list"] == "Instagram" and "1 náhledů není odkaz" in p["problem"] for p in problems))
        self.assertTrue(any(p["list"] == "Facebook" and "sloupec „Náhled“ chybí" in p["problem"] for p in problems))
        self.assertEqual((summary["Instagram"]["sNahledem"], summary["YouTube"]["sNahledem"]), (1, 1))

    def test_extra_sheet_fills_blank_cells_only(self):
        reel = lambda i, **o: ig(**{"Typ média": "VIDEO", "Odkaz": f"https://www.instagram.com/reel/R{i}/", **o})
        sheets = {"Facebook": [fb()], "Instagram": [reel(1), reel(2, **{"Délka (s)": 40}), reel(3)], "YouTube": [yt()]}
        extra = {"Instagram": [
            {"Odkaz": "https://www.instagram.com/reel/R1/ ", "Délka (s)": 30, "Průměrná doba sledování (s)": "12,5", "Míra přeskočení (%)": 35, "Náhled": "https://cdn.example/r1.jpg"},
            {"Odkaz": "https://www.instagram.com/reel/R2/", "Délka (s)": 45, "Průměrná doba sledování (s)": 10},
            {"Odkaz": "https://www.instagram.com/reel/R9/", "Délka (s)": 20},
            {"Odkaz": "https://www.instagram.com/reel/R3/", "Délka (s)": None}]}
        merged, report, extra_problems = import_archiv.merge_extra(sheets, extra)
        self.assertNotIn("Délka (s)", sheets["Instagram"][0], "vstup se nemění")
        content, problems, _ = import_archiv.convert(merged, LABELS)
        by = {r["id"]: r for r in content}
        r1, r2, r3 = by["instagram-R1"], by["instagram-R2"], by["instagram-R3"]
        self.assertEqual((r1["durationS"], r1["avgWatchS"], r1["skipRate"], r1["thumbUrl"]), (30, 12.5, 0.35, "https://cdn.example/r1.jpg"))
        self.assertEqual((r2["durationS"], r2["avgWatchS"]), (40, 10), "archiv má přednost, prázdné doplní")
        self.assertEqual(r3.get("durationS"), None)
        self.assertEqual(report["Instagram"], {"radku": 3, "doplnenoBunek": 5, "rozporu": 1, "mimoArchiv": 1})
        self.assertTrue(any("1 buněk se liší od archivu" in p["problem"] for p in extra_problems))
        self.assertTrue(any("1 řádků má odkaz, který v archivu není" in p["problem"] for p in extra_problems))
        self.assertFalse(any(p["list"] == "Instagram" and "chybí, u videí nevznikne" in p["problem"] for p in problems), "sloupce z doplňků se počítají jako přítomné")
        self.assertEqual(schema.validate("content", content), [])

    def test_extra_sheet_round_trip(self):
        content = [{"platform": "Instagram", "mediaType": "reel", "url": "https://www.instagram.com/reel/A/", "account": "A", "publishedAt": "2026-11-02T10:00", "title": "x", "skipRate": 0.35},
                   {"platform": "Instagram", "mediaType": "photo", "url": "https://www.instagram.com/p/B/", "account": "A", "publishedAt": "2026-11-02T11:00"},
                   {"platform": "Facebook", "mediaType": "reel", "url": "https://www.facebook.com/reel/7/", "account": "A", "publishedAt": "2026-11-01T10:00"},
                   {"platform": "Facebook", "mediaType": "reel", "url": "https://www.facebook.com/reel/8/", "account": "A", "publishedAt": "2026-06-01T10:00"}]
        cut = [{"url": r["url"]} for r in content[:3]]
        sheets, counts = doplnky.build(content, cut)
        self.assertEqual(counts, {"Instagram": 1, "Facebook": 1}, "jen videa z výřezu")
        _, all_counts = doplnky.build(content, cut, everything=True)
        self.assertEqual(all_counts["Instagram"], 2)
        with tempfile.TemporaryDirectory() as d:
            path = xlsx.write_sheets(os.path.join(d, "dopl.xlsx"), sheets)
            back = xlsx.read_sheets(path)
        self.assertEqual(back["Instagram"][0]["Odkaz"], "https://www.instagram.com/reel/A/")
        self.assertEqual(back["Instagram"][0]["Míra přeskočení (%)"], 35, "známá hodnota předvyplněná v procentech")
        fb_head = next(h for name, h, *_ in sheets if name == "Facebook")
        self.assertEqual(fb_head[-2:], ["Délka (s)", "Náhled"], "prázdné sloupce k vyplnění jsou v hlavičce")

    def test_changed_export_format_skips_sheet(self):
        bad = [{k: v for k, v in yt().items() if k != "Statistiky k"}]
        content, problems, summary = self.convert(YouTube=bad)
        self.assertNotIn("YouTube", summary)
        self.assertFalse(any(r["platform"] == "YouTube" for r in content))
        self.assertTrue(any("chybí sloupce" in p["problem"] for p in problems))

    def test_deterministic(self):
        self.assertEqual(json.dumps(self.convert()), json.dumps(self.convert()))


def reach_row(**o):
    r = {"Stanice": "Rádio A", "Účet": "Rádio A", "Síť": "Instagram", "Od": D - 6, "Do": D, "Unikátní dosah": 5200, "Zdroj": "Meta Business Suite"}
    r.update(o)
    return r


class TestUniqueReach(unittest.TestCase):
    def setUp(self):
        self.content, _, _ = import_archiv.convert({"Facebook": [fb()], "Instagram": [ig()], "YouTube": [yt()]}, LABELS)

    def reach(self, rows):
        problems = []
        return import_archiv.unique_reach(rows, self.content, problems), problems

    def test_entry_attaches_to_account_without_summing(self):
        out, problems = self.reach([reach_row(), reach_row(Od="1. 10. 2026", Do="2026-10-31", **{"Unikátní dosah": 18000, "Zdroj": None})])
        self.assertEqual(problems, [])
        self.assertEqual(out[("Rádio A", "Instagram")], [
            {"account": "Rádio A", "from": "2026-10-01", "to": "2026-10-31", "value": 18000},
            {"account": "Rádio A", "from": "2026-10-28", "to": "2026-11-03", "value": 5200, "source": "Meta Business Suite"}])
        acc = import_archiv.accounts({"Instagram": [ig()]}, self.content, out)
        ig_acc = next(a for a in acc if a["platform"] == "Instagram")
        self.assertEqual(len(ig_acc["uniqueReach"]), 2)
        self.assertNotIn("uniqueReach", next(a for a in acc if a["platform"] == "Facebook"))
        self.assertEqual(schema.validate("accounts", acc), [])

    def test_bad_rows_are_skipped_and_reported(self):
        out, problems = self.reach([
            reach_row(Síť="TikTak"), reach_row(Od=D, Do=D - 1), reach_row(**{"Unikátní dosah": "hodně"}),
            reach_row(Účet="Cizí účet"), reach_row(**{"Unikátní dosah": -5}),
            reach_row(Síť="Facebook"), reach_row(Síť="Facebook", **{"Unikátní dosah": 9999}),
            reach_row(Síť="YouTube", **{"Unikátní dosah": 700}), reach_row(Síť="YouTube", **{"Unikátní dosah": 700})])
        self.assertEqual(list(out), [("Rádio A", "YouTube")], "duplikát se stejnou hodnotou je v pořádku, rozpor ne")
        text = " ".join(p["problem"] for p in problems)
        for why in ("neznámá síť", "chybné období", "nečíselný nebo záporný", "účet bez příspěvků", "rozporné hodnoty"):
            self.assertIn(why, text)

    def test_missing_columns_and_absent_sheet(self):
        self.assertEqual(self.reach(None), ({}, []))
        out, problems = self.reach([{"Stanice": "Rádio A", "Síť": "Instagram", "Unikátní dosah": 5}])
        self.assertEqual(out, {})
        self.assertIn("chybí sloupce", problems[0]["problem"])

    def test_extra_table_sheet_round_trip(self):
        accounts = [{"radio": "Rádio A", "platform": "Instagram", "uniqueReach": [{"account": "Rádio A", "from": "2026-09-01", "to": "2026-09-30", "value": 9000, "source": "MBS"}]}]
        sheets, counts = doplnky.build(self.content, self.content, accounts=accounts)
        head, rows = next((h, r) for name, h, r, *_ in sheets if name == import_archiv.REACH_SHEET)
        self.assertEqual(head, list(doplnky.REACH_HEAD))
        self.assertEqual(counts[import_archiv.REACH_SHEET], 3 * 3 + 1, "3 účty × 3 navržená období + dřívější září")
        ig_rows = [r for r in rows if r[2] == "Instagram"]
        self.assertIn(["Rádio A", "Rádio A", "Instagram", "2026-09-01", "2026-09-30", 9000, "MBS"], ig_rows)
        self.assertIn(["Rádio A", "Rádio A", "Instagram", "2026-10-01", "2026-10-31", None, None], ig_rows, "poslední celý měsíc ke dni dat")
        with tempfile.TemporaryDirectory() as d:
            back = xlsx.read_sheets(xlsx.write_sheets(os.path.join(d, "dopl.xlsx"), sheets))[import_archiv.REACH_SHEET]
        for r in back:
            if r["Síť"] == "Instagram" and r["Od"] == "2026-10-01":
                r["Unikátní dosah"] = 21000
        out, problems = self.reach(back)
        self.assertEqual(problems, [], "prázdné navržené řádky se tiše přeskočí")
        self.assertEqual([e["value"] for e in out[("Rádio A", "Instagram")]], [9000, 21000])

    def test_empty_account_means_station_account(self):
        out, _ = self.reach([reach_row(Účet=None)])
        self.assertEqual(out[("Rádio A", "Instagram")][0]["account"], "Rádio A")


class TestNormalizeWithArchive(unittest.TestCase):
    def test_archive_flows_into_clean_content(self):
        content, problems, summary = import_archiv.convert({"Facebook": [fb()], "Instagram": [ig()], "YouTube": [yt()]}, LABELS)
        with tempfile.TemporaryDirectory() as d:
            raw = os.path.join(d, "data", "raw", "2026-11-03")
            os.makedirs(raw)
            with open(os.path.join(raw, "archiv.json"), "w", encoding="utf-8") as f:
                json.dump({"soubor": "t.xlsx", "content": content, "problemy": problems, "souhrn": summary}, f)
            rep = normalize.normalize(d, "2026-11-03", config={"stanice": ["Rádio A"]}, mapa={})
            clean = normalize.read_json(os.path.join(d, "data", "clean", "2026-11-03", "content.json"))
        self.assertEqual(rep["verdikt"], "připraveno")
        self.assertEqual(len(clean), 3)
        self.assertEqual(rep["bezJmenovatele"], {"Facebook": 1})
        source = next(s for s in rep["zdroje"] if s["id"] == "archiv")
        self.assertEqual(source["status"], "partial")  # YouTube měření je o tři dny starší
        self.assertIsNone(source["lastComplete"])
        self.assertTrue(any(p.get("zdroj") == "archiv" for p in rep["problemy"]))

    def test_paid_flag_reaches_dashboard_cut(self):
        posts = {"Facebook": [fb(**{"Placená podpora": "ano"})], "Instagram": [ig(**{"Placená podpora": "ne"})], "YouTube": [yt()]}
        content, problems, summary = import_archiv.convert(posts, LABELS)
        with tempfile.TemporaryDirectory() as d:
            raw = os.path.join(d, "data", "raw", "2026-11-03")
            os.makedirs(raw)
            with open(os.path.join(raw, "archiv.json"), "w", encoding="utf-8") as f:
                json.dump({"content": content, "problemy": problems, "souhrn": summary}, f)
            normalize.normalize(d, "2026-11-03", config={"dashboardDni": 120}, mapa={})
            cut = normalize.read_json(os.path.join(d, "data", "clean", "2026-11-03", "dashboard", "content.json"))
        paid = {r["platform"]: r.get("paid") for r in cut}
        self.assertEqual(paid, {"Facebook": True, "Instagram": False, "YouTube": None})

    def test_retention_reaches_cut_thumbnails_do_not(self):
        posts = {"Facebook": [fb()], "Instagram": [ig(**{"Typ média": "VIDEO", "Délka (s)": 30, "Průměrná doba sledování (s)": 12, "Míra přeskočení (%)": 35, "Náhled": "https://cdn.example/a.jpg"})], "YouTube": [yt()]}
        content, problems, summary = import_archiv.convert(posts, LABELS)
        with tempfile.TemporaryDirectory() as d:
            raw = os.path.join(d, "data", "raw", "2026-11-03")
            os.makedirs(raw)
            with open(os.path.join(raw, "archiv.json"), "w", encoding="utf-8") as f:
                json.dump({"content": content, "problemy": problems, "souhrn": summary}, f)
            normalize.normalize(d, "2026-11-03", config={"dashboardDni": 120}, mapa={})
            clean = os.path.join(d, "data", "clean", "2026-11-03")
            cut = normalize.read_json(os.path.join(clean, "dashboard", "content.json"))
            full = normalize.read_json(os.path.join(clean, "content.json"))
        r = next(x for x in cut if x["platform"] == "Instagram")
        self.assertEqual((r["durationS"], r["avgWatchS"], r["skipRate"]), (30, 12, 0.35))
        self.assertFalse(any("thumbUrl" in x for x in cut), "odkaz na náhled do výřezu nejde")
        self.assertEqual(sum(x.get("thumbUrl") is not None for x in full), 2)

    def test_goal_reaches_dashboard_cut(self):
        posts = {"Facebook": [fb(**{"Cíl": "Komunita"})], "Instagram": [ig()], "YouTube": [yt()]}
        content, problems, summary = import_archiv.convert(posts, LABELS)
        with tempfile.TemporaryDirectory() as d:
            raw = os.path.join(d, "data", "raw", "2026-11-03")
            os.makedirs(raw)
            with open(os.path.join(raw, "archiv.json"), "w", encoding="utf-8") as f:
                json.dump({"content": content, "problemy": problems, "souhrn": summary}, f)
            normalize.normalize(d, "2026-11-03", config={"dashboardDni": 120}, mapa={})
            cut = normalize.read_json(os.path.join(d, "data", "clean", "2026-11-03", "dashboard", "content.json"))
        self.assertEqual({r["platform"]: r.get("goal") for r in cut}, {"Facebook": "community", "Instagram": None, "YouTube": None})

    def test_facebook_reach_gives_account_rate(self):
        posts = {"Facebook": [fb(Dosah=120)], "Instagram": [ig()], "YouTube": [yt()]}
        content, problems, summary = import_archiv.convert(posts, LABELS)
        with tempfile.TemporaryDirectory() as d:
            raw = os.path.join(d, "data", "raw", "2026-11-03")
            os.makedirs(raw)
            with open(os.path.join(raw, "archiv.json"), "w", encoding="utf-8") as f:
                json.dump({"content": content, "accounts": import_archiv.accounts({"Instagram": [ig()]}, content), "problemy": problems, "souhrn": summary}, f)
            normalize.normalize(d, "2026-11-03", config={"dashboardDni": 120}, mapa={})
            cut = normalize.read_json(os.path.join(d, "data", "clean", "2026-11-03", "dashboard", "content.json"))
            acc = normalize.read_json(os.path.join(d, "data", "clean", "2026-11-03", "accounts.json"))
        self.assertEqual([r.get("reach") for r in cut if r["platform"] == "Facebook"], [120])
        fba = [a for a in acc if a["platform"] == "Facebook"]
        self.assertEqual((fba[0]["er"], fba[0]["erBasis"]), (0.1, "reach"))  # 12 reakcí ÷ 120

    def test_dashboard_cut_keeps_recent_posts_without_nulls(self):
        old = ig(Odkaz="https://www.instagram.com/p/Old1/", Publikováno=D - 200)
        content, problems, summary = import_archiv.convert({"Facebook": [fb()], "Instagram": [ig(), old], "YouTube": [yt()]}, LABELS)
        with tempfile.TemporaryDirectory() as d:
            raw = os.path.join(d, "data", "raw", "2026-11-03")
            os.makedirs(raw)
            with open(os.path.join(raw, "archiv.json"), "w", encoding="utf-8") as f:
                json.dump({"content": content, "problemy": problems, "souhrn": summary}, f)
            stale = os.path.join(d, "data", "clean", "2026-11-03", "dashboard")
            os.makedirs(stale)
            with open(os.path.join(stale, "accounts.json"), "w") as f:
                f.write("[]")
            rep = normalize.normalize(d, "2026-11-03", config={"dashboardDni": 120}, mapa={})
            full = normalize.read_json(os.path.join(d, "data", "clean", "2026-11-03", "content.json"))
            cut = normalize.read_json(os.path.join(stale, "content.json"))
            left = sorted(os.listdir(stale))
        self.assertEqual(len(full), 4)
        self.assertEqual(sorted(r["url"] for r in cut), ["https://www.facebook.com/photo.php?fbid=111&set=a.1&type=3",
                                                         "https://www.instagram.com/p/AbC123/", "https://www.youtube.com/watch?v=vid_1"])
        self.assertEqual(sorted(r["publishedAt"] for r in cut), ["2026-10-04T16:48", "2026-11-01T12:00", "2026-11-02T07:12"])
        self.assertFalse(any(v is None for r in cut for v in r.values()))
        self.assertFalse(any(k in r for r in cut for k in normalize.DASHBOARD_DROP))
        self.assertIn("id", full[0])
        self.assertTrue(all(r.get("account") for r in cut))
        self.assertEqual(rep["dashboard"]["odData"], "2026-07-06")
        self.assertEqual(normalize.hashtags("Léto #Rock a #rock, #2026 #Fajn_Rádio"), ["rock", "fajn_rádio"])
        self.assertIsNone(normalize.hashtags("bez štítků"))
        self.assertEqual(rep["dashboard"]["sady"]["content"]["radku"], 3)
        self.assertEqual(left, ["content.json", "sources.json"])  # starý výřez accounts smazán
        self.assertEqual(rep["verdikt"], "připraveno")

    def test_accounts_from_archive(self):
        sheets = {"Facebook": [fb()], "YouTube": [yt()],
                  "Instagram": [ig(), ig(Odkaz="https://www.instagram.com/p/Two/", Účet="Rádio A Region", **{"Sledujících účtu": 500}),
                                ig(Odkaz="https://www.instagram.com/p/Old/", Publikováno=D - 10,
                                   **{"Sledujících účtu": 900, "Měřeno k": D - 5})]}
        content, problems, summary = import_archiv.convert(sheets, LABELS)
        acc = import_archiv.accounts(sheets, content)
        self.assertEqual([(a["radio"], a["platform"], a["followers"]) for a in acc],
                         [("Rádio A", "Facebook", None), ("Rádio A", "Instagram", 1500), ("Rádio A", "YouTube", None)])
        self.assertEqual(schema.validate("accounts", acc), [])
        with tempfile.TemporaryDirectory() as d:
            raw = os.path.join(d, "data", "raw", "2026-11-03")
            os.makedirs(raw)
            with open(os.path.join(raw, "archiv.json"), "w", encoding="utf-8") as f:
                json.dump({"content": content, "accounts": acc, "problemy": problems}, f)
            rep = normalize.normalize(d, "2026-11-03", config={}, mapa={})
            out = normalize.read_json(os.path.join(d, "data", "clean", "2026-11-03", "accounts.json"))
            src = normalize.read_json(os.path.join(d, "data", "clean", "2026-11-03", "sources.json"))
        ig_acc = next(a for a in out if a["platform"] == "Instagram")
        self.assertEqual((ig_acc["posts30"], ig_acc["erBasis"]), (3, "reach"))
        self.assertAlmostEqual(ig_acc["er"], 0.1, places=4)  # 3 × 40 interakcí / 3 × 400 dosahu
        fb_acc = next(a for a in out if a["platform"] == "Facebook")
        self.assertEqual((fb_acc["posts30"], fb_acc["er"]), (1, None))  # Facebook bez dosahu
        self.assertEqual(rep["verdikt"], "připraveno")
        self.assertTrue(all(s["real"] for s in src))

    def test_dashboard_cut_over_limit_blocks(self):
        content, _, _ = import_archiv.convert({"Facebook": [fb()], "Instagram": [ig()], "YouTube": [yt()]}, LABELS)
        sets = {name: [] for name in normalize.SETS}
        sets["content"] = content
        files, summary, too_big = normalize.dashboard_cut(sets, "2026-11-03", 120, 0)
        self.assertEqual(list(files), ["content"])
        self.assertEqual(len(too_big), 1)

    def test_same_post_from_two_sources_counts_once_newest_wins(self):
        old = {"id": "instagram-x", "radio": "A", "platform": "Instagram", "mediaType": "photo", "published": "2026-11-01", "reach": 10, "fetchedAt": "2026-11-02"}
        new = dict(old, reach=40, fetchedAt="2026-11-03T05:00:00+00:00")
        self.assertEqual(normalize.merge_content([old], [new]), [new])
        self.assertEqual(normalize.merge_content([new], [old]), [new])


if __name__ == "__main__":
    unittest.main(verbosity=2)
