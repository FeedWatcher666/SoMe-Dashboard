# Přenos dashboardu do firemního Claude

Platí pro **main od verze 0.50**. Artifact typu Dashboard se mezi účty nepřesouvá: se svolením správce firemního Claude vznikne nový Dashboard a do něj se nahraje stránka a schválená data. Kód, pravidla (`CLAUDE.md`), agenti a skilly (`.claude/`) jdou s repozitářem. Tento postup sám publikaci nepovoluje.

## Předpoklady

- Souhlas správce, že se data rádií smějí nahrát do firemního prostředí.
- Přístup k repozitáři a Python 3. Testy běží přes Node, nebo bez něj přes JavaScriptCore (`osascript`, jen macOS).
- Firemní prostředí s typem Dashboard (rozhraní `dash`, d3 v7).
- Složka `data/` se schválenými daty. V gitu není; na jiný počítač se přenáší ručně. Ukázková data ze `dashboard/ukazkova-data/` nejsou náhrada.
- Klíče (`.env`) se do balíku ani do dashboardu nevkládají.

## 1. Balík

Hotový balík je v `data/prenos-firma/` a zabalený v `data/radia-na-sitich-prenos.zip`. Obsah popisuje `data/prenos-firma/MANIFEST.md` (verze, commit, velikosti). Balík znovu sestavíš takto:

```bash
python3 dashboard/prenos_balik.py
```

Skript zabalí stránku z aktuálního checkoutu (`git archive HEAD dashboard`, tedy bez necommitnutých změn), spustí výpočtové testy, zkontroluje limit 256 kB na dokument a zkopíruje datové sady uvedené níže.

### Stránka: devět dokumentů (`stranka/`)

| Zabalený soubor | Dokument v úložišti | Obsah |
|---|---|---|
| `index.json` | `files/index.html` | kostra stránky a pořadí skriptů |
| `rn.css.json` | `files/rn.css` | styly |
| `rn.js.json` | `files/rn.js` | výpočty a vykreslení Rádií na sítích |
| `rn-viz.js.json` | `files/rn-viz.js` | vizualizace Přehledu a Analytiky |
| `rn-tw.js.json` | `files/rn-tw.js` | TrendWatcher |
| `rn-cb.js.json` | `files/rn-cb.js` | ContentBrain |
| `rn-rep.js.json` | `files/rn-rep.js` | reporty a export dat |
| `rn-exp.js.json` | `files/rn-exp.js` | Experimenty |
| `anime.json` | `files/anime.js` | knihovna Anime.js 4.2.2 |

Do úložiště se zapisuje hodnota `text` každého souboru. Pořadí skriptů v `index.html` je pevné: Anime.js, hlavní skript (`rn.js`), `rn-viz.js`, `rn-tw.js`, `rn-cb.js`, `rn-rep.js`, `rn-exp.js`. `d3-force.js` je jen pro lokální náhled; Dashboard dává d3 v7 sám.

### Data: sedm sad ze souborů (`data/`) a jedna v úložišti

| Soubor | Datová sada | Zdroj v projektu | Stav |
|---|---|---|---|
| `content.json` | `content` | `data/clean/2026-11-03/dashboard/` | archiv 3. 11. 2026, posledních 120 dní |
| `accounts.json` | `accounts` | tamtéž | sledující jen u Instagramu |
| `sources.json` | `sources` | tamtéž | zdroje a čerstvost |
| `runs.json` | `runs` | tamtéž | záznam stažení dat |
| `nahledy.json` | `nahledy` | tamtéž | zatím jen náhledy YouTube |
| `tagy.json` | `tagy` | `data/tagy/dataset-tagy.json` | ruční vzorek 3 002 příspěvků z archivu 3. 11. |
| `trendwatcher.json` | `trendwatcher` | `data/trendwatcher/dashboard/trendwatcher-demo.json` | **modelová data, SYNTHETIC DEMO** |
| — | `experimenty` | úložiště `data/redakce/experimenty` | na začátku prázdná, plní ji editoři ve stránce |

Je to stejný výběr, jaký čte osobní dashboard. `datasets.json` v balíku má ke každé sadě název a popis z osobního dashboardu, které stačí převzít. Ostatní sady v osobním úložišti (`weekly`, `competitors`, `sentiment`…) jsou z předchozí verze a stránka je nečte; nepřenášejí se.

Novější data vzniknou novým archivem: `python3 pipeline/import_archiv.py <archiv.xlsx>`, `python3 pipeline/normalize.py <datum>`, případně `python3 pipeline/nahledy.py <datum>`. Před nahráním zkontroluj `kontrola.json` (žádné doménové chyby; stav `partial` není úplné pokrytí). Distribuci (placená, organická) nedoplňuj odhadem.

## 2. Založení dashboardu (se souhlasem)

1. Vytvoř nový artifact typu Dashboard.
2. Každý datový soubor nahraj jako asset a založ `datasets/<id>` se zdrojem souboru, názvem, popisem a datem aktualizace (podle `datasets.json`). TrendWatcher musí zůstat označený jako SYNTHETIC DEMO. Sadu `experimenty` založ bez souboru se zdrojem `{kind: "store", path: "data/redakce/experimenty"}`.
3. Hodnotu `text` z devíti zabalených dokumentů zapiš do `files/…` podle tabulky. Při každé další změně existujícího dokumentu používej aktuální `if_version`.
4. Zapsaný obsah přečti zpět a porovnej se zabalenými soubory.

## 3. Ověření

- Žádné chyby načtení ani chybějící skripty; stránka Reporty se vykreslí (závisí na `rn-rep.js`), stejně jako Experimenty (`rn-exp.js`); editor v nich může založit experiment.
- Počty odpovídají přeneseným datům (675 příspěvků za 28. 10. – 3. 11. 2026 v celé skupině), ne ukázkové sadě.
- Fungují filtry, Obsah, Reporty a export, TrendWatcher, ContentBrain a mobilní rozložení.
- Neznámá distribuce a různá data měření jsou na stránce přiznané.

Lokální náhled se stejnými daty: `python3 dashboard/nahled.py data/prenos-firma/data <výstup.html>`. Výstup obsahuje data a do gitu nepatří.

## 4. Po přenosu

- **Denní běh** (skill `denni-beh`) je naplánovaná úloha aplikace Claude v osobním účtu. Ve firemním účtu ji založ znovu (každé ráno); do dashboardu nahrává jen se souhlasem. V osobním účtu ji pak vypni.
- Adresa osobního dashboardu je v `README.md`, v agentovi `.claude/agents/publikace-dashboardu.md` a v zadání naplánované úlohy. Po založení firemního dashboardu ji tam nahraď novou.
- Osobní dashboard zůstává, dokud ho vlastník nesmaže.
