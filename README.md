# Rádia na sítích

Dashboard výkonu rádiových stanic na sociálních sítích (Facebook, Instagram, TikTok, YouTube, X, Threads) a sada agentů, kteří do něj mají dodávat data.

- **Dashboard:** https://claude.ai/artifact/5nmUjgkbprVscuVSDtCuo8 (soukromý artifact na claude.ai)
- **Repozitář:** https://github.com/FeedWatcher666/SoMe-Dashboard (soukromý)
- **Aktuální verze:** 0.7 ze 3. 11. 2026
- **Stav:** příspěvky, účty a zdroje jsou skutečná data z archivu z 3. 11. 2026 (4 stanice: Hitrádio, Rádio Blaník, Fajn rádio, Rock radio). Ostatní sady jsou zatím ukázkové; hláška nad přehledem to podle sady `sources` sama říká. Průběžná data přibudou po napojení API klíčů (viz [Co chybí](#co-chybí-ke-skutečnému-provozu)).

> Tento soubor je projektová dokumentace aktuální verze. Aktualizuje se po každé schválené změně (viz [Jak se dokumentace aktualizuje](#jak-se-dokumentace-aktualizuje)).

## Obsah

1. [Struktura projektu](#struktura-projektu)
2. [Architektura dashboardu](#architektura-dashboardu)
3. [Obsah dashboardu](#obsah-dashboardu)
4. [Aktuálnost dat a historie](#aktuálnost-dat-a-historie)
5. [Agenti a denní běh](#agenti-a-denní-běh)
6. [Jak upravit a nahrát stránku](#jak-upravit-a-nahrát-stránku)
7. [Pravidla metrik](#pravidla-metrik)
8. [Co chybí ke skutečnému provozu](#co-chybí-ke-skutečnému-provozu)
9. [Historie verzí](#historie-verzí)
10. [Jak se dokumentace aktualizuje](#jak-se-dokumentace-aktualizuje)

## Struktura projektu

```
SoMe Dashboard/
├─ README.md                      tato dokumentace
├─ CLAUDE.md                      pravidla pro Clauda v tomto projektu
├─ AGENTI.md                      podrobný popis agentů
├─ metriky-vyber.md               82 metrik a pravidla jejich výpočtu
├─ dashboard/
│  ├─ index.html                  čitelný zdroj stránky (jeden soubor)
│  ├─ pack.py                     rozdělí a zhustí zdroj na 3 soubory pro nahrání
│  ├─ ukazkova-data/              ukázkové datové sady (JSON) + generátor gen_v2.py
│  ├─ tests/                      regresní testy výpočtů nad ukázkovými daty (run_calc_tests.py)
│  ├─ index-v12-stara.html        stará verze
│  └─ index-urovne-zamitnuto.html zamítnutá třípatrová navigace (nepoužívat)
├─ youtube-napojeni/              youtube_fetch.py, youtube_comments.py, config.json
├─ meta-napojeni/                 meta_api.py, ig_discovery.py, ad_library.py, config.json
├─ pipeline/                      pevný převod surových dat na sady dashboardu
│  ├─ normalize.py                data/raw/<datum>/ → data/clean/<datum>/ + kontrola.json
│  ├─ import_archiv.py            archiv příspěvků .xlsx → data/raw/<datum>/archiv.json
│  ├─ xlsx.py                     čtení .xlsx jen se standardní knihovnou
│  ├─ schema.py                   smlouva datových sad (pole, typy, povolené hodnoty, N/A)
│  ├─ config.json                 stanice, profily Ayrshare, štítky cílů a formátů
│  └─ ayrshare_mapa.json          kde v odpovědích Ayrshare leží pole (zatím neověřené)
├─ tests/                         regresní testy konektorů, převodu a importu (test_connectors.py, test_pipeline.py, test_archiv.py)
└─ .claude/
   ├─ agents/                     10 subagentů
   └─ skills/
      ├─ denni-beh/               denní ranní běh (koordinátor)
      ├─ tydenni-beh/             týdenní běh s přehledem
      └─ unslop/                  pravidla vzhledu (převzato, viz ZDROJ.md)
```

Do gitu se neukládají stažená data, výstupy z API, snímky, reporty ani klíče (`data/`, `reporty/`, `*/output/`, `*/snapshots/`, `.env`; viz `.gitignore`).

## Architektura dashboardu

Dashboard je artifact typu Dashboard na claude.ai. Stránka i data jsou dokumenty v jeho úložišti.

### Soubory stránky

| Soubor v úložišti | Obsah | Velikost |
|---|---|---|
| `files/index.html` | HTML kostra, odkazy na styly a skript | ~48 kB |
| `files/rn.css` | styly (tmavý grafitový vzhled) | ~45 kB |
| `files/rn.js` | výpočty, vykreslování, ovládání | ~175 kB |

Každý dokument má limit 256 kB. Nahrávají se zhuštěné kopie z `dashboard/pack.py`, čitelný zdroj je `dashboard/index.html`.

### Data ve třech patrech

1. **Zdrojové datové sady.** `content`, `accounts`, `sources` a `runs` jsou skutečná data (výřez z `pipeline/normalize.py`), `weekly` má zatím jeden snímek z 3. 11. (jen Instagram) z `data/historie/sledujici.csv`. Ostatní jsou ukázkové soubory z `dashboard/ukazkova-data/`:
   - účty a obsah: `accounts` (stav napojení, sledující), `content` (příspěvky s metrikami), `weekly` (týdenní sledující);
   - komunita: `sentiment`, `topics`, `response`, `audience`, `cities`;
   - konkurence a zmínky: `competitors`, `mentions`, `hashtags`, `creators`;
   - plán, obsah, provoz: `schedule`, `calendar`, `goals`, `boosts`, `stories`, `lives`, `video`, `retention`, `pillars`, `sources`, `production`, `timing`;
   - provoz dashboardu: `runs` (záznam o stažení dat).
2. **Odvozené výpočty** (`dash.calc`, přepočítají se samy při změně vstupů):
   - výkon: `derived` (normalizace příspěvků), `peers` (srovnání se srovnatelnými příspěvky), `netweekly`, `kpi`, `coverage`;
   - cíle a stav: `goalprog`, `summary`;
   - `signals` (automatické upozornění, co řešit);
   - konkurence a zmínky: `bench`, `benchinsights`, `sov`, `mentionrank`, `tagtrend`;
   - placená podpora: `boostmetrics`.
3. **Pomocné výpočty ve stránce:**
   - `lastDay()` je konec všech časových oken a řídí se výběrem „Stav k“;
   - `derivedAll()` vrací příspěvky do vybraného dne;
   - `weekly12(mt)` počítá 12 sedmidenních oken; filtr typu média se uplatní před sečtením (mezipaměť podle dat, dne a typu média), `weekly12(null)` je celá síť bez filtru pro shrnutí;
   - `wkOf()` sčítá vybrané stanice a sítě; dosah (Facebook, Instagram) a zhlédnutí (TikTok, YouTube) drží zvlášť a míru interakce počítá zvlášť pro každý jmenovatel, jen z příspěvků se známými interakcemi;
   - `mOf()` vrátí N/A („—“), když by se měl sčítat dosah se zhlédnutími;
   - `kpiScoped()` počítá hlavní čísla podle filtru.

Výpočty i pomocné funkce vrací u chybějících vstupů N/A, ne 0 ani nekonečno, a prázdná data je neshodí. Hlídají to regresní testy: `python3 dashboard/tests/run_calc_tests.py` (bez Node běží přes JavaScriptCore v `osascript`).

### Vykreslování a ovládání

- **Vykreslování:** 90 kreslicích funkcí (`dash.draw`), grafy přes d3. Prvek s `data-draw` se překreslí při změně dat, filtru nebo šířky.
- **Filtry** jsou uložené ve sdílených parametrech `dash/params`: `station`, `platforms`, `mediaType`, `goal`, `account`, `post`, `asof`.
- **Kliknutí** zachytává jeden posluchač na úrovni dokumentu, protože posluchače na jednotlivých prvcích v tomto prostředí nespolehlivě fungují.
- **Pravidlo jednoho zapisovatele:** stránka začíná `<meta name="dash-one-writer">`. Pevné texty jsou v HTML, skripty mimo kreslicí funkce smějí měnit jen `class`, `style`, `hidden` a `aria-*`.

## Obsah dashboardu

**Rozvržení:**
- **Postranní panel:** název, navigace (12 záložek), seznam stanic se stavovou tečkou a počtem sledujících. Klikem na stanici se vybere.
- **Hlavička:** nadpis týdne, shrnutí, lišta aktuálnosti dat a výběr „Stav k“.
- **Hlavní čísla:** 7 karet, řídí se filtrem: dosah příspěvků (součet, Facebook a Instagram), zhlédnutí (TikTok, YouTube), interakce, interakce na dosah, interakce na zhlédnutí, sledující, příspěvky. Součet dosahů příspěvků není počet unikátních lidí.
- **Lišta filtrů:** sítě, typ média, cíl.

**Záložky:**

| Záložka | Co obsahuje |
|---|---|
| Přehled | shrnutí týdne, graf po sítích se zrcadlovými příspěvky, matice změn stanice × síť, největší pohyby, signály, cíle |
| Stanice | výběr stanice, karty jejích sítí, trend po sítích |
| Co funguje | výsledky podle cíle, matice formátů, archiv a detail příspěvku, stories, živá vysílání |
| Napojení | pokrytí metrik, zdroje dat, matice účtů, co opravit, detail účtu |
| Výkon | kvadrant účtů, detail účtu, mix publika, trend sledujících |
| Obsah | formáty, nejlepší čas, nejsilnější příspěvky, kalendář |
| Strategie a plán | plán na 7 dní, obsahové pilíře, výkon videa |
| Komunita a publikum | sentiment, témata, rychlost odpovědí, demografie |
| Zmínky a trendy | podíl na hlasu, zmínky, autoři, hashtagy |
| Placená podpora | výdaje a ceny, efektivita, organický a placený dosah, kandidáti na propagaci |
| Konkurence | podíl na publiku, lídři sítí, benchmark, objem proti kvalitě |
| Redakce | pořady a moderátoři, AI v redakci, výroba, rychlost |

U každého grafu je tlačítko „Tabulka hodnot“.

**Vzhled:**
- Tmavý grafitový styl podle skillu unslop. Stránka je vždy tmavá, bez ohledu na motiv systému.
- Každá síť má jednu barvu, napevno ve stránce (`RN_COL`): Facebook `#3987e5`, Instagram `#d95926`, TikTok `#199e70`, YouTube `#c98500`, X `#d55181`, Threads `#9085e9`. Paleta prošla validátorem dataviz proti pozadí `#19191b`: světlost, sytost, rozlišení pro barvoslepé (nejhorší sousední pár ΔE 8,4) i kontrast 3:1. Barvy proto nepřebírá od typu dashboardu, který je mění podle motivu.
- Stavové barvy jen pro stav, modro-červená škála pro změny, strojové písmo pro čísla a osy.

**Mobil (pod 40 rem):**
- navigace i stanice jsou vodorovné posuvné řádky;
- hlavní čísla mají menší písmo;
- hlavní graf po sítích má popisky čar v legendě pod grafem.

## Aktuálnost dat a historie

**Lišta v hlavičce:**
- **Poslední stažení dat:** čas a výsledek posledního běhu (z datové sady `runs`).
- **Načíst aktuální data:** znovu načte všechny datové sady uložené v dashboardu. Z API samo nestahuje, to dělá denní běh na Macu.
- **Stav k:** šipky posouvají o týden, kalendář vybere libovolný den, „Nejnovější“ vrací na poslední stav.

**Co se přepočítá k vybranému dni:**
- nadpis, hlavní čísla a Shrnutí,
- trendy a matice změn,
- archiv,
- všechna 7, 30 a 90denní okna.

Komentáře, zmínky, konkurence, kampaně a signály zatím ukazují poslední stav a stránka na to upozorní. Jejich historie bude vznikat z denních snímků v `data/historie/`.

## Agenti a denní běh

Podrobnosti o agentech jsou v [AGENTI.md](AGENTI.md).

**Denní běh** (skill [`denni-beh`](.claude/skills/denni-beh/SKILL.md)) je naplánovaná úloha „Rádia na sítích: denní běh“, každý den v 6:00. Běží jen při otevřené aplikaci Claude; když je zavřená, proběhne po jejím spuštění.

1. `sber-dat` souběžně s `hlidac-konkurence`: stažení dat.
2. `kontrola-dat`: spustí `pipeline/normalize.py`, který pevně převede surová data na čisté sady, ověří je proti schématu a zapíše verdikt do `kontrola.json`. Agent výsledek jen hodnotí, verdikt může zpřísnit, ne povolit.
3. Denní snímek do `data/historie/` (sledující, kopie čistých dat) a sestavení `weekly`.
4. `publikace-dashboardu`: nahrání do dashboardu, jen při verdiktu „připraveno“.
5. Vždy se zapíše záznam o běhu (`runs`).
6. V pondělí navíc týdenní přehled do `reporty/` (postup podle [`tydenni-beh`](.claude/skills/tydenni-beh/SKILL.md)).

**Omezení:**
- Každé nahrání do dashboardu potřebuje výslovný souhlas uživatele v daném běhu. Stejně to říká agent `publikace-dashboardu` i skilly `denni-beh` a `tydenni-beh`. Ranní běh bez souhlasu data stáhne a uloží do historie, ale do dashboardu je nenahraje a vypíše, co čeká na schválení.
- Konektory zapisují stav běhu do `output/*.status.json` (`ok`, `partial`, `error`). Výpadek sítě zkusí třikrát znovu, výstupy i snímky se zapisují atomicky a úplně neúspěšný běh poslední dobrá data nepřepíše. Účet, který se nestáhl, si ponechá poslední dobrý řádek s původním `fetchedAt` a `"stale": true`.
- Videa, instagramové příspěvky a reklamy se stránkují. Když strop (YouTube 10 stránek, Instagram 5 stránek po 50, reklamy 1 000) nestačí, řádek má `"complete": false`.
- Růst za 30 dní (`growth30`) se počítá jen ze snímku starého 30 ± 3 dny, jinak je N/A. U řádku je datum snímku (`growth30Baseline`) a skutečný počet dní (`growth30Days`).
- V `ad_library` se zástupné hodnoty „DOPLNIT“ berou jako nevyplněné a pageId i searchTerms se ověří před voláním API.
- Testy konektorů bez internetu: `python3 tests/test_connectors.py` a `--selftest` u každého skriptu.

**Převod dat** (`pipeline/normalize.py`):
- Ze stejného vstupu dá vždy stejný výstup. Vstupy jsou výstupy `youtube_fetch.py` a `ig_discovery.py` (ověřený tvar), odpovědi Ayrshare, importovaný archiv (`archiv.json`) a `data/historie/sledujici.csv`.
- Stejný příspěvek z více zdrojů (stejné `id`) se počítá jednou, platí novější měření.
- Příspěvek smí být bez dosahu i zhlédnutí (Facebook z archivu). Stránka ho počítá do počtu příspěvků a interakcí, ne do měr; kolik jich je, hlásí `kontrola.json` → `bezJmenovatele`.
- Vlastní účty jdou do `accounts`, konkurence do `competitors`. U míry interakce je uvedený jmenovatel (`erBasis`: dosah, zhlédnutí nebo sledující), protože u konkurence dosah neznáme.
- `weekly` je jeden řádek na stanici a týden (označený pondělím): součet sledujících za sítě k poslednímu dni týdne; síť bez snímku v týdnu se počítá posledním známým stavem.
- Zapisují se jen neprázdné sady, takže prázdný zdroj nepřepíše ukázková ani dřívější data.
- Do `data/clean/<datum>/dashboard/` jde výřez k nahrání: příspěvky publikované za posledních `dashboardDni` dní (`pipeline/config.json`, výchozí 120), bez prázdných polí a bez polí, která stránka nečte (`fetchedAt`, `ageDays`, `source`, `account`), název zkrácený na 80 znaků. Plné sady zůstávají o úroveň výš. Sada větší než `dashboardMaxKB` (výchozí 5000) zablokuje verdikt. Agent `publikace-dashboardu` nahrává jen tento výřez.
- Verdikt „připraveno“ vyžaduje sady bez problémů se schématem, aspoň jeden čerstvý zdroj a u dat z Ayrshare ověřené mapování polí.
- Mapování Ayrshare je v `pipeline/ayrshare_mapa.json` a zatím **není ověřené**: dokumentace Ayrshare názvy polí v odpovědích neuvádí. Po prvním skutečném stažení se cesty porovnají s odpovědí, odpověď se přidá jako testovací vzorek a teprve pak se nastaví `"verified": true`.
- Testy: `python3 tests/test_pipeline.py` (mimo jiné ověřují, že ukázková data odpovídají schématu).

**Import archivu** (`pipeline/import_archiv.py`):
- `python3 pipeline/import_archiv.py <archiv.xlsx>` převede export s listy Facebook, Instagram a YouTube do `data/raw/<datum>/archiv.json`; datum je nejnovější den měření v archivu. Pak `python3 pipeline/normalize.py <datum>`.
- U každého příspěvku zůstává stanice (`radio`), účet (`account`), datum měření (`fetchedAt`) a stáří ve dnech při měření (`ageDays`).
- Účty (`accounts`): jeden řádek na stanici a síť s příspěvky v archivu. Sledující jen u Instagramu (součet posledního stavu účtů stanice), Facebook a YouTube je v archivu nemají. Příspěvky a míru interakce za 30 dní dopočítá `normalize.py` z příspěvků; u Facebooku míra chybí (není dosah).
- Řádky `sources` z `normalize.py` mají `real: true`; podle toho stránka přepne hlášku „Ukázková data“ na výčet skutečných zdrojů.
- Facebook: dosah v archivu není, takže chybí i míra interakce. `likes` jsou všechny reakce, `views` jen u videí, `linkClicks` jsou prokliky. Typ „video“ nemá délku a bere se jako reel, „status“ je nový typ `text`, událost je `link`. Chybějící sdílení zůstávají N/A. Příspěvek ve dvou stránkách zůstává jen u stránky, které podle odkazu patří.
- Instagram: interakce se počítají ze složek (lajky, komentáře, uložení, sdílení); sloupec „Interakce“ z archivu obsahuje i další akce a nepoužívá se.
- YouTube: zhlédnutí, lajky a komentáře jsou celkové hodnoty k datu „Statistiky k“. Hodnoty za období sběru mají u každého videa jiné okno a nepoužívají se, kromě poměrů (dokoukanost, průměrná doba sledování). Videa bez názvu a data se vynechají.
- Co v archivu nesedí, jde do `problemy` v `kontrola.json`. Chybí-li listu očekávaný sloupec, list se vynechá (změněný formát exportu).
- Archiv ani výstup se necommitují (`data/` je v `.gitignore`); testy používají vymyšlený vzorek: `python3 tests/test_archiv.py`.
- Agenti zvenku jen čtou: nic nepublikují, neodpovídají a nespouštějí reklamy.

## Jak upravit a nahrát stránku

1. Uprav `dashboard/index.html`, čitelný zdroj v jednom souboru.
2. Spusť `python3 pack.py` ve složce se zdrojem. Vzniknou `index.json`, `rn.css.json` a `rn.js.json` a vypíšou se jejich velikosti, každá musí být pod 256 kB.
3. Spusť `python3 dashboard/tests/run_calc_tests.py` a zkontroluj syntaxi zhuštěného `rn.js`, třeba `new Function` v JavaScriptCore (`osascript -l JavaScript`).
4. Nahraj dokumenty `files/index.html`, `files/rn.css`, `files/rn.js` do úložiště dashboardu (ArtifactData, vždy s `if_version`).
5. Otevři dashboard a zkontroluj dokument `data/users/me/runs`, kde jsou chyby, které stránka hlásí.

**Na co si dát pozor:**
- Proměnnou, kterou čte `dash.onData`, je potřeba deklarovat před jeho voláním, protože se spouští hned.
- Stav otevření nativního `<details>` se vrací zpět. Místo něj přepínej `hidden`.

## Pravidla metrik

Podrobně v [metriky-vyber.md](metriky-vyber.md):
- jen organické příspěvky, hlavní dimenzí je typ média;
- srovnání vždy proti mediánu srovnatelných příspěvků, při N < 3 bez verdiktu;
- chybějící hodnota je N/A, nikdy 0;
- dosah a zhlédnutí se nesčítají a míra interakce podle dosahu a podle zhlédnutí se nekombinuje; součet dosahů příspěvků se tak i jmenuje, nejde o počet lidí;
- srovnatelné příspěvky (`peers`) mají stejnou stanici, platformu, typ média, formát, cíl, délkový koš a režim. Omezení: hodnoty jsou z posledního stažení, ne ve stejném stáří od publikace (snímky 24 h, 7 a 30 dní zatím nejsou);
- míry se srovnávají v procentních bodech;
- žádné univerzální skóre.

## Co chybí ke skutečnému provozu

- Klíč Ayrshare (vlastní účty stanic).
- `YOUTUBE_API_KEY` a seznam kanálů v `youtube-napojeni/config.json`.
- `META_ACCESS_TOKEN`, `IG_USER_ID` a účty v `meta-napojeni/config.json`.
- Stanice, profily Ayrshare a štítky cílů v `pipeline/config.json`.
- Ověření mapování polí Ayrshare na první skutečné odpovědi (`pipeline/ayrshare_mapa.json`).
- Dosah příspěvků na Facebooku: archiv ho neobsahuje, bez něj u Facebooku chybí míra interakce.
- Cíle příspěvků: archiv je nemá a hashtagy ze `stitky.goal` se v textech nevyskytují, takže srovnání se srovnatelnými příspěvky (`peers`) a verdikty zůstávají prázdné.
- Rozhodnutí, zda má denní běh nahrávat do dashboardu bez potvrzení. Zatím platí, že ne.

## Historie verzí

| Verze | Datum | Commit | Změny |
|---|---|---|---|
| 0.7 | 3. 11. 2026 | `159273b` | účty stanic z archivu (sledující z Instagramu, příspěvky a míra interakce za 30 dní); příznak `real` u zdrojů a hláška nad přehledem podle něj; do dashboardu nahrané skutečné příspěvky, účty, zdroje a běh, `weekly` z prvního snímku sledujících a aktuální stránka; karta Sledující ukáže hodnotu i s jediným týdnem historie (změna je pak N/A) |
| 0.6 | 3. 11. 2026 | `f9e95ed` | výřez pro dashboard v `data/clean/<datum>/dashboard/`: příspěvky za posledních 120 dní, bez prázdných a nečtených polí, limit velikosti blokuje verdikt; agent publikace nahrává jen výřez; na archivu z 3. 11. 13 504 příspěvků / 3,6 MB |
| 0.5 | 3. 11. 2026 | `434a0bb` | import archivu příspěvků z .xlsx (`pipeline/import_archiv.py`, čtení bez openpyxl); převod Facebook, Instagram, YouTube do sady content s hlášením nesouladů; pole `account` a `ageDays`, typ média `text`; příspěvek bez dosahu i zhlédnutí je povolený a hlášený; slučování stejných příspěvků z více zdrojů; testy importu |
| 0.4 | 3. 11. 2026 | `d3f5d33` | pevný převod dat `pipeline/normalize.py` místo ručního převodu agentem; schéma datových sad `pipeline/schema.py`; mapování Ayrshare v konfiguraci s pojistkou, dokud není ověřené; `weekly` ze `sledujici.csv` skriptem; `erBasis` u míry interakce; agent `kontrola-dat` a skill `denni-beh` převod spouští; testy převodu |
| 0.3.2 | 3. 11. 2026 | `6cb53be` | opravy podle kontroly Codexu: dosah a zhlédnutí oddělené (nové karty Zhlédnutí a Interakce na zhlédnutí, „—“ u smíšených součtů); N/A místo 0 a nekonečna ve výpočtech; filtr typu média v týdenních oknech; formát v kohortě srovnatelných příspěvků; prázdná data nic neshodí; konektory: stránkování, opakování při výpadku, atomické zápisy, stav ok/partial/error a stale řádky, okno pro růst za 30 dní, kontrola pageId; jednotné pravidlo souhlasu pro nahrávání; regresní testy |
| 0.3.1 | 3. 11. 2026 | `b107372` | kontrola kvality: vlastní ověřená paleta sítí pro tmavé pozadí; kvadrant výkonu s okraji bublin a popisky nad nimi; první popisek osy x už nekoliduje s osou y (kvadrant, udržení diváků, objem proti kvalitě); méně popisků na ose v grafu udržení; tabulka Rychlost a plán ukazuje i sloupec Plnění plánu; mobil: stanice ve vodorovném řádku, menší hlavní čísla, legenda pod hlavním grafem |
| 0.3 | 3. 11. 2026 | `9488c7a` | stránka rozdělená na 3 soubory; lišta „Poslední stažení dat“ a tlačítko „Načíst aktuální data“; výběr „Stav k“ pro listování historií; denní běh v 6:00 (skill `denni-beh`, naplánovaná úloha); datová sada `runs`; tento README |
| 0.2 | 3. 11. 2026 | `bfad55a` | tmavý vzhled podle unslopu, postranní panel se záložkami a stanicemi, hlavní graf po sítích |
| 0.1 | 3. 11. 2026 | `2791726` | první verze: dashboard, agenti, napojení na YouTube a Meta |

## Jak se dokumentace aktualizuje

Po každé změně, kterou uživatel schválí, Claude v tomto souboru:
1. zvedne číslo a datum v hlavičce „Aktuální verze“,
2. upraví dotčené sekce tak, aby popisovaly aktuální stav (ne historii),
3. připíše řádek do [Historie verzí](#historie-verzí) a po commitu doplní jeho hash.

Pravidlo je zapsané v [CLAUDE.md](CLAUDE.md), takže platí i v nových konverzacích.
