# Přenos aktuálního dashboardu do firemního Claude

Platí pro **main od verze 0.38.1**. Typovaný artifact se nepřesouvá: se svolením správce vznikne nový Dashboard, do kterého se přenesou stránka a schválená data. Tento postup sám publikaci nepovoluje.

## Předpoklady

- Přístup k aktuálnímu kódu a Python 3.
- Firemní prostředí podporující typ Dashboard a jeho rozhraní `dash` a d3 v7.
- Schválené soubory skutečných dat. Nejsou v gitu; ukázkové JSON nejsou náhradou skutečného archivu.
- Ověření, že se firemní data smějí do zvoleného prostředí nahrát. Klíče se do balíčku nevkládají.

## 1. Zabal všechny závislosti

V kořeni checkoutu vytvoř novou dočasnou složku a zkopíruj zdroje, které `pack.py` čte z pracovního adresáře:

```bash
BALIK=$(mktemp -d)
cp dashboard/index.html dashboard/rn-viz.js dashboard/rn-tw.js dashboard/rn-cb.js dashboard/anime.js "$BALIK/"
```

Spusť balení v této složce (cesta ke skriptu se odvodí z kořene checkoutu):

```bash
python3 - "$BALIK" <<'PY2'
import pathlib, subprocess, sys
subprocess.run([sys.executable, str(pathlib.Path('dashboard/pack.py').resolve())], cwd=sys.argv[1], check=True)
PY2
```

Vznikne **sedm** dokumentů: `index.json`, `rn.css.json`, `rn.js.json`, `rn-viz.js.json`, `rn-tw.js.json`, `rn-cb.js.json` a `anime.json`. Každý musí být pod 256 kB. Pouhá kopie `index.html` nestačí. `d3-force.js` je jen pro lokální náhled; hostovaný Dashboard poskytuje d3 v7 sám.

## 2. Připrav skutečná data

Z posledního schváleného `data/clean/<datum>/dashboard/` přenes `content.json`, `accounts.json`, `sources.json` a `runs.json`, pokud existují. Pro témata přenes také schválený snímek `tagy.json`; pro TrendWatcher odpovídající export `trendwatcher.json`. Chybějící doplňkové sady mají prázdný stav a nenahrazují se ukázkami.

Archiv lze znovu importovat příkazem `python3 pipeline/import_archiv.py <archiv.xlsx>` a normalizovat `python3 pipeline/normalize.py <datum>`. Před nahráním ověř `kontrola.json`: žádné doménové chyby, čerstvost po řádcích a skutečně schválený výřez. Stav `partial` není úplné čerstvé pokrytí.

Distribuci dodá archiv jen volitelným sloupcem „Placená podpora“ (ano/ne) nebo „Distribuce“ (organická/placená); bez něj zůstává neznámá. Dashboard takové příspěvky hodnotí s upozorněním, že organika není ověřená; z výkonu proti obvyklému vypadne jen prokazatelně placený obsah (`paid=true`). Tuto informaci nedoplňuj odhadem.

## 3. Se souhlasem založ artifact

1. Vytvoř nový artifact typu Dashboard.
2. Schválené datové soubory nahraj jako assets a pro každý vytvoř `datasets/<id>` se zdrojem souboru a datem aktualizace. Rozsahy dat a demo/real status přiznej.
3. Hodnotu `text` z každého zabaleného dokumentu zapiš do příslušného souboru: `files/index.html`, `files/rn.css`, `files/rn.js`, `files/rn-viz.js`, `files/rn-tw.js`, `files/rn-cb.js`, `files/anime.js`. Při změnách existujících dokumentů používej aktuální `if_version`.
4. Zachovej pořadí skriptů v zabaleném HTML: Anime.js, hlavní skript, vizualizace (`rn-viz.js`), TrendWatcher, ContentBrain.

## 4. Ověř skutečný běh

- Žádné chyby načtení ani chybějící externí skripty.
- Počty a souhrny odpovídají přenesenému vstupu, ne číslům z ukázkové sady.
- Fungují filtry, obsah, reporty a mobilní rozložení; doplňkové nástroje mají data nebo pravdivý prázdný stav.
- Neznámá distribuce a různá data měření jsou viditelná. Výběr historického období neslibuje historické snímky, které neexistují.
- Nedostupný typ Dashboard, runtime nebo zdrojová data jsou překážka k dořešení; samotné zabalení neprokazuje úspěšný přenos.

Lokální náhled: `python3 dashboard/nahled.py <složka_s_datovými_sadami> <výstup.html>`. Jeho výstup obsahuje data a do gitu nepatří. Firemní artifact ani jeho oprávnění nebyly tímto návodem automaticky vytvořeny.
