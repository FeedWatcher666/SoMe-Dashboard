# Rádia na sítích

Dashboard výkonu rádiových stanic na sociálních sítích (Facebook, Instagram, TikTok, YouTube, X, Threads) a sada agentů, kteří do něj mají dodávat data.

- **Dashboard:** https://claude.ai/artifact/5nmUjgkbprVscuVSDtCuo8 (soukromý artifact na claude.ai)
- **Repozitář:** https://github.com/FeedWatcher666/SoMe-Dashboard (soukromý)
- **Aktuální verze:** 0.78 z 2. 12. 2026
- **Logika výpočtů a vykreslování:** [LOGIKA.md](LOGIKA.md)
- **Katalog funkcí s napojením:** [FUNKCE.md](FUNKCE.md), u každé funkce z čeho se skládá, jak se počítá, odkud jsou data a co je potřeba napojit
- **Přenos do firemního Claude:** postup je v [PRENOS.md](PRENOS.md), balík sestaví `python3 dashboard/prenos_balik.py`
- **Stav:** příspěvky, účty a zdroje jsou skutečná data z archivu z 3. 11. 2026 (4 stanice: Hitrádio, Rádio Blaník, Fajn rádio, Rock radio). Přehled čte jen skutečné sady (`content`, `accounts`, `sources`, `runs`); ostatní sady v úložišti jsou ukázkové a stránka je nepoužívá. Průběžná data přibudou po napojení API klíčů (viz [Napojení API a dat](#napojení-api-a-dat)).

> Tento soubor je projektová dokumentace aktuální verze. Aktualizuje se po každé schválené změně (viz [Jak se dokumentace aktualizuje](#jak-se-dokumentace-aktualizuje)).

## Obsah

1. [Struktura projektu](#struktura-projektu)
2. [Architektura dashboardu](#architektura-dashboardu)
3. [Obsah dashboardu](#obsah-dashboardu)
4. [Aktuálnost dat a historie](#aktuálnost-dat-a-historie)
5. [Agenti a denní běh](#agenti-a-denní-běh)
6. [Jak upravit a nahrát stránku](#jak-upravit-a-nahrát-stránku)
7. [Pravidla metrik](#pravidla-metrik)
8. [Napojení API a dat](#napojení-api-a-dat)
9. [Historie verzí](#historie-verzí)
10. [Jak se dokumentace aktualizuje](#jak-se-dokumentace-aktualizuje)

## Struktura projektu

```
SoMe Dashboard/
├─ README.md                      tato dokumentace
├─ CLAUDE.md                      pravidla pro Clauda v tomto projektu
├─ LOGIKA.md                      logika všech výpočtů a vykreslování dashboardu
├─ FUNKCE.md                      katalog funkcí všech nástrojů: data, výpočet, stav a co napojit
├─ PRENOS.md                      přenos do firemního Claude
├─ AGENTI.md                      podrobný popis agentů
├─ metriky-vyber.md               82 metrik a pravidla jejich výpočtu
├─ dashboard/
│  ├─ index.html                  čitelný zdroj stránky (jeden soubor): přehled, analytika, listening, obsah a reporty pro celou skupinu i jednotlivé stanice
│  ├─ anime.js                    knihovna animací Anime.js 4.2.2 (MIT)
│  ├─ rn-viz.js                   vizualizace Přehledu a Analytiky s jejich výpočty: samostatný soubor kvůli limitu 256 kB, pomůcky bere z globalThis.RN
│  ├─ rn-tw.js                    TrendWatcher: samostatný soubor kvůli limitu 256 kB, pomůcky bere z globalThis.RN
│  ├─ rn-cb.js                    ContentBrain: doporučení obsahu z vlastních dat a trendů a grafy souvislostí, běží po rn-tw.js
│  ├─ rn-rep.js                   reporty a export dat: šablony, report na stránce i ke stažení, CSV, běží po rn-cb.js
│  ├─ rn-exp.js                   Experimenty: povolený seznam metrik, kontrola a test, verdikt, audit, knihovna poznatků; zápis do úložiště, běží po rn-rep.js
│  ├─ d3-force.js                 moduly D3 jen pro lokální náhled: d3-force 3.0.0 se závislostmi (ISC); dashboard má d3 v7 sám
│  ├─ nahled.py                   sestaví lokální náhled se skutečnými daty, řádky dává ve tvaru jako runtime (výstup nepatří do gitu)
│  ├─ pack.py                     rozdělí a zhustí zdroj na soubory pro nahrání
│  ├─ prenos_balik.py             sestaví balík pro přenos do firemního Claude (data/prenos-firma/, mimo git)
│  ├─ ukazkova-data/              ukázkové sady pro testy (content, accounts, sources, runs, competitors, weekly) + generátor gen_v2.py
│  └─ tests/                      regresní testy výpočtů stránky (run_calc_tests.py)
├─ youtube-napojeni/              youtube_fetch.py, youtube_comments.py, config.json
├─ meta-napojeni/                 meta_api.py, ig_discovery.py, ad_library.py, config.json
├─ pipeline/                      pevný převod surových dat na sady dashboardu
│  ├─ normalize.py                data/raw/<datum>/ → data/clean/<datum>/ + kontrola.json
│  ├─ import_archiv.py            archiv příspěvků .xlsx → data/raw/<datum>/archiv.json
│  ├─ nahledy.py                  stáhne a zmenší náhledy příspěvků z výřezu → dashboard/nahledy.json
│  ├─ doplnky.py                  doplňková tabulka k archivu: videa FB a IG se sloupci k ručnímu vyplnění a list „Dosah účtů“
│  ├─ xlsx.py                     čtení a jednoduchý zápis .xlsx jen se standardní knihovnou
│  ├─ komentare.py                příprava komentářů k hodnocení a známky nálady do historie
│  ├─ schema.py                   smlouva datových sad (pole, typy, povolené hodnoty, N/A)
│  ├─ config.json                 stanice, profily Ayrshare, štítky cílů a formátů
│  └─ ayrshare_mapa.json          kde v odpovědích Ayrshare leží pole (zatím neověřené)
├─ mapa-znalosti/                3D mapa dokumentace jako hvězdokupy: generuj.py, sablona.html; výstup mapa.html je mimo git
├─ trendwatcher/                  radar trendů WORLD, CZ a SK: cli.py, radar/, config/, examples/, docs/ (vlastní README.md)
├─ tests/                         regresní testy konektorů, převodu a importu (test_connectors.py, test_pipeline.py, test_archiv.py, test_nahledy.py)
└─ .claude/
   ├─ settings.json               hook: po úpravě souboru .md přegeneruje mapu znalostí
   ├─ agents/                     10 subagentů
   └─ skills/
      ├─ denni-beh/               denní ranní běh (koordinátor)
      ├─ tydenni-beh/             týdenní běh s přehledem
      └─ unslop/                  pravidla vzhledu (převzato, viz ZDROJ.md)
```

Do gitu se neukládají stažená data, výstupy z API, snímky, reporty ani klíče (`data/`, `reporty/`, `*/output/`, `*/snapshots/`, `.env`; viz `.gitignore`), ani vygenerovaná mapa znalostí (obsahuje i texty paměti Clauda).

### Mapa znalostí

`python3 mapa-znalosti/generuj.py` sestaví `mapa-znalosti/mapa.html`: 3D graf dokumentace, který se otevře v prohlížeči (knihovny se načítají z CDN, je potřeba internet). Uzly jsou dokumenty (ty s víc kapitolami rozdělené na kapitoly H2), agenti, skilly, paměť Clauda tohoto projektu a soubory kódu, které dokumentace zmiňuje. Vazby tvoří `[[wikilinky]]`, odkazy na `.md` a zmínky jmen v textu. Každý dokument s kapitolami je hvězdokupa: k němu se stahují jeho kapitoly a uzly, se kterými má nejsilnější vazbu; kupy s aspoň pěti hvězdami mají mlhovinu a jméno. Velikost hvězdy roste s počtem vazeb. Klik na hvězdu ukáže výňatek textu a vazby, klik na kupu v panelu k ní přiletí. Hook v `.claude/settings.json` mapu přegeneruje po každé úpravě souboru `.md` přes Claude Code; úpravy mimo Clauda vyžadují ruční spuštění.

## Architektura dashboardu

Dashboard je artifact typu Dashboard na claude.ai. Stránka i data jsou dokumenty v jeho úložišti.

### Soubory stránky

| Soubor v úložišti | Obsah | Velikost |
|---|---|---|
| `files/index.html` | HTML kostra, boční panel, pevné nadpisy a vysvětlivky všech pěti pohledů | ~26 kB |
| `files/rn.css` | styly (tmavě modrý vzhled podle šablony) | ~41 kB |
| `files/rn.js` | výpočty (včetně dat reportů), vykreslování, animace, ovládání | ~165 kB |
| `files/rn-viz.js` | vizualizace Přehledu a Analytiky (vývoj pořadí, žebříček účtů, mapa příspěvků, frekvence, rozdělení výkonu, struktura skupiny, anatomie hitu, témata a zabarvení, stejný obsah, kalendář, síť hashtagů), běží po `rn.js` | ~73 kB |
| `files/rn-tw.js` | TrendWatcher včetně grafů a sdíleného popisku a časové osy přenosu pro ContentBrain, běží po `rn-viz.js` | ~33 kB |
| `files/rn-cb.js` | ContentBrain, běží po `rn-tw.js` | ~37 kB |
| `files/rn-rep.js` | reporty a export dat (šablony, report na stránce i ke stažení, CSV, uložení souboru), běží po `rn-cb.js` | ~20 kB |
| `files/rn-exp.js` | Experimenty (přehled, formulář s povoleným seznamem metrik, detail s verdiktem a auditem, knihovna poznatků, dostupnost metrik), běží po `rn-rep.js` | ~64 kB |
| `files/anime.js` | knihovna animací Anime.js 4.2.2 | ~90 kB |

Každý dokument má limit 256 kB. Nahrávají se zhuštěné kopie z `dashboard/pack.py`, čitelný zdroj je `dashboard/index.html`. Knihovnu d3 v7 dává dashboard jako globální `d3`, proto se nenahrává.

### Data

- **Čtené datové sady:** `tagy` (ruční snímek otagovaného vzorku, zdroj `data/tagy/`, denní běh ho nemění), `content` (příspěvky za posledních 120 dní z výřezu `pipeline/normalize.py`, asi 4,9 MB; pole `tags` nese hashtagy vytažené z celého textu příspěvku před zkrácením titulku na 70 znaků), `accounts` (sledující), `sources` (název zdroje do hlavičky), `runs` (datum načtení) a `experimenty` (bez souboru, úložiště `data/redakce/experimenty`; experimenty v něm zakládají a uzavírají editoři dashboardu přímo ve stránce, ostatní je jen čtou). Ostatní sady v úložišti (`weekly`, `competitors`, `sentiment`…) zůstaly z předchozí verze a přehled je nečte.
- **Výpočty jsou čisté funkce ve stránce**, bez `dash.calc`:
  - runtime předává vnořená pole a objekty ze souboru jako JSON text; `jsonCell()` a `jsonList()` přijmou obě podoby a TrendWatcher je používá přes `globalThis.RN`,
  - `prep()` převede příspěvek na řádek s interakcemi (součet známých složek: reakce a lajky, komentáře, sdílení, uložení) i s jednotlivými složkami, dnem v týdnu, hodinou publikace, dobou sledování a hashtagy (`tags`, jinak z titulku); `prepared()` výsledek drží v mezipaměti podle pole dat;
  - `summarize()` dá počet, součet a medián interakcí, zhlédnutí a míru interakce zvlášť podle dosahu a zvlášť podle zhlédnutí;
  - `baselines()` je medián interakcí příspěvků bez prokazatelně placených u každého účtu na každé síti za celý aktuální výřez (aspoň 10 příspěvků); `indexOf()` z něj počítá výkon příspěvku proti obvyklému;
  - `pairTable()`, `typeTable()`, `weeklySeries()`, `rankPosts()`, `heatGrid()` a `insights()` počítají jednotlivé části stránky; `model()` je sestaví pro zvolené filtry;
  - `netPerf()` dává po sítích podíl příspěvků nad obvyklým (`hitRate()` z hodnocených příspěvků starších než 2 dny), `shareBy()` podíly stanic či účtů na interakcích a typů obsahu na počtu příspěvků (víc než 5 skupin jde do „Ostatní“);
  - `accountTable()` dává řádek na účet a síť, `cadence()` rytmus publikace účtu (poslední příspěvek, obvyklá mezera mezi publikačními dny, ztichnutí), `alerts()` upozornění a `feedPosts()` výpis příspěvků s řazením a hledáním;
  - `stationTable()` srovná stanice skupiny za období (pořadí a podíl na interakcích, příspěvky, běžný příspěvek, nad obvyklým, aktivní a ztichlé účty, nejsilnější síť, nejlepší příspěvek, 16 týdnů interakcí); platí v něm filtr sítě, ne výběr stanice;
  - `periodRange()` převede zvolené období na rozsah a srovnávací rozsah, `periodOptions()` sestaví nabídku období;
  - pro Analytiku: `partWeeks()` složky interakcí po týdnech, `netTable()` srovnání sítí, `typeNet()` typy obsahu po sítích, `dowTable()` dny v týdnu, `hourGrid()` a `bestSlots()` mapa den × hodina a nejlepší časy (srovnání uvnitř účtu, typu obsahu a měsíce přes `timeGrid()`, aspoň 10 příspěvků z 5 dnů, převaha dnů nad 1×, nejvýš jeden čas na den), `tagTable()` hashtagy použité aspoň dvakrát s trendem proti minulému období, `videoStats()` videa;
  - pro sentiment: `moodOf()` a `reactOf()` skóre z hodnocených komentářů a druhů reakcí (pod 20 položek jen počty), `mood()` týdenní podíly, rozpady, ukázky a příspěvky s nejhorší náladou;
  - pro Listening: `talk()` komentáře za období, na příspěvek, podíl příspěvků s komentářem, sdílení, týdenní vývoj, rozdělení po stanicích nebo účtech a nejdiskutovanější příspěvky;
  - pro Obsah: `contentList()` příspěvky období se záložkami podle typu, hledáním (text, účet, hashtag) a řazením, `postDetail()` detail jednoho příspěvku proti obvyklému příspěvku účtu (medián každé metriky, pořadí, další příspěvky účtu), `fmtCard()` poměry podle sítě a formátu, `previewHtml()` náhled ze sady `nahledy`, `retModel()` a `retHtml()` modelovaná křivka retence videa (s mírou přeskočení, nebo jen z délky a průměrné doby sledování), `retSummary()` rozřazení videí podle třídy retence. Příspěvek se pozná podle klíče `key` z `prep()`: odkaz, bez odkazu účet, síť, čas a začátek textu;
  - pro Reporty: `reportData()` sestaví model pro období šablony (`reportPeriod()`: měsíc = vybraný nebo poslední celý, týden = 7 dní, jinak zvolené období), `recommendations()` doporučení pevnými pravidly, `typePerf()` a `bestType()` výkon typů obsahu, `exportFile()` soubory CSV (středník, desetinná čárka, BOM) a report jako samostatná stránka HTML (`reportDoc()`).
- **Období:** posledních 7, 28 nebo 56 dní do nejnovějšího dne publikace v datech, nebo kalendářní měsíc. Nabízí se měsíce, které data pokrývají od prvního dne, a rozběhnutý měsíc. Dny se srovnávají se stejně dlouhým obdobím těsně předtím, celý měsíc s předchozím měsícem, rozběhnutý měsíc se stejnými dny minulého měsíce. Srovnání se ukáže, jen když data celé předchozí období pokrývají.

Měřítko z aktuálního výřezu není tehdejší historický stav a měření nejsou ve stejném stáří od publikace; výběr minulého období tyto limity neruší. Výpočty vrací u chybějících vstupů N/A, ne 0 ani nekonečno, a prázdná data je neshodí. Hlídají to regresní testy: `python3 dashboard/tests/run_calc_tests.py` (bez Node běží přes JavaScriptCore).

### Vykreslování a ovládání

- **Vykreslování:** `render()` se registruje přes `dash.onData` a přepisuje obsah sekcí; všechny grafy (plochy, čáry, sloupce, radar, prstence, mapa) jsou ruční SVG, bez d3, s popiskem a osovým křížem při najetí myší. Model bere `renderView()` z mezipaměti `modelFor()`: přepočítá se jen při změně dat nebo parametrů, které `model()` čte (`MODEL_KEYS`); přepnutí pohledu, stránky nebo metriky grafu jen překreslí.
- **Animace:** `render()` obaluje vykreslení funkcemi `motionBefore()` a `motionAfter()`. Stránka se vždy vykreslí celá a hotová, Anime.js jen přehraje změnu: čísla doběhnou z předchozí hodnoty, čáry grafu se vykreslí nebo přejdou na nové hodnoty, karty stanic se přesunou, heatmapy se rozsvítí od nejsilnějšího času. Přehrává se jen při změně období, výběru, metriky nebo stránky (`moSig()`), ne při změně velikosti okna nebo hledání. Přerušená animace po sobě uklidí styly (`Mo.touched`). Bez knihovny, při omezeném pohybu v systému a na skryté stránce zůstává vzhled statický.
- **Ovládání:** pohled se vybírá v bočním panelu (Pohledy: Přehled / Analytika / Listening / Obsah / Reporty / Experimenty, tlačítka s ikonou a `aria-current`). Každý pohled má v panelu tlačítka svých stránek (blok Stránky, tabulka `SUBS`, parametr `sub`; metodika „Jak číst čísla“ je jedna stránka `about` pro všechny pohledy): stránka ukazuje jen své sekce (`data-page` a `data-sub`, ostatní dostanou `hidden`) a začíná nahoře. Vykresluje se vybraný pohled. `subOf()` vrací platnou stránku; Detail příspěvku a Report se otevřou kliknutím na příspěvek nebo „Sestavit“ a bez nich vedou na první stránku pohledu. Stanice a síť se vybírají v rolovacím menu pod logem (`renderScope()`, tlačítka s `data-scope`): klik na stanici ji vybere a rozbalí její podstanice a sítě (`subTable()`, `stationNets()`), klik na podstanici vybere celý její dashboard (parametr `account`) a rozbalí její sítě, klik na síť menu zavře. Období se vybírá kalendářem pod nadpisem (`renderCal()`): první klik určí začátek, druhý konec, vedle mřížky jsou rychlé volby. Stejné období vznikne tažením přes týdny nebo kliknutím na týden v grafu Vývoj; vybraný účet je štítek vedle kalendáře. Výběr účtu si pamatuje stanici a síť z doby před ním (`setP()`, parametr `accFrom`) a ✕ u štítku nebo druhý klik na účet je vrátí. Tlačítko Zpět v hlavičce vrací předchozí místo (pohled, stránka, detail, výběr, období) i s posunem stránky: `navTrack()` při každém vykreslení uloží předchozí místo do zásobníku (nejvýš 30), „Zavřít“ v detailu příspěvku se vrátí na poslední místo, které nebylo detailem (`navClose()`). Historie je jen v paměti stránky, tlačítko Zpět prohlížeče ji nepoužívá. Ostatní přepínače jsou tlačítka s `data-set`.
- **Filtry** jsou ve sdílených parametrech `dash/params`: `page` (`prehled`, `analytika`, `listening`, `obsah`, `reporty`, `experimenty`), `sub` (stránka pohledu; stránky zrušené sloučením převádí `MOVED` na novou adresu), `ctype`, `csort`, `cq`, `cN` (záložka typu, řazení, hledání a počet příspěvků v Obsahu), `post` (otevřený detail příspěvku), `rep` (sestavený report), `exp` (otevřený experiment), `xedit` (upravovaný experiment), `period` (7, 28, 56, měsíc jako `m2026-10`, nebo rozsah z kalendáře jako `r2026-10-05_2026-10-19`), `station` (prázdná = celá skupina), `net`, `account`, `accFrom` (stanice a síť před výběrem účtu), `goal` (cíl příspěvku; prázdný = všechny cíle), `vmet` (metrika velínu, konzole stanic a Vývoje), `split` (pohled Vývoje: Celkem, Stanice, Sítě), `view` (stanice a sítě / účty), `asort` (řazení účtů), `hgr` (mapa Času publikace po hodinách, nebo po 3 hodinách), `tps` (záložka Nejlepších příspěvků), `term` (kotva stránky Jak číst čísla).
- **Kliknutí, psaní a najetí myší** zachytávají posluchače na úrovni dokumentu, protože posluchače na jednotlivých prvcích v tomto prostředí nespolehlivě fungují. Platí to i pro popisky a klik na body v grafech TrendWatcheru a ContentBrainu.
- **Bez pravidla jednoho zapisovatele:** stránka nemá `<meta name="dash-one-writer">`, protože skripty přepisují obsah sekcí přímo; kontrola stránky proto takové zápisy nehlásí jako chybu.

## Obsah dashboardu

Šest pohledů, každý rozdělený na samostatné stránky. Pohled, stránka, stanice a síť se vybírají v bočním panelu, období kalendářem pod nadpisem. Vedle kalendáře je rozsah a s čím se změny srovnávají. Vlastní období se srovnává se stejně dlouhým úsekem těsně před ním. Období končí posledním celým dnem: když má poslední den v datech méně než polovinu obvyklého počtu příspěvků (je to jen začátek dne, kdy vznikl export), do období ani týdenních grafů se nepočítá a stav dat, hlavička i kalendář to napíšou. Když období končí méně než 2 dny před dnem dat, změny interakcí, mediánu, zhlédnutí, míry interakce, komentářů, sdílení a videí vynechají poslední dny v obou obdobích, protože nejnovější příspěvky ještě sbírají interakce; hlavička to připíše. Změna za období kratší než týden, z méně než 30 příspěvků nebo u podílu nad obvyklým z méně než 100 hodnocených příspěvků se ukáže bez barvy jako „malý vzorek, orientačně“ a souhrn ji do hodnocení nepočítá; stejný práh 30 příspěvků platí pro změny v tabulkách (bez barvy s poznámkou pod tabulkou) a pro vítěze a postřehy (nejsilnější síť, největší posun, nejlepší typ obsahu):

- **Celá skupina:** součty za všechny stanice, karty stanic vedle sebe a vývoj po stanicích.
- **Horní menu:** lišta nad celým nástrojem přepíná nástroje Rádia na sítích, TrendWatcher a ContentBrain (parametr `tool`, `renderTool()`). Přepnutí zpět zachová pohled a filtry. Všechny tři nástroje mají stejný levý panel: logo nástroje, Pohledy s ikonami, výběr (stanice, trh) a Stav dat; na mobilu se panel složí do vodorovných pruhů, značka a výběr jsou v jednom řádku a varování o stáří dat je krátký štítek. TrendWatcher a ContentBrain ho skládají přes `sideNav()`.
- **TrendWatcher:** radar vznikajících kreativních trendů, odděleně pro svět, Česko a Slovensko (parametr `twm`), se záložkami Trendy, Neobvyklá videa, Sledovaní autoři, Přenos mezi trhy, Nápady pro rádia, YouTube: objevování a Zdroje a pokrytí (parametr `twv`, `renderTW()`). Trendy a neobvyklá videa se přepínají po 3, 7, 30 a 90 dnech (parametr `twd`). Pohledy začínají souhrnem hlavních čísel trhu a grafem: Trendy pruhem fází, který filtruje karty i mapu (parametr `twst`; barvy fází jsou odlišitelné i při barvosleposti), a mapou trendů (skóre vzniku × důvěra), Neobvyklá videa grafem stáří × násobek normálu, Sledovaní autoři grafem velikost účtu × nejlepší video, Přenos mezi trhy časovou osou prvního zachycení ve světě, v Česku a na Slovensku. Klik na bod otevře kartu. Pod každým grafem je sbalená tabulka se stejnými čísly (pro čtečky obrazovky a kopírování). Karty jsou v mřížce; karta trendu má hlavní čísla a graf nových příspěvků, příklady a kreativní rozbor se rozbalí; rozbor, nápady i watchlisty zadává redaktor přes import, nejlépe vyplňovací tabulkou `trendwatcher/examples/sber_trendu.xlsx` (návod, české sloupce, nabídky hodnot), kterou `cli.py import`, `cards` a `watchlist` čtou přímo. Čte datovou sadu `trendwatcher`, teď s modelovými daty se štítkem SYNTHETIC DEMO z `cli.py demo`; ostrý export je nahradí. Bez sady ukazuje prázdný stav. Skóre vzniká jen z ručního importu, YouTube pravidla API dovolují jen pro objevování. Spuštění a metodika jsou v `trendwatcher/README.md` a `trendwatcher/docs/METODIKA.md`.
- **ContentBrain:** porovná vlastní příspěvky s trendy a skládá doporučení obsahu pro celou skupinu, nebo stanici (parametr `cbs`) a trh trendů (`cbm`). Pohledy (`cbv`): Doporučení (recept jako štítky, mřížka karet s hlavním číslem a „Proč“, trendy k zapojení; společné výhrady v „Jak číst doporučení“), Trendy (graf životního cyklu a trendy seskupené podle verdiktu), Souvislosti (síť tagů ze skutečných dat s přepínačem `cbn`, přenos trendů mezi trhy, životní cyklus, autoři a trendy), Mezery a rezervy, Jak to počítá. Přepínač trhu je jen u Trendů a Souvislostí. Doporučení z vlastních dat stojí na Anatomii hitu, Tématech a zabarvení a Stejném obsahu; trendy jsou zatím SYNTHETIC DEMO, proto je ukazují jen Trendy a Souvislosti se štítkem a do Doporučení ani do Mezer a rezerv se nepočítají. Logika je v `LOGIKA.md`.
- **Podstanice** (regionální a DAB+ verze stanice): podstanice je účet bez sítě, typ určuje tabulka `SUB_KIND` (hlavní, DAB+, ostatní, jinak regionální), `ACC_ALIAS` spojí názvy lišící se velikostí písmen. Vybraná podstanice má všechny pohledy jen za sebe. Sledující zůstávají za celou stanici.
- **Stanice** (položka v menu, pod ní její podstanice a sítě): totéž jen za danou stanici a její pořadí mezi ostatními.
- **Přehled / Analytika / Listening / Obsah / Reporty:** pět pohledů na stejná data; období a síť platí ve všech. Pod nadpisem je filtr cíle s počty příspěvků, když data cíle obsahují, jinak se filtr nezobrazí; vybraný cíl zúží všechna čísla a výkon proti obvyklému se počítá zvlášť pro každý cíl. Boční panel ukazuje pod pohledy tlačítka stránek vybraného pohledu; každé načte jen svou stránku.

### Přehled

Rozvržení a vzhled převzaté ze šablony kampaňového dashboardu (obrázek od uživatele, 3. 11. 2026): boční panel s navigací, hustá mřížka karet, dlaždice s prstenci, barevné karty upozornění a souhrnný pruh. Prvky šablony, ke kterým nejsou data (ROAS, konverze, sentiment, demografie, cíle kampaně), nahrazují ukazatele z našich dat.

| Část | Co ukazuje |
|---|---|
| Boční panel | název, počet stanic a účtů, rolovací menu stanic a sítí, pět pohledů, tlačítka stránek vybraného pohledu (u Upozornění počet; stránky Přehledu v pěti sbalitelných skupinách Základ, Účty a stanice, Co funguje, Hlídání a Data s odkazem Všechny příspěvky ↗ do Obsahu, otevřená je skupina aktuální stránky, na mobilu bez skupin), dole stav dat: datum, neúplný den exportu, zdroj, kdy se data načetla, počet příspěvků, podíl příspěvků s dosahem nebo zhlédnutím |
| Výběr dat | menu v bočním panelu: Celá skupina a jednotlivé stanice (u stanice tečka její barvy), pod nimi podstanice s typem a sítě; u stanice s více podstanicemi stránka Podstanice s kartou za každou a postavením ve skupině; kalendář pod nadpisem: dva měsíce s výběrem rozsahu (dny bez dat nejdou vybrat), rychlé volby posledních dní a měsíců; štítek vybraného účtu |
| Hlavička | nadpis „Celá skupina“ nebo název stanice s obdobím, zdroj a datum dat; výběr období (7 / 28 / 56 dní nebo kalendářní měsíc) a sítě, vybraný účet jako štítek s křížkem |
| Souhrn: velín | vzhled řídicího pultu (rohové zaměřovače panelů, jemná mřížka, kódy panelů 01–04 a stanic S1–S4); ovládací lišta se štítkem Velín, dnem posledních dat a přepínačem metriky interakce / zhlédnutí / příspěvky (parametr `vmet`), který řídí velké číslo, graf i stanice; hlavní karta se zvolenou metrikou a změnou jako barevný štítek se šipkou, stavem období s kontrolkou (lepší / horší než minule / smíšené podle interakcí, mediánu a podílu nad obvyklým, barva zaměřovačů podle stavu), nejsilnější sítí podle mediánu výkonu (aspoň 30 hodnocených příspěvků) a grafem zvolené metriky po týdnech za 16 týdnů se zářící čarou, stupnicí, linkou běžného týdne (medián 16 týdnů), body týdnů, vyznačeným obdobím, zaměřovačem na nejvyšším týdnu, pulzujícím posledním týdnem a odečtem týdne myší, klepnutím nebo šipkami (s rozdílem proti běžnému týdnu); pod grafem odkaz na rozšířený graf ve Vývoji, zbylé dvě metriky s malým průběhem (klik je přepne do grafu) a běžný příspěvek (medián) se změnou; vpravo ciferníky z dílků: **nad obvyklým** (podíl hodnocených příspěvků s aspoň obvyklým výkonem účtu, změna v p. b., značka běžné úrovně 50 %) a **aktivní účty** (kolik účtů publikovalo); sledující; pruh rozložení zvolené metriky mezi stanice (klik otevře sken); pás stanic (u vybrané stanice podstanic) seřazený podle zvolené metriky s pořadím, podílem číslem i pruhem přes horní okraj, změnou a 16týdenním průběhem; najetí ukáže průběh stanice v hlavním grafu, kurzor odečtu je synchronní v hlavním grafu i průbězích všech stanic; klik rozbalí sken stanice (sítě, výkon, účty, nejlepší příspěvek) s tlačítkem pro přepnutí dashboardu na stanici; při prvním otevření náběh panelů (odkrytí lišty, zaměření rohů); animace se při omezeném pohybu vypnou; na šířce do 1 100 px jeden sloupec; pod velínem odkaz „Jak číst tato čísla“ na pojem Stav období ve stránce metodiky |
| Kam se podívat | pod souhrnem čtyři karty s kódy K1–K4 ve dvou sloupcích a s odkazem: počet upozornění s děleným pruhem podle druhu a řádkem s první položkou každého druhu (klik otevře Upozornění a rozsvítí kartu druhu), nejlepší příspěvek období s výkonem velkým číslem, začátkem textu, interakcemi a zhlédnutími, odkazem na detail a 2. a 3. místem, nejsilnější kombinace z Anatomie hitu s ukazatelem podílu hitů, značkou běžné úrovně sítě, odečty kombinace / běžně / rozdíl, grafem podílu hitů po časových oknech a přepínačem až tří kombinací, nejsilnější formát (typ obsahu na síti) s pořadím typů obsahu podle výkonu; karta bez dat se vynechá |
| Stránky v této části | mapa podstránek Přehledu ve skupinách jako v bočním panelu; každá karta má popis a živý údaj (počet stanic s příspěvky, změna interakcí, nejsilnější síť, nejlepší příspěvek, podíl hitů, kolik účtů dělá polovinu interakcí, nejsilnější den, počet upozornění…) a vede na stránku; hledání nad mapou bez ohledu na diakritiku (Enter otevře první stránku, klávesa / do hledání skočí); skupiny ukazují počet stránek; ve vzhledu velínu s kódy skupin (A, B…) a stránek (A1, A2…), živým údajem jako odečtem s kontrolkou a šipkou při najetí |
| Stanice ve skupině (celá skupina) | konzole stanic ve vzhledu velínu: lišta s přepínačem metriky interakce / zhlédnutí / příspěvky (parametr `vmet`, sdílený s velínem), pruh rozložení s kódy S1… (najetí zvýrazní stanici, klik ji otevře) a karta za každou stanici v pořadí podle zvolené metriky: kód, podíl číslem i pruhem přes horní okraj, hodnota se změnou, 16týdenní průběh s odečtem týdne ve všech kartách naráz, stupnice Nad obvyklým z dílků, aktivní a ztichlé účty jako tečky, srovnávací řádky ostatních metrik a běžného příspěvku (najetí zvýrazní řádek ve všech kartách s pořadím), nejsilnější síť a nejlepší příspěvek; u stanice s podstanicemi stejná konzole pro podstanice (P1…); klik otevře stanici |
| Postavení ve skupině (stanice) | pořadí a podíl stanice ve skupině, běžný příspěvek proti mediánu stanic a tabulka všech stanic se zvýrazněnou vybranou; klik na řádek přepne stanici |
| Vývoj po týdnech | rozšířený hlavní graf Souhrnu ve vzhledu velínu: pohled Celkem (výchozí, stejná řada jako hlavní graf velínu), Stanice (u celé skupiny) a Sítě; metrika interakce, zhlédnutí, příspěvky nebo medián na příspěvek, společná s velínem (medián má jen Vývoj, velín pak ukáže interakce; v pohledu Celkem je to medián všech příspěvků týdne); lišta s datem odečteného týdne, plochy a čáry za 16 týdnů, popisek dvou nejsilnějších týdnů (aspoň 3 týdny od sebe), pulzující poslední body; při odečtu body na čarách a panel řad pod grafem (kód S1…/N1…, u celku Σ, pořadí, hodnota, pruh, podíl a změna proti předchozímu týdnu; týden, který ještě roste, změnu interakcí neukazuje); najetí zvýrazní řadu, klik ji připne; tažením nebo kliknutím se vybere období pro celý dashboard, pod grafem je souhrn výběru a odkazy na Nejlepší příspěvky a Mapu příspěvků |
| Sítě: příspěvky nad obvyklým | řádky sítí ve vzhledu velínu (LCARS koncovka s pořadím, pruh jako světelný meč, který se při načtení rozsvítí) seřazené podle podílu (sítě s méně než 30 hodnocenými až za ostatními, bez barvy a s poznámkou „malý vzorek“): název, „nad běžnou“ / „pod běžnou“, počet příspěvků, číslo a pruh 0–100 % s čárkovanou ryskou 50 % = běžná úroveň; klik nastaví filtr sítě, druhý klik ho zruší |
| Podíl na interakcích | tenký pruh rozložení a řádky stanic ve stejném vzhledu (LCARS koncovka s pořadím, světelný meč) (při výběru stanice nebo účtu účtů) v barvách stanic s počtem příspěvků, podílem a pruhem; najetí zvýrazní řádek i jeho díl v pruhu, klik na stanici nastaví filtr stanice; pod tím mix obsahu podle typu stejnými řádky, každý typ s pevnou barvou, a odkaz na Typy obsahu |
| Nejlepší příspěvky | jediný seznam příspěvků podle výkonu proti obvyklému se záložkami Nejlepší (5), Nejslabší (5) a Rozjíždí se (s počtem, ukazuje nejvýš 10); řádky ve vzhledu velínu: LCARS koncovka s pořadím v barvě sítě, titulek s odkazem na příspěvek, síť, účet, typ, datum, zhlédnutí a interakce, výkon a pruh světelného meče (výkon ÷ nejlepší v seznamu); „Detail →“ otevře detail příspěvku; Mapa příspěvků, Upozornění a postřeh Nejlepší příspěvek sem jen odkazují |
| Žebříček účtů | 12 nejsilnějších účtů podle interakcí, běžného příspěvku nebo počtu příspěvků (parametr `rmet`); řádky zůstávají na stránce a při změně se přeskupí; barva pruhu je stanice (legenda nad žebříčkem), síť je napsaná textem; změna odpovídá vybrané metrice a počítá se od 3 příspěvků v obou obdobích; kliknutím se vybere účet |
| Vývoj pořadí | 10 nejlepších účtů posledního týdne a jejich pořadí za 12 týdnů (po 7 dnech zpět ode dne dat) podle interakcí nebo běžného příspěvku; bere celou historii ve výběru stanice, sítě a účtu; řadí se účet s aspoň 3 příspěvky v týdnu, týden mimo první desítku nebo s málo příspěvky čáru přeruší; seznam největších posunů za 4 týdny, klik vybere účet |
| Mapa příspěvků | každý hodnocený příspěvek (starší než 2 dny) jako tečka podle výkonu proti obvyklému příspěvku účtu, po stanicích nebo sítích (parametr `pmap`); rozložení počítá `d3-force`, kreslí se do canvasu, nad 4 000 příspěvků jen nejvýraznější; popisek po najetí, klik otevře detail; pod grafem odkaz na Nejlepší příspěvky |
| Frekvence × výkon | účty s aspoň 3 příspěvky jako body podle počtu příspěvků a běžného příspěvku (logaritmická osa), každá síť ve vlastním grafu; od 4 účtů v síti dělí mediány účty na Zkusit přidat, Držet, Prověřit a Ubrat a zlepšit; popisek po najetí, klik vybere účet; pod grafy až 6 účtů ke zvážení z obou krajních skupin |
| Rozdělení výkonu | účty s aspoň 5 hodnocenými příspěvky: prostřední polovina příspěvků, 80 % příspěvků a medián proti obvyklému výkonu účtu (logaritmická osa), běžný rozsah a podíl tří nejsilnějších příspěvků na interakcích; řazení Nejvíc kolísá, Nejstabilnější, Nejvíc táhnou hity (poslední jen účty s aspoň 10 příspěvky); klik přepne na účet |
| Struktura skupiny | plošný graf účtů seskupených po stanicích, plocha je podíl na interakcích nebo příspěvcích ve výběru; nahoře počet účtů tvořících polovinu celku, podíl největšího účtu a tří největších; po najetí oba podíly; klik přepne na účet |
| Anatomie hitu | hit je příspěvek bez prokázané placené podpory s aspoň 3× obvyklým výkonem a 20 interakcemi; barva ukazuje popisný podíl proti síti, rámeček je pouze observační screening času proti ostatním časům uvnitř stejného účtu, typu a měsíce; zohledňuje počet buněk a vyžaduje srovnávací data; výsledek se ověřuje experimentem |
| Témata a zabarvení | otagovaný vzorek 3 002 příspěvků z archivu 3. 11. 2026 (sada `tagy`, 1 501 hitů a 1 501 běžných, dvě kola: 2 002 z prvních 120–150 znaků textu a 1 000 z prvních 200 znaků), tagy téma, zabarvení, spouštěč a výzva, tagoval Claude naslepo; shoda kol na 40 kontrolních příspěvcích je v LOGIKA.md; řídí se výběrem stanice, sítě a účtu, ne obdobím; poměr je Mantel-Haenszelův poměr šancí uvnitř stejného účtu, sítě a typu obsahu s intervalem z = 3,1, tag pod 20 příspěvků se nehodnotí; shrnutí spolehlivých rozdílů, graf všech tagů, matice tag × stanice (procento hitů, barva proti běžnému podílu stanice, šrafování pod 20 příspěvků), kombinace zabarvení + spouštěč od 30 příspěvků jako hypotézy, klik ukáže příklady; výběr pod 500 příspěvků je označený jako tip; podíl hitů ve vzorku 1 : 1 není šance na hit |
| Stejný obsah | stejná stanice a stejný začátek textu (40 znaků po očištění, aspoň 25) na Facebooku i Instagramu do 7 dní; bere celou historii ve výběru stanice a účtu, s vybranou sítí se nezobrazí; síť vede při aspoň 2× vyšším výkonu proti svému obvyklému příspěvku (medián účtů sítě) a nejsilnějším příspěvku s aspoň 20 interakcemi; podíl vedení za vše, po stanicích a typech obsahu od 20 případů, tučně převaha větší než náhoda; seznam nejsilnějších příspěvků na každé síti, klik otevře detail |
| Kalendář výkonu | každý den od začátku dat jedna buňka, týdny od pondělí; přepínač Výkon (medián výkonu proti obvyklému, méně než 3 hodnocené příspěvky = šrafování), Interakce a Příspěvky; bere celou historii ve výběru stanice, sítě a účtu; interakce patří ke dni publikace; seznam pěti nejsilnějších dnů, klik na den ukáže jeho příspěvky |
| Čas publikace | jediná stránka o čase publikace: mapa den × hodina, nebo den × tříhodinový blok (přepínač `hgr`) za 120 dní proti příspěvkům stejného účtu, typu obsahu a měsíce; buňka je medián denních mediánů, méně než 5 příspěvků nebo 3 dny = prázdná; rámeček = dny nad 1,0 převažují víc než náhodou, orientačně; až 3 doporučené časy ze zobrazené mapy; Dny v týdnu stejným oknem a metodou, zvýrazněný nejsilnější den s rámečkem |
| Upozornění a špičky | karty Rozjíždí se (zelená: počet příspěvků z posledních 3 dní nad 3× obvyklého, nejvyšší násobek a odkaz na záložku Rozjíždí se v Nejlepších příspěvcích), Ztichlé účty (žlutá), Slabší výkon (červená), Méně příspěvků (modrá), po 3 položkách; klik vybere účet |
| Co se stalo | věta o období a až 5 automatických postřehů; posun mediánu jen u dvojic stanice × síť s aspoň 30 příspěvky v obou obdobích; u celé skupiny navíc stanice s největším podílem a největší změna interakcí stanice; postřeh Nejlepší příspěvek odkazuje na Nejlepší příspěvky |
| Co funguje: typy obsahu | za každou síť panel ve vzhledu velínu (LCARS záhlaví s typem, který vede); typy seřazené od nejsilnějšího s pořadím, mediánem interakcí, počtem příspěvků, podílem na příspěvcích sítě a pruhem světelného meče (medián ÷ nejsilnější typ sítě); na širší obrazovce panely vedle sebe |
| Stanice a účty | přepínač tabulky stanice × síť / všech účtů (řazení kliknutím na sloupec, poslední příspěvek a ztichnutí; s listem „Dosah účtů“ sloupec unikátního dosahu za přesně vybrané období); míra interakce ve dvou sloupcích, z dosahu a ze zhlédnutí; změna mediánu z méně než 30 příspěvků bez barvy s poznámkou; dvojice bez příspěvků na konci, účty bez příspěvků v obou obdobích skryté a vyjmenované pod tabulkou |
| Jak číst čísla | jedna stránka metodiky pro celý dashboard (položka na konci bočního panelu u každého pohledu): pojmy v oddílech Výkon a srovnání, Příspěvky a účty, Listening a Reporty, s kotvami a rozcestníkem; počty placených, organických a příspěvků s neznámou distribucí z aktuálního výběru; co v datech chybí. Otazník u nadpisu karty a odkaz pod velínem otevřou stránku přímo na pojmu |

### Analytika

Grafy a funkce podle analytické části šablony Social Media Dashboard Kit (https://social-media-dashboard-kit-code.vercel.app/), v našem vzhledu a barvách.

| Část | Co ukazuje |
|---|---|
| Souhrn | otázka „Co a kdy funguje?“ s odpovědí z čísel (nejsilnější formát, čas a míra interakce na Instagramu); karty Stojí za pozornost: nejlepší čas (bez něj nejsilnější den), nejsilnější formát, hashtag nad obvyklým, podíl videí; 7 dlaždic na příspěvek (s listem „Dosah účtů“ 8): míra interakce (podle dosahu, u zhlédnutí zvlášť), reakce, komentáře, sdílení a uložení na příspěvek, medián zhlédnutí videa, unikátní dosah vybraného účtu za přesně zadané období se zdrojem a průměrným počtem zhlédnutí na člověka (za skupinu a stanici „—“, nesčítá se); mapa podstránek ve skupinách Výkon, Srovnání, Hashtagy, Video; karta nejlepšího času vede na Přehled · Čas publikace, nejsilnějšího formátu na Přehled · Typy obsahu s živým údajem |
| Skladba interakcí po týdnech | vrstvené plochy za 16 týdnů: reakce, komentáře, sdílení, uložení, s podíly v popisu |
| Srovnání a metriky stanic | radar šesti ukazatelů (interakce, příspěvky, běžný příspěvek, nad obvyklým, míra interakce IG, zhlédnutí) jako poměr k nejlepší stanici a tabulka hodnot |
| Hashtagy | oblak a tabulka hashtagů s počtem použití, mediánem interakcí a trendem (nový, roste, klesá) |
| Síť hashtagů | hashtagy použité spolu aspoň dvakrát jako síť (nejvýš 40 nejčastějších, tvary s diakritikou i bez ní sloučené); velikost je počet příspěvků, barva převažující stanice, čára společné příspěvky; přepínač Bez názvů stanic / Všechny hashtagy, tabulka 8 nejčastějších dvojic s výkonem, klik otevře příspěvky v Obsahu; popisek uvádí pokrytí a stanice bez hashtagů |
| Stories, Shorts a Reels | krátká videa: počet, medián zhlédnutí, dokoukanost a komentáře, tabulka formátů po sítích (`shortStats()`) a galerie nejsledovanějších Reels a Shorts. Stories v archivu nejsou, proto sekce říká, že chybí; čísla se nedopočítávají. Dokoukanost má jen YouTube, Facebook neodliší reels od běžných videí |
| Všechna videa | počet, zhlédnutí, doba sledování a dokoukání, kde jsou data; nejlepší videa |
| Souhrn podle sítí | jediná tabulka sítí: sledující, příspěvky, interakce se změnou, Nad obvyklým (stejné číslo jako karta Sítě v Přehledu), zhlédnutí, dosah, míra interakce z dosahu a ze zhlédnutí zvlášť; změna interakcí a Nad obvyklým s méně než 30 příspěvky bez barvy; klik na řádek nastaví filtr sítě; pod tabulkou odkaz na Typy obsahu |

### Listening

Archiv nemá texty komentářů ani zmínky, proto se konverzace počítá z počtů komentářů a sdílení. Sentiment čte známky z denního běhu u příspěvků v `content` (`cPos`, `cNeu`, `cNeg`, `quotes`, u Facebooku druhy reakcí `rLove` až `rAngry`), takže platí všechny filtry; dokud známky nejsou, ukazuje „Čeká na data“. Ukázkové sady `mentions` a `sentiment` se nepoužívají.

| Část | Co ukazuje |
|---|---|
| Souhrn | otázka „O čem a kde lidé mluví?“ s odpovědí z čísel; karty Stojí za pozornost: průběh komentářů za 16 týdnů s nejsilnějším týdnem, nejdiskutovanější příspěvek, kde se diskutuje; dlaždice komentáře, komentáře na příspěvek, podíl příspěvků s komentářem, sdílení, nejvíc diskutující stanice nebo účet, sentiment až s ohodnocenými komentáři; mapa podstránek ve skupinách Nálada, Objem a místo, Příspěvky |
| Sentiment | budík −1 až +1 a prstenec z hodnocených komentářů, podíl pozitivních a negativních po týdnech, nálada po stanicích nebo účtech a po sítích, reakce na Facebooku s vlastním skóre (srdíčko a objetí proti smutku a hněvu), ukázky bez jmen autorů, příspěvky s nejhorší náladou |
| Komentáře po týdnech | čáry za 16 týdnů po stanicích (celá skupina) nebo po sítích (stanice) |
| Kde se diskutuje | prstenec podílů sítí na komentářích |
| Komentáře na příspěvek | po stanicích (celá skupina) nebo po účtech (stanice): komentáře, na příspěvek a změna |
| Nejdiskutovanější | příspěvky s nejvíc komentáři, s odkazem |

### Obsah

Podle stránky Content šablony. Archiv má jen zveřejněné příspěvky, proto chybí záložky naplánovaných příspěvků a konceptů.

| Část | Co ukazuje |
|---|---|
| Shrnutí nad seznamem | otázka „Co jsme publikovali a jak to dopadlo?“ s odpovědí (počet příspěvků se změnou, podíl nad obvyklým, nejčastější typ); karty nejlepší a nejslabší příspěvek (otevřou detail), nejsilnější formát, příspěvky, které ještě sbírají |
| Příspěvky | seznam příspěvků období po 30 se záložkami typu (Vše, Videa, Fotky, Carousely, Odkazy, Text, jen neprázdné, s počty), hledáním v textu, účtu i hashtagu a řazením (nejnovější, nejlepší, nejslabší, nejvíc interakcí, nejvíc komentářů); jediný seznam všech příspěvků, Přehled na něj odkazuje; u řádku stav (nad obvyklým, pod obvyklým, zatím sbírá, bez měřítka), síť, reakce, komentáře, sdílení a výkon |
| Detail příspěvku | otevře se kliknutím, „Zavřít“ vrací tam, odkud byl otevřený: text, hashtagy a odkaz; výkon proti obvyklému příspěvku účtu s pruhy a pořadím mezi příspěvky účtu; dlaždice všech známých metrik s hodnotou „obvykle“; náhled příspěvku (sada `nahledy`, jinak síť, formát a důvod, i když se náhled kvůli limitu sady nevešel); poměry formátu podle sítě (např. uložení a sdílení na dosah u carouselu, podíl prokliků u odkazu, zhlédnutá část u videa) s mediánem příspěvků účtu ve stejném formátu; skladba interakcí; u videa retence: modelovaná křivka (štítek „MODELOVANÁ“, třída Model s přeskočením nebo Model z průměru) s podílem diváků ve 3. s a ve čtvrtinách délky, jinak důvod a co doplnit (do listu archivu nebo do doplňkové tabulky); 5 dalších příspěvků účtu. Na záložce Videa v seznamu je tabulka retence síť × formát a filtr třídy |

### Reporty

Podle stránky Reports šablony, ale reporty se opravdu sestaví z dat dashboardu pro vybranou stanici a síť. Reporty kampaní, konkurence a publika nejsou, protože k nim chybí data.

| Část | Co ukazuje |
|---|---|
| Šablony reportů | Měsíční výkon (vybraný nebo poslední celý měsíc), Týdenní souhrn (7 dní), Srovnání sítí (tabulka metrik, radar, typy obsahu), Srovnání stanic, Audit obsahu (typy, dny, časy, hashtagy, nejlepší a nejslabší příspěvky), Manažerské shrnutí; u každé období, ke kterému se sestaví |
| Report | hlavní čísla se změnou, co se stalo, tabulky a pruhy podle šablony, doporučení; tlačítko Stáhnout uloží report jako stránku HTML, kterou jde v prohlížeči vytisknout do PDF |
| Export dat | CSV příspěvků období, tabulky stanice × síť a účtů, pro český Excel |

Stahování nabídne soubor přes schopnost `downloads` prostředí claude.ai (uživatel uložení potvrdí); kde není, zkusí běžný odkaz ke stažení.

### Experimenty

Redakce tu vede testy obsahu podle zadání v8.2: hypotéza, kontrola (A) a test (B) z už zveřejněných příspěvků jednoho účtu, sítě, formátu a distribuce, primární cíl a metrika jen z povoleného seznamu, referenční skupina (medián, N a rozptyl ostatních dozrálých příspěvků účtu), vlastník, termín verdiktu, verdikt WIN / FAIL / NEUTRAL s důvodem a dalším krokem. Výběr stanice, sítě a období v bočním panelu se tu neuplatní.

| Stránka | Co ukazuje |
|---|---|
| Experimenty | Běží, Čeká na verdikt, Vyhráno / prohráno za 30 dní, Test Velocity; tabulka testů s primární metrikou, rozdílem proti mediánu a N, stavem („Sbíráme data — chybí X příspěvků“), výsledkem a termínem |
| Nový experiment | formulář: název, hypotéza, účet a síť, formát, primární cíl, distribuce, primární metrika (povolený seznam pro síť × formát × cíl, metriky bez dat v archivu zakázané s důvodem), nejvýš 2 sekundární, popis A a B, vlastník, minimální N, termín, UTM u Návštěvnosti a Registrace, výběr příspěvků; kombinace bez měřitelné metriky se odmítne |
| Detail experimentu | kontrola, test a referenční skupina (medián, N, rozptyl, coverage, příspěvky), časová osa publikací a dozrání, sekundární metriky, návrh verdiktu; editor vydá verdikt s důvodem z povoleného seznamu a dalším krokem, nebo prodlouží sběr o 7 dní; audit změn; po verdiktu je test uzamčený |
| Knihovna poznatků | karty vyhodnocených testů (co jsme zjistili, pro jaký formát a síť, platnost 90 dní), filtr, hledání, Znovu otestovat |
| Dostupnost metrik | matice povoleného seznamu s dostupností v archivu, sekundární metriky, vyřazené metriky a jejich náhrady |
| Pravidla testů | osm pravidel zadání (hypotéza, fotka ≠ video, medián + N + rozptyl, setrvačnost, žádný shadowban, jen měřitelné metriky, N/A ≠ 0, jmenovatel u Share Rate) |

Detail příspěvku v Obsahu ukazuje odznak testu, ve kterém příspěvek je. Z archivu jde zatím testovat Instagram (fotka, carousel, Reels) a YouTube; Facebook nemá v archivu dosah. Srovnání mediánů je orientační, ne statistický test. Výpočty a prahy popisuje `LOGIKA.md` (část 10a).

**Vzhled:**
- Tmavě modré pozadí (`--bg #0b1220`, karty `#121a2b`), oranžový akcent `#ff7a1a` jen pro ovládání a navigaci, azurová `#22b8cf` pro ciferník aktivních účtů, zaměřovače velínu a pruhy. Stránka je vždy tmavá. Celý projekt (dashboard, TrendWatcher, ContentBrain, Reporty, Experimenty) má vzhled velínu: karty, dlaždice a karty rozcestníků mají rohové zaměřovače a jemnou mřížku, nadpisy karet jsou neproporcionálním písmem s kódem 01, 02… podle pořadí viditelných karet, záhlaví tabulek, přepínače a popisky jsou ve stejném stylu; mapy stránek všech rozcestníků mají kódy skupin a stránek. Grafy mají vzhled hlavního grafu velínu: čáry, sloupce, výseče, body a radar září ve vlastní barvě, mřížka je přerušovaná azurová, plochy pod čarami ve Vývoji po týdnech mají přechod, kurzor odečtu je přerušovaný a popisek bodu má azurový rámeček se září. Stránky velínu sdílejí stejné prvky: kódy (S1, 01…) jako koncovky LCARS zaoblené vlevo, pruhy hodnot jako světelné meče s bílým jádrem a září na stupnici po 10 %, pruhy rozložení se zaobleným koncem a lišty konzolí s azurovou koncovkou. Stránky Účty a stanice mají řádky s koncovkou pořadí v barvě stanice a pruhy jako světelné meče, Struktura skupiny zářící čísla a dlaždice. Stejné prvky má celý projekt: seznamy příspěvků s koncovkou pořadí, pruhy hodnot jako světelné meče, buňky heatmap, upozornění, řádky obsahu, pravidla testů a tlačítka ve tvaru koncovky LCARS a tabulky s azurovou koncovkou v záhlaví.
- Každá barva má jeden význam. Sítě (`NET_COL`): Facebook `#3987e5`, Instagram `#d8482e`, TikTok `#199e70`, YouTube `#c08800`, X `#d55181`, Threads `#9085e9`.
- Stanice mají vlastní světlou paletu mimo odstíny sítí (`STATION_COL`, podle abecedního pořadí): `#f0da1c`, `#ff85a2`, `#49f7d0`, `#b4c0ff` pro první čtyři stanice, další dostanou záložní barvy. Od sítí se liší odstínem i světlostí, takže se nepletou ani při barvosleposti. Účty vybrané stanice mají její barvu, od nejsilnějšího čím dál tlumenější; typy obsahu nemají vlastní barvu (neutrální odstíny podle pořadí řádku), Ostatní je průsvitně šedé.
- Škála výkonu (heatmapy, Anatomie hitu, Témata a zabarvení, Kalendář výkonu) jde od švestkové `--neg #a04a96` (pod obvyklým) přes tmavý střed k azurové `--pos #22b8cf` (nad obvyklým); text v buňce je světlý nebo tmavý podle toho, co má proti barvě buňky větší kontrast. Zelená, žlutá a červená jen pro stav a směr změny, vždy se slovem nebo šipkou. Palety jsou ověřené simulací barvosleposti, čísla jsou v `LOGIKA.md` (část 13).
- **Písmo:** velikosti jdou ze stupnice tokenů `--fs-11` až `--fs-60` (11, 12, 13, 14, 16, 20, 24, 32 a pro velká čísla 44 a 60 px); nic není menší než 11 px. Štítky, kódy, nadpisy karet a čísla jsou neproporcionálním písmem, věty a vysvětlivky systémovým písmem bez verzálek.
- **Kontrast:** text má proti podkladu aspoň 4,5 : 1 (tlumený text `--muted #8792a8`, červený text `--bad-text #ec6166`); výjimky jsou ve Známých limitech v `LOGIKA.md`. Velikosti písma i kontrast hlídají testy.

**Mobil (pod 900 px):** boční panel se změní na pruh s vodorovně posuvnými pohledy a stránkami bez stavu dat, menu stanic je přes celou šířku, kalendář se otevírá pod tlačítkem s měsíci pod sebou, karty jdou pod sebe, tabulky se posouvají do strany. Přepínače, tlačítka, čipy a řádky seznamů mají na dotyk aspoň 32 px (platí i pro dotyková zařízení nad 900 px), textové odkazy a otazníky mají neviditelně rozšířenou plochu a body grafů zásahový kruh. Kalendář výkonu jde pod 700 px po týdnech pod sebou. Pod 600 px jsou názvy příspěvků a účtů v seznamech na dva řádky místo zkrácení.

## Aktuálnost dat a historie

- Přehled ukazuje stav dat k nejnovějšímu dni publikace ve výřezu; datum je v hlavičce. Novější data přinese další import nebo denní běh. Skutečná data starší než 3 dny stránka označí upozorněním nahoře a v boxu Stav dat.
- Sledující jsou v archivu jen za stanici a síť; při výběru účtu je karta prázdná.
- Přehled nemá výběr dne v minulosti; data se načtou při otevření stránky.
- Sledující mají zatím jeden snímek (3. 11. 2026, jen Instagram), takže u nich není změna ani průběh. Historie vzniká v `data/historie/sledujici.csv`.

## Agenti a denní běh

Podrobnosti o agentech jsou v [AGENTI.md](AGENTI.md).

**Denní běh** (skill [`denni-beh`](.claude/skills/denni-beh/SKILL.md)) je naplánovaná úloha „Rádia na sítích: denní běh“ (v 6:00), která je vypnutá: tento dashboard slouží k vývoji a aktuální data se nahrávají do firemní verze přes přenosový balík. Spustit se dá ručně („spusť denní běh“) nebo znovu zapnout v naplánovaných úlohách. Zapnutá běží jen při otevřené aplikaci Claude; když je zavřená, proběhne po jejím spuštění.

1. `sber-dat` souběžně s `hlidac-konkurence`: stažení dat včetně komentářů příspěvků mladších 14 dní. Pak `rozbor-nalady` ohodnotí nové komentáře a `pipeline/komentare.py` uloží známky do `data/historie/komentare.json`; texty zbaví odkazů, e-mailů, telefonů a @zmínek a jména autorů neukládá. `normalize.py` z historie doplní počty a nejvýš dvě ukázky k příspěvku (ve výřezu ukázky jen za posledních 30 dní).
2. `kontrola-dat`: spustí `pipeline/normalize.py`, který pevně převede surová data na čisté sady, ověří je proti schématu a zapíše verdikt do `kontrola.json`. Agent výsledek jen hodnotí, verdikt může zpřísnit, ne povolit.
3. Denní snímek do `data/historie/` (sledující, kopie čistých dat) a sestavení `weekly`.
4. `publikace-dashboardu`: nahrání do dashboardu, jen při verdiktu „připraveno“.
5. Vždy se zapíše záznam o běhu (`runs`), i když se všechny kroky přeskočily. Když se ze žádného zdroje nestáhlo nic, má běh stav `error` a shrnutí začíná větou „Nic se nestáhlo“.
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
- `weekly` je jeden řádek na stanici a týden (označený pondělím): součet sledujících za sítě k poslednímu dni týdne; síť bez snímku v týdnu se počítá posledním známým stavem, včetně snímku před začátkem uchovávaného okna.
- Zapisují se jen neprázdné sady. Když opakovaný běh pro stejné datum dá prázdnou sadu, dřívější soubor v `data/clean` zůstane (může jít jen o výpadek zdroje), ale verdikt není „připraveno“, `kontrola.json` sadu uvede v poli `ponechano` a z výřezu pro dashboard se sada odstraní, aby se stará data nevydávala za nová. Historické snímky jiných dnů se nemění.
- Do `data/clean/<datum>/dashboard/` jde výřez k nahrání: příspěvky publikované za posledních `dashboardDni` dní (`pipeline/config.json`, výchozí 120), bez prázdných polí a bez polí, která stránka nečte (`id`, `fetchedAt`, `ageDays`, `source`), název zkrácený na 70 znaků. Zůstává účet (`account`), odkaz na příspěvek (`url`) a čas publikace (`publishedAt`, kvůli mapě času). Plné sady zůstávají o úroveň výš. Sada větší než `dashboardMaxKB` (výchozí 5000) zablokuje verdikt. Agent `publikace-dashboardu` nahrává jen tento výřez.
- Verdikt „připraveno“ vyžaduje sady bez problémů se schématem včetně nezáporných kumulativních počtů, dob, nákladů a sazeb, aspoň jeden čerstvý zdroj a u dat z Ayrshare ověřené mapování polí. Podepsaný přírůstek `growth30` může být záporný. Účtové míry vyžadují kladný jmenovatel; příspěvky po datu běhu se do 30denního okna nezapočítají.
- Čerstvost se posuzuje po řádcích: směs starých, neúplných a čerstvých dat je `partial` bez `lastComplete`. U úplného čerstvého zdroje je poslední úplný stav nejstarším datem měření. Vlastní účty zachovávají `complete`.
- Ayrshare má `paid` neznámé, dokud výslovně ověřené mapování pole nevrátí boolean. Archiv ji dodá jen volitelným sloupcem „Placená podpora“ (viz Import archivu); bez něj zůstává neznámá a dashboard takové příspěvky hodnotí dál s upozorněním, že organika není ověřená.
- Mapování Ayrshare je v `pipeline/ayrshare_mapa.json` a zatím **není ověřené**: dokumentace Ayrshare názvy polí v odpovědích neuvádí. Po prvním skutečném stažení se cesty porovnají s odpovědí, odpověď se přidá jako testovací vzorek a teprve pak se nastaví `"verified": true`.
- Testy: `python3 tests/test_pipeline.py` (mimo jiné ověřují, že ukázková data odpovídají schématu).

**Import archivu** (`pipeline/import_archiv.py`):
- `python3 pipeline/import_archiv.py <archiv.xlsx>` převede export s listy Facebook, Instagram a YouTube do `data/raw/<datum>/archiv.json`; datum je nejnovější den měření v archivu. Pak `python3 pipeline/normalize.py <datum>`.
- U každého příspěvku zůstává stanice (`radio`), účet (`account`), odkaz (`url`), čas publikace (`publishedAt`), datum měření (`fetchedAt`) a stáří ve dnech při měření (`ageDays`).
- Účty (`accounts`): jeden řádek na stanici a síť s příspěvky v archivu. Sledující jen u Instagramu (součet posledního stavu účtů stanice), Facebook a YouTube je v archivu nemají. Příspěvky a míru interakce za 30 dní dopočítá `normalize.py` z příspěvků; u Facebooku míra chybí, dokud archiv nemá sloupec „Dosah“. Unikátní dosah účtu za období (`uniqueReach`: účet, Od, Do, číslo, zdroj) přidá jen volitelný list „Dosah účtů“.
- Řádky `sources` z `normalize.py` mají `real: true`; podle toho stránka přepne hlášku „Ukázková data“ na výčet skutečných zdrojů.
- Facebook: dosah dodá jen volitelný sloupec „Dosah“ v listu Facebook (nezáporné číslo, jinak N/A); bez něj chybí i míra interakce a import to hlásí, počet příspěvků s dosahem je v `souhrn` → `sDosahem`. Dosavadní archiv z 3. 11. sloupec nemá. `likes` jsou všechny reakce, `views` jen u videí, `linkClicks` jsou prokliky. Typ „video“ nemá délku a bere se jako reel, „status“ je nový typ `text`, událost je `link`. Chybějící sdílení zůstávají N/A. Příspěvek ve dvou stránkách zůstává jen u stránky, které podle odkazu patří.
- Instagram: interakce se počítají ze složek (lajky, komentáře, uložení, sdílení); sloupec „Interakce“ z archivu obsahuje i další akce a nepoužívá se.
- Retence videí (volitelné sloupce, jen u videí): Facebook „Délka (s)“, Instagram „Délka (s)“, „Průměrná doba sledování (s)“ a „Míra přeskočení (%)“ (0–100). Hodnoty se opisují z přehledu Reelu a Meta Business Suite; desetinná čárka je v pořádku, neplatná hodnota zůstane N/A a import ji hlásí. Počty jsou v `souhrn` → `videi`, `sRetenci`, `sPreskocenim`.
- Náhledy: volitelný sloupec „Náhled“ (odkaz http(s) na obrázek) ve Facebooku a Instagramu, u YouTube veřejný náhled videa. Pak `python3 pipeline/nahledy.py <datum>` obrázky stáhne do `data/nahledy/`, zmenší (`sips`, 120 px, JPEG 40) a uloží sadu `nahledy` do výřezu; odkaz `thumbUrl` do výřezu nejde. Limit sady je `nahledyMaxKB` (6000 kB, asi 2 100 náhledů); nad ním vypadnou nejstarší a první řádek sady řekne, od kterého data náhledy jsou. Testy: `python3 tests/test_nahledy.py`.
- Doplňková tabulka: archiv sloupce pro retenci a náhledy nemá, proto `python3 pipeline/doplnky.py <datum> doplnky.xlsx` vypíše videa Facebooku a Instagramu z výřezu (nejnovější nahoře, `--vse` všechny příspěvky) s podbarvenými sloupci k vyplnění; známé hodnoty jsou předvyplněné. `python3 pipeline/import_archiv.py archiv.xlsx --doplnky doplnky.xlsx` ji spáruje podle „Odkaz“: prázdnou buňku archivu doplní, vyplněnou nepřepíše a rozpor vypíše, řádky mimo archiv spočítá. Přehled je v `archiv.json` → `doplnky`.
- Unikátní dosah účtu: volitelný list „Dosah účtů“ v archivu nebo v doplňkové tabulce se sloupci Stanice, Účet, Síť, Od, Do, Unikátní dosah a Zdroj. Číslo za celé období opisuje redakce z Meta Business Suite (Přehledy → Dosah) nebo YouTube Studia (Unikátní diváci); ze součtu příspěvků se spočítat nedá. Doplňková tabulka list předvyplní: pro každý účet posledních 7 a 28 dní ke dni dat a poslední celý měsíc, už zadaná období s číslem. Prázdný dosah import přeskočí; špatnou síť, období, číslo, účet bez příspěvků a rozporné hodnoty pro stejné období vynechá a vypíše.
- YouTube: zhlédnutí, lajky a komentáře jsou celkové hodnoty k datu „Statistiky k“. Hodnoty za období sběru mají u každého videa jiné okno a nepoužívají se, kromě poměrů (dokoukanost, průměrná doba sledování). Videa bez názvu a data se vynechají.
- Placená podpora: volitelný sloupec „Placená podpora“ (ano/ne) nebo „Distribuce“ (organická/placená) v kterémkoli listu. Příspěvek s aspoň částí dosahu placenou (podpořený, sponzorovaný, kombinovaný) je placený (`paid=true`), „ne“ nebo „organická“ dá `paid=false`. Prázdná buňka nebo chybějící sloupec nechá distribuci neznámou (`paid=null`); nic se neodhaduje. Chybějící sloupec a neznámé hodnoty hlásí import mezi problémy, počty placených, organických a neznámých jsou v `souhrn` → `distribuce` a ve výpisu importu. Dosavadní archiv z 3. 11. sloupec nemá.
- Cíl příspěvku: volitelný sloupec „Cíl“ v kterémkoli listu s hodnotou Objevování, Pozornost, Návštěvnost, Registrace, Komunita nebo Věrnost (i bez diakritiky nebo jako kód `discovery`…). Vyplněná buňka má přednost před štítkem cíle v textu (`stitky.goal`), prázdná nechá cíl ze štítku. Chybějící sloupec a neznámé hodnoty import hlásí, počty podle cílů jsou v `souhrn` → `cile` a ve výpisu importu. Dosavadní archiv z 3. 11. sloupec nemá.
- Co v archivu nesedí, jde do `problemy` v `kontrola.json`. Chybí-li listu očekávaný sloupec, list se vynechá (změněný formát exportu).
- Archiv ani výstup se necommitují (`data/` je v `.gitignore`); testy používají vymyšlený vzorek: `python3 tests/test_archiv.py`.
- Agenti zvenku jen čtou: nic nepublikují, neodpovídají a nespouštějí reklamy.

## Jak upravit a nahrát stránku

1. Uprav `dashboard/index.html` (hlavní stránka) nebo samostatné skripty `dashboard/rn-viz.js`, `rn-tw.js`, `rn-cb.js`, `rn-rep.js` a `rn-exp.js`.
2. Spusť `python3 pack.py` ve složce se zdrojem. Vzniknou `index.json`, `rn.css.json`, `rn.js.json`, `rn-viz.js.json`, `rn-tw.js.json`, `rn-cb.js.json`, `rn-rep.js.json`, `rn-exp.js.json` a `anime.json` a vypíšou se jejich velikosti, každá musí být pod 256 kB.
3. Spusť `python3 dashboard/tests/run_calc_tests.py` a zkontroluj syntaxi zhuštěného `rn.js`, `rn-viz.js`, `rn-tw.js`, `rn-cb.js`, `rn-rep.js` a `rn-exp.js`, třeba `new Function` v JavaScriptCore (`osascript -l JavaScript`).
4. Nahraj dokumenty `files/index.html`, `files/rn.css`, `files/rn.js`, `files/rn-viz.js`, `files/rn-tw.js`, `files/rn-cb.js`, `files/rn-rep.js`, `files/rn-exp.js`, `files/anime.js` do úložiště dashboardu (ArtifactData, vždy s `if_version`).
5. Při změně dat nahraj výřez `content.json` jako asset (Artifact publish s `asset: true`) a v dokumentu `datasets/content` přepiš `source.url` na nový `/_blob/…`.
6. Otevři dashboard a projdi ho na šířce počítače i mobilu. Bez nasazení jde stránka prohlédnout přes `python3 dashboard/nahled.py <složka s daty> <výstup.html>`.

**Na co si dát pozor:**
- Proměnnou, kterou čte `dash.onData`, je potřeba deklarovat před jeho voláním, protože se spouští hned.
- Stav otevření nativního `<details>` se vrací zpět. Místo něj přepínej `hidden`.
- Kód mimo funkce nesmí sahat na DOM (kromě `document.addEventListener`), jinak spadnou testy s náhradou runtime.

## Pravidla metrik

Podrobně v [metriky-vyber.md](metriky-vyber.md):
- popisné součty zahrnují všechny příspěvky a uvádějí počty organických, placených a s neznámou distribucí; z měřítka, výkonu proti obvyklému a časových srovnání vypadne jen prokazatelně placený obsah (`paid=true`); chybějící hodnota není důkaz organické distribuce a stránka to u výkonu píše;
- přehled srovnává příspěvek s mediánem stejného účtu na stejné síti za 120 dní („obvyklý výkon“, aspoň 10 příspěvků); stanice mezi sebou srovnává mediánem na příspěvek, ne součty;
- chybějící hodnota je N/A, nikdy 0;
- dosah a zhlédnutí se nesčítají a míra interakce podle dosahu a podle zhlédnutí se nekombinuje; součet dosahů příspěvků se tak i jmenuje, nejde o počet lidí;
- (předchozí stránka 0.7) srovnatelné příspěvky (`peers`) mají stejnou stanici, platformu, typ média, formát, cíl, délkový koš a režim. Omezení: hodnoty jsou z posledního stažení, ne ve stejném stáří od publikace (snímky 24 h, 7 a 30 dní zatím nejsou);
- míry se srovnávají v procentních bodech;
- žádné univerzální skóre.

## Napojení API a dat

Napojení a data, která dashboard umí použít, ale rádia je zatím nemají. Až přijdou, navážou se na připravené importy.

Rádia nemají přístup k Ayrshare ani k API Mety. Vlastní data proto přicházejí z exportovaného archivu příspěvků (`pipeline/import_archiv.py`) a z YouTube. Napojení na Ayrshare a Metu v kódu zůstávají, provoz s nimi ale nepočítá.

**Archiv příspěvků**
- Pravidelný nový export archivu a jeho import. Dashboard je jen tak čerstvý jako poslední export.
- Sloupec „Placená podpora“ nebo „Distribuce“. Import ho už čte, archiv ho zatím nemá, takže organika není ověřená.
- Sloupec „Dosah“ v listu Facebook. Import ho čte, archiv ho zatím nemá, a proto u Facebooku chybí míra interakce.
- List „Dosah účtů“ s unikátním dosahem účtů za období. Import ho čte a dashboard ho ukáže, redakce ho zatím nevyplnila; předvyplněný je v doplňkové tabulce.
- Sloupce pro retenci videí: Facebook „Délka (s)“, Instagram „Délka (s)“, „Průměrná doba sledování (s)“ a „Míra přeskočení (%)“. Bez nich videa Facebooku a Instagramu nemají křivku retence. Ručně je jde doplnit přes doplňkovou tabulku (`pipeline/doplnky.py`).
- Sloupec „Náhled“ ve Facebooku a Instagramu. Bez něj mají jejich karty příspěvků jen text; náhledy má zatím jen YouTube.
- Sloupec „Cíl“. Import ho čte a dashboard má filtr cílů, archiv ho ale zatím nemá a hashtagy ze `stitky.goal` v `pipeline/config.json` se v textech nevyskytují, takže filtr se neukáže. Hlavní výsledky cílů (dosah mimo sledující, doba sledování, vracející se diváci) archiv nemá, cíle se proto hodnotí interakcemi.

**YouTube**
- `YOUTUBE_API_KEY` a seznam kanálů v `youtube-napojeni/config.json`. Klíč odemkne data vlastních kanálů, konkurenci na YouTube, komentáře pod vlastními videi a objevování v TrendWatcheru.
- Sentiment. Archiv nemá texty komentářů, jediným zdrojem jsou komentáře pod vlastními videi na YouTube. Bez klíče ukazuje „Čeká na data“.

**TrendWatcher**
- Redakce vyplní tabulku `trendwatcher/examples/sber_trendu.xlsx`. Pak přijde první import a ostrý export místo modelových dat v sadě `trendwatcher`.

**Čeká na živá napojení**
- Cílové publikum. Archiv ho neobsahuje.
- Měřená křivka retence videí. Detail videa zatím ukazuje jen model; skutečnou křivku YouTube dodá YouTube Analytics API s přihlášením vlastníka kanálu. Instagram a Meta Business Suite ji ukazují jen v aplikaci.

**Rozhodnutí**
- Má denní běh nahrávat do dashboardu bez potvrzení? Zatím platí, že ne.

## Historie verzí

| Verze | Datum | Commit | Změny |
|---|---|---|---|
| 0.78 | 2. 12. 2026 | `744ccf9` | Barvy a písmo (balík D auditu): nová paleta stanic mimo odstíny sítí, účty v tlumené barvě své stanice, typy obsahu v neutrálních odstínech; škála výkonu švestková–azurová místo červené a modré; typografická stupnice `--fs-11` až `--fs-60`, nic pod 11 px, věty v systémovém písmu; na mobilu a dotyku ovládací prvky aspoň 32 px, zásahové kruhy bodů grafů, Kalendář výkonu po týdnech, názvy na dva řádky; kontrast textu aspoň 4,5 : 1 (`--muted #8792a8`, `--bad-text` pro červený text, text v buňkách škály podle kontrastu, `heatInk()`); testy Typografie, Mobil a Kontrast; v `CLAUDE.md` pravidla pro nasazení s živými daty (firemní Claude) |
| 0.77 | 2. 12. 2026 | `9cc70f8` | Sloučení stránek (balík C auditu): jediná stránka Čas publikace v Přehledu (mapa po hodinách nebo po 3 hodinách, doporučené časy a dny v týdnu stejným oknem; Analytika · Nejlepší časy zrušena); Nejlepší příspěvky jako jediný seznam se záložkami Nejlepší, Nejslabší a Rozjíždí se, Mapa, Upozornění a postřeh jen odkazují, Rozjíždí se ukazuje skutečný počet; seznam všech příspěvků jen v Obsahu (řazení Nejslabší), z Přehledu odkaz; typy obsahu po sítích jen v Přehledu; Souhrn podle sítí jako jediná tabulka sítí se sloupcem Nad obvyklým (Analytika · Sítě zrušena); Vývoj jako rozšířený hlavní graf Souhrnu (pohled Celkem, metrika společná s velínem); Jak číst čísla jako jedna stránka metodiky s kotvami, otazníky u karet a odkazem místo bloku v Souhrnu; staré adresy zrušených stránek vedou na nové (`MOVED`) |
| 0.76 | 1. 12. 2026 | `fac5c82` | Navigace (balík B auditu): tlačítko Zpět v hlavičce vrací předchozí pohled, stránku, detail, výběr nebo období i s posunem stránky; „Zavřít“ v detailu příspěvku vede tam, odkud byl otevřený; zrušení účtu vrátí stanici a síť z doby před výběrem (parametr `accFrom`); bez cílů v datech se filtr cíle nezobrazí; kompaktní mobilní hlavička (značka a výběr v jednom řádku, varování jako štítek, první číslo na 375 px o 158 px výš); model se přepočítá jen při změně dat nebo filtrů |
| 0.75 | 1. 12. 2026 | `907102b` | Správnost čísel (balík A auditu): neúplný poslední den exportu se do období, týdenních řad, Vývoje pořadí a Kalendáře výkonu nepočítá a stav dat, hlavička i kalendář ho uvádějí; vítězové a postřehy (nejsilnější síť, největší posun, nejlepší typ obsahu) až od 30 hodnocených příspěvků, sítě s menším vzorkem až na konci seznamu; změny v tabulkách z méně než 30 příspěvků bez barvy s poznámkou; míra interakce z dosahu a ze zhlédnutí ve dvou sloupcích v Stanice a účty, Souhrnu podle sítí a reportu Sítě; účty bez příspěvků v obou obdobích skryté pod tabulkou |
| 0.74 | 1. 12. 2026 | `748f4cf` | Styl velínu na všech stránkách: seznamy příspěvků s koncovkou pořadí v barvě sítě, světelné meče v pruzích Analytiky, Listeningu, Anatomie hitu, Témat a videí, koncovky LCARS u heatmap, upozornění, obsahu, časů, postřehů, pravidel testů a tlačítek, tabulky s koncovkou v záhlaví; karta Stories, Shorts a Reels na mobilu nepřetéká; výpočty beze změny |
| 0.73 | 1. 12. 2026 | `d5b0f32` | Účty a stanice ve vzhledu velínu: Žebříček účtů, seznamy Vývoje pořadí, Mapy příspěvků a Frekvence × výkon a Rozdělení výkonu jako řádky LCARS s pořadím v barvě stanice, pruhy jako světelné meče, posun pořadí zeleně a červeně; Struktura skupiny se zářícími čísly a dlaždicemi; výpočty beze změny |
| 0.72 | 1. 12. 2026 | `fca6fd8` | Nejlepší příspěvky ve vzhledu velínu: místo tabulky LCARS řádky s pořadím, titulkem, údaji, výkonem jako světelný meč a odkazem na detail příspěvku; na mobilu výkon a Detail na vlastním řádku; výpočty beze změny |
| 0.71.1 | 1. 12. 2026 | `c658187` | Jednotný vzhled velínu na schválených stránkách: kódy jako LCARS koncovky všude, světelné meče i v panelu řad Vývoje a v podílu na kartách stanic, zaoblené pruhy rozložení, lišty konzolí s koncovkou; výpočty beze změny |
| 0.71 | 1. 12. 2026 | `b2df8fa` | Typy obsahu ve vzhledu velínu: panel LCARS za každou síť s typem, který vede, typy seřazené od nejsilnějšího s pořadím a světelnými meči, srozumitelný doplněk „přísp. · % sítě“; na mobilu se doplněk u všech řádků s pruhy zalamuje pod název; výpočty beze změny |
| 0.70.2 | 1. 12. 2026 | `2df405b` | Sítě a stanice s víc sci-fi: LCARS koncovky s pořadím, pruhy jako světelné meče s rozsvícením a stupnicí po 10 %, snímací paprsek při najetí; na mobilu doplněk u sítí na vlastním řádku; výpočty beze změny |
| 0.70.1 | 1. 12. 2026 | `c17c411` | Sítě a stanice přehledněji: místo dílkových ukazatelů, kódů a lišt s odečtem jednotné řádky s názvem, číslem a pruhem; sítě seřazené podle podílu, ryska 50 % zůstává; výpočty beze změny |
| 0.70 | 1. 12. 2026 | `fef44b5` | Sítě a stanice ve vzhledu velínu: konzole sítí se svítícími ukazateli z dílků a ryskou 50 %, odečet v liště, klik filtruje síť; rozvod interakcí v barvách stanic s kódy, propojeným zvýrazněním pruhu a řádků a filtrem stanice; mix obsahu s pevnými barvami typů; výpočty beze změny |
| 0.69 | 1. 12. 2026 | `6ef0fea` | Vývoj po týdnech jako konzole velínu: lišta s odečtem, body na čarách, pulzující poslední body, panel řad s kódy, pořadím, podílem a změnou proti předchozímu týdnu (bez změny u týdne, který ještě roste), zvýraznění a připnutí řady, azurově vybrané období |
| 0.68 | 1. 12. 2026 | `e70e189` | Stanice ve skupině jako konzole velínu: přepínač metriky sdílený s velínem, pruh rozložení s kódy, karty s odečtem týdne ve všech stanicích naráz, stupnice Nad obvyklým z dílků, aktivní účty jako tečky, srovnávací řádky s pořadím; stejně podstanice; výpočty beze změny |
| 0.67 | 1. 12. 2026 | `4605817` | Grafy ve vzhledu velínu v celém projektu: záře čar, sloupců, výsečí, bodů a radaru ve vlastní barvě, přerušovaná azurová mřížka, přechod pod čarami ve Vývoji po týdnech, přerušovaný kurzor a popisek bodu se září; výpočty beze změny |
| 0.66 | 1. 12. 2026 | `6bba645` | Vzhled velínu v celém projektu: rohové zaměřovače a mřížka na kartách všech stránek, TrendWatcheru, ContentBrainu a šablon reportů, kódy karet 01, 02…, kódy v mapách všech rozcestníků, jednotné tabulky a přepínače; oprava smrštěných karet rozcestníků Analytiky, Listeningu a Obsahu; výpočty beze změny |
| 0.65 | 1. 12. 2026 | `820d226` | Kam se podívat rozšířené: karta Formáty, graf podílu hitů po časových oknech, karty ve dvou sloupcích; mapa stránek s živými údaji u dalších sedmi stránek |
| 0.64 | 1. 12. 2026 | `bbbf9c1` | Spodek velínu: karty Kam se podívat s kódy, řádky s první položkou každého upozornění, 2. a 3. nejlepší příspěvek, srovnání hitů s běžnou úrovní sítě; mapa stránek s kódy, počty a živými údaji jako odečty |
| 0.63 | 1. 12. 2026 | `81f50c3` | Velín čitelnější: stupnice, linka běžného týdne a body týdnů v hlavním grafu, odečet proti běžnému týdnu, malé průběhy pod metrikami, pruh rozložení stanic, náběh panelů; oprava střetu záložek hitů v Kam se podívat s Anatomií hitu |
| 0.62 | 1. 12. 2026 | `847651d` | Velín dál interaktivní: synchronní kurzor v hlavním grafu i průbězích stanic, sken stanice po kliknutí na kartu (sítě, výkon, účty, nejlepší příspěvek), živé karty Kam se podívat (druhy upozornění, náhled nejlepšího příspěvku, přepínač kombinací hitů), hledání v mapě stránek se zkratkou /; nově rozpad stanice po sítích (`byNet`) |
| 0.61 | 1. 12. 2026 | `2930893` | Interaktivní velín: ovládací lišta s přepínačem metriky (interakce, zhlédnutí, příspěvky) pro velké číslo, graf i stanice, odečet týdne v grafu myší, klepnutím nebo šipkami, průběh stanice v hlavním grafu při najetí na kartu; nově změna zhlédnutí u stanic (`dViews`) |
| 0.60 | 1. 12. 2026 | `858b945` | Velín ve vzhledu řídicího pultu: rohové zaměřovače, mřížka a kódy panelů, zářící graf se zaměřovačem nejvyššího týdne a pulzujícím posledním týdnem, osa se 4 daty, ciferníky z dílků místo prstenců (značka 50 % u Nad obvyklým), pruh podílu a kódy S1–S4 u stanic; výpočty beze změny |
| 0.59 | 1. 12. 2026 | `0555c95` | Souhrn Přehledu jako velín: hlavní karta s interakcemi, stavem období, nejsilnější sítí a 16týdenním grafem s vyznačeným obdobím; boční sloupec s prstenci a sledujícími; pás stanic a podstanic s průběhy a výběrem kliknutím; samostatný souhrnný pruh je sloučený do hlavní karty; výpočty beze změny |
| 0.58 | 1. 12. 2026 | `7020875` | Nový vzhled Souhrnu Přehledu: dlaždice se štítky změn a plošnými průběhy, souhrnný pruh s barvou a ikonou podle stavu, karty Kam se podívat s děleným pruhem upozornění, velkým číslem výkonu a ukazatelem podílu hitů; výpočty beze změny |
| 0.57.1 | 30. 11. 2026 | `3e6ade5` | Katalog funkcí `FUNKCE.md`: každá funkce Rádií na sítích, TrendWatcheru a ContentBrainu s tím, z čeho se skládá, jak se počítá, odkud jsou data, stav a co napojit; souhrn napojení podle toho, co odemknou |
| 0.57 | 30. 11. 2026 | `387eb78` | Mapa znalostí (`mapa-znalosti/`): 3D graf dokumentace, agentů, skillů, paměti a zmíněného kódu jako hvězdokupy se září, mlhovinami a detailem uzlu; hook ji přegeneruje po úpravě markdownu |
| 0.56 | 30. 11. 2026 | `d919aa1` | Experimenty podle zadání v8.2: povolený seznam primárních a sekundárních metrik podle sítě, formátu a cíle s dostupností v archivu, kontrola A a test B, WIN / FAIL / NEUTRAL s důvodem a dalším krokem, prodloužení sběru, audit a zámek po verdiktu, knihovna poznatků, odznak testu v detailu příspěvku |
| 0.55 | 30. 11. 2026 | `a4d6fde` | Nová záložka Experimenty (`rn-exp.js`): formulář, varianty A/B z příspěvků archivu, referenční skupina, verdikt s úkolem, dostupnost metrik a pravidla testů; datová sada `experimenty` v úložišti |
| 0.54.1 | 30. 11. 2026 | `f78be6a` | Denní běh vypnutý: tento dashboard je vývojový, aktuální data jdou do firemní verze přes přenosový balík |
| 0.54 | 30. 11. 2026 | `cb60247` | Malý vzorek: změny za období kratší než týden, z méně než 30 příspěvků nebo podíl nad obvyklým z méně než 100 hodnocených se ukazují bez barvy s poznámkou „malý vzorek, orientačně“ (Přehled, Analytika, Listening); souhrn je do hodnocení nepočítá a při samých orientačních změnách napíše Málo dat na srovnání |
| 0.53 | 30. 11. 2026 | `eeeb234` | Změny proti minulému období jen ze zralých dnů: dlaždice, karty stanic, tabulky stanic a sítí, Analytika, Listening a videa vynechají poslední 2 dny v obou obdobích, hlavička to připíše; stránka už nemá řádek pravidla jednoho zapisovatele, takže kontrola nehlásí zápis do `rn-meta` |
| 0.52 | 30. 11. 2026 | `dd106e1` | Rozcestníky: první stránka Přehledu, Analytiky a Listeningu se jmenuje Souhrn; Analytika, Listening a Obsah mají otázku s odpovědí z čísel a karty Stojí za pozornost, Přehled, Analytika a Listening mapu podstránek s živým údajem; Analytika ukazuje jen čísla na příspěvek, Sentiment se ukáže až s daty |
| 0.51.1 | 30. 11. 2026 | `242447b` | Tagy: druhé kolo tagování přidalo 1 000 příspěvků (500 hitů, 500 běžných), sada `tagy` má 3 002 příspěvků; shoda kol na 40 kontrolních příspěvcích je v Známých limitech LOGIKA.md |
| 0.51 | 30. 11. 2026 | `f946e19` | Unikátní dosah účtů: volitelný list „Dosah účtů“ v archivu nebo doplňkové tabulce (ruční vstup z přehledů sítí), import ho kontroluje a ukládá k účtu; Analytika má dlaždici Unikátní dosah a tabulka účtů sloupec, jen pro jeden účet a přesně zadané období, nic se nesčítá |
| 0.50.2 | 30. 11. 2026 | `6475dc1` | Přístupnost: body grafů TrendWatcheru a ContentBrain, které jdou fokusovat, mají roli a popis pro čtečky obrazovky; text poklesů má barvu `--bad-text` s kontrastem 5,35 : 1 |
| 0.50.1 | 30. 11. 2026 | `0ccc2ed` | Přenos do firemního Claude: `PRENOS.md` přepsaný pro verzi 0.50 (osm dokumentů stránky, sedm datových sad), skript `prenos_balik.py` sestaví ověřený balík; pravidla spolupráce v `CLAUDE.md` |
| 0.50 | 30. 11. 2026 | `46f68a5` | Tabulky ke grafům TrendWatcheru: pod mapou trendů, grafem neobvyklých videí, grafem autorů a časovou osou přenosu sbalená tabulka se stejnými čísly, chybějící hodnota jako pomlčka |
| 0.49.4 | 30. 11. 2026 | `f5037ce` | Úpravy pro telefon: grafy TrendWatcheru a ContentBrainu se kreslí ve skutečné šířce (od 280 px), názvy fází v grafu životního cyklu ve dvou řádcích, tabulky spojení bez posunu do strany, čísla v kartě trendu ve dvou sloupcích |
| 0.49.3 | 30. 11. 2026 | `fa8acf0` | Barvy fází v TrendWatcheru ověřené na barvoslepost: zárodek, vznikající, nasycený a klesající mají nové barvy, všech 21 dvojic je odlišitelných a kontrast proti kartě je aspoň 3,5 : 1 |
| 0.49.2 | 30. 11. 2026 | `9b4727c` | Reporty a export v samostatném souboru `rn-rep.js`; `rn.js` má znovu rezervu do limitu 256 kB (168 kB) |
| 0.49.1 | 30. 11. 2026 | `5ee68fe` | Pojistka pro grafy: popisky a klik na bod v grafech TrendWatcheru a ContentBrainu zachytávají posluchače dokumentu místo posluchačů na grafu |
| 0.49 | 30. 11. 2026 | `98aa1f0` | Přehled přehledněji: stránky v bočním panelu v pěti sbalitelných skupinách, rozcestník „Kam se podívat“ pod souhrnem (upozornění, nejlepší příspěvek, co dělá hity), vysvětlivka pod čísly sbalená |
| 0.48.1 | 30. 11. 2026 | `c7ed419` | Opravy po kontrole: popisek grafů se ukáže i při ovládání klávesnicí, bod v grafu neobvyklých videí otevře správnou kartu, logaritmická osa s úzkým rozsahem má popisky, gramatika a barvy legendy v ContentBrainu |
| 0.48 | 11. 11. 2026 | `5597c3b` | TrendWatcher s grafy: souhrn trhu, pruh fází jako filtr, mapa trendů, stáří a síla neobvyklých videí, velikost účtu a nejlepší video autorů, časová osa přenosu; kompaktní karty v mřížce s rozbalovacími příklady, společná upozornění jednou nahoře |
| 0.47.1 | 11. 11. 2026 | `aee4cbc` | Sekce „Co chybí ke skutečnému provozu“ se jmenuje „Napojení API a dat“ |
| 0.47 | 11. 11. 2026 | `91248f8` | TrendWatcher a ContentBrain mají stejný levý panel jako Rádia na sítích: Pohledy s ikonami, výběr trhu a stanice, Stav dat; období a řazení zůstávají nad seznamem |
| 0.46 | 11. 11. 2026 | `cec4794` | ContentBrain přehledněji: karty doporučení s hlavním číslem, výhrady jednou nahoře, trendy podle verdiktu, trh jen u trendů; nový pohled Souvislosti se sítí tagů z hitů, přenosem trendů mezi trhy, životním cyklem a autory trendů |
| 0.45.1 | 11. 11. 2026 | `ccd2799` | Oprava po zkoušce doplňkové tabulky: texty retence, náhledu a karty formátu zmiňují doplňkovou tabulku a netvrdí, že archiv údaj nemá; nápověda u reelu jen při chybějícím údaji; menší náhledy, vlastní limit `nahledyMaxKB` a karta řekne, že se náhled nevešel |
| 0.45 | 11. 11. 2026 | `5e6bc68` | Doplňková tabulka k archivu: `pipeline/doplnky.py` vypíše videa Facebooku a Instagramu se sloupci Délka, Průměrná doba sledování, Míra přeskočení a Náhled k ručnímu vyplnění, import ji přimíchá přes `--doplnky` (archiv má přednost); zápis .xlsx v `pipeline/xlsx.py` |
| 0.44 | 11. 11. 2026 | `fab6d2d` | Retence všech videí podle sítě: třídy Model s přeskočením (Instagram, dvoufázový model), Model z průměru, Bez dat a Nesedí čísla, tabulka a filtr na záložce Videa; karta příspěvku s poměry formátu a náhledem; import čte sloupce Délka, Průměrná doba sledování, Míra přeskočení a Náhled; `pipeline/nahledy.py` a sada `nahledy` |
| 0.43 | 11. 11. 2026 | `658c121` | Retence videa v detailu příspěvku: modelovaná křivka z délky a průměrné doby sledování (jedna fáze, plocha pod křivkou = průměrná doba sledování), označená jako model; bez dat nebo u smyček důvod místo grafu |
| 0.42 | 11. 11. 2026 | `3239fa6` | Dosah na Facebooku: import archivu čte volitelný sloupec „Dosah“, Facebook s ním dostane míru interakce na dosah; texty o dosahu se řídí daty |
| 0.41 | 11. 11. 2026 | `1aef8be` | Cíle příspěvků: import archivu čte volitelný sloupec „Cíl“, dashboard má filtr cílů a výkon proti obvyklému srovnává jen příspěvky stejného cíle |
| 0.40.3 | 11. 11. 2026 | `e452684` | Úklid ukázkových dat: smazáno 22 sad, které nic nečte; zůstávají sady pro testy a zkrácený generátor `gen_v2.py` se stejným výstupem |
| 0.40.2 | 11. 11. 2026 | `c6324d1` | ContentBrain: modelové trendy (SYNTHETIC DEMO) jen v pohledu Trendy × naše data; Doporučení a Mezery a rezervy je vynechají a odkážou na tabulku redakce |
| 0.40.1 | 11. 11. 2026 | `3b79293` | Seznam „Co chybí ke skutečnému provozu“ podle skutečných zdrojů: archiv, YouTube a tabulka trendů; Ayrshare a Meta už nejsou podmínkou provozu |
| 0.40 | 10. 11. 2026 | `d3088b0` | Vyplňovací tabulka pro redaktory `sber_trendu.xlsx` (návod, české sloupce, nabídky); import TrendWatcheru čte .xlsx, převádí české hodnoty a hlásí skutečná čísla řádků |
| 0.39 | 9. 11. 2026 | `29fb24e` | Import archivu čte volitelný sloupec „Placená podpora“ (ano/ne) nebo „Distribuce“ (organická/placená) a plní z něj `paid`; bez sloupce zůstává distribuce neznámá a import to hlásí |
| 0.38.4 | 9. 11. 2026 | `42a3ad5` | Úklid: odstraněné staré verze stránky (`index-v07.html`, `index-v12-stara.html`, `index-urovne-zamitnuto.html`); zůstávají v historii gitu |
| 0.38.3 | 9. 11. 2026 | `08caac5` | Vizualizace Přehledu a Analytiky v samostatném souboru `rn-viz.js`; `rn.js` má znovu rezervu do limitu 256 kB |
| 0.38.2 | 9. 11. 2026 | `032783f` | Neznámá distribuce se hodnotí s upozorněním, z měřítka vypadne jen prokazatelně placený obsah; časové mapy a doporučení času srovnávají uvnitř účtu, typu obsahu a měsíce; prázdný opakovaný běh nemaže dřívější vyčištěná data |
| 0.38.1 | 9. 11. 2026 | `16832d3` | Opravy oponentury: domény a čerstvost dat, historie sledujících, rozlišení distribuce, stratifikovaný screening času, opravitelnost importu a jednotné momentum TrendWatcheru; časové hranice a regresní testy |
| 0.38 | 7. 11. 2026 | `4d1c20c` | ContentBrain: třetí nástroj s doporučeními obsahu z vlastních dat a trendů (recept, verdikty trendů, mezery); horní menu se vejde na mobil |
| 0.37.2 | 6. 11. 2026 | `6e738f4` | Dokumentace `LOGIKA.md` s logikou všech výpočtů a vykreslování a pravidlo její průběžné aktualizace |
| 0.37.1 | 6. 11. 2026 | `54c4849` | Oprava zastavené stránky: TrendWatcher, hashtagy a citace přijímají vnořené hodnoty i jako JSON text; lokální náhled dává data ve tvaru runtime a čte i `trendwatcher` |
| 0.37 | 6. 11. 2026 | `1dcaef8` | Vývoj pořadí v Přehledu: pořadí účtů za 12 týdnů a největší posuny; TrendWatcher v samostatném souboru `rn-tw.js` |
| 0.36 | 6. 11. 2026 | `72fea64` | Kalendář výkonu v Přehledu: den po dni výkon, interakce a příspěvky s proklikem na příspěvky dne |
| 0.35 | 6. 11. 2026 | `ba2710c` | Stejný obsah v Přehledu: kde stejný text zabral líp, Facebook proti Instagramu po stanicích a typech obsahu |
| 0.34 | 6. 11. 2026 | `9c40e27` | Témata a zabarvení v Přehledu: otagovaných 2 002 příspěvků, co je spolehlivě častější u hitů a rozdíly mezi stanicemi |
| 0.33 | 6. 11. 2026 | `fb8d93d` | Anatomie hitu v Přehledu: matice typ obsahu × čas × síť a co mají hity společného |
| 0.32 | 6. 11. 2026 | `3574875` | upozornění na stará data, denní běh bez dat se hlásí jako neúspěšný |
| 0.31 | 6. 11. 2026 | `7a90e9b` | Síť hashtagů v Analytice: které hashtagy se používají spolu |
| 0.30 | 6. 11. 2026 | `04022a2` | Struktura skupiny v Přehledu: na kolika účtech stojí interakce a příspěvky |
| 0.29 | 6. 11. 2026 | `20fbc55` | Rozdělení výkonu účtu v Přehledu: stabilní účty proti kolísavým a podíl hitů |
| 0.28 | 6. 11. 2026 | `8bd3f20` | spojení Rádií na sítích s TrendWatcherem a nasazení animací, Žebříčku účtů, Mapy příspěvků, Frekvence × výkon a výběru období do dashboardu |
| 0.27.1 | 6. 11. 2026 | `7cc91f4` | příprava na nasazení: D3 z dashboardu místo vlastní kopie, síť v žebříčku na mobilu |
| 0.27 | 6. 11. 2026 | `fd3a91f` | výběr období tažením v grafu Vývoj se souhrnem a odkazy |
| 0.26 | 6. 11. 2026 | `1982f0a` | Frekvence × výkon po sítích, oprava karet ztlumených po přerušené animaci |
| 0.25 | 6. 11. 2026 | `00a0c29` | Mapa příspěvků: rozložení příspěvků podle výkonu po stanicích a sítích, D3 modul `d3-force` |
| 0.24.1 | 6. 11. 2026 | `b82907a` | oprava sloupce Změna v žebříčku (odpovídá vybrané metrice), legenda a nadpisy žebříčku, rozlišitelnější oranžová a jantarová |
| 0.24 | 6. 11. 2026 | `6d2fcdc` | animace Anime.js ve všech pohledech, nová stránka Žebříček účtů, lokální náhled `nahled.py` |
| 0.23.1 | 4. 11. 2026 | `1a35cec` | návod na přenos do firemního Claude (`PRENOS.md`) |
| 0.23 | 4. 11. 2026 | `753cd0f` | větev jen s Rádii na sítích: TrendWatcher a horní menu odděleny do větve `trendwatcher` |
| 0.22 | 4. 11. 2026 | `d9c4c78` | TrendWatcher, fáze 2: watchlisty CZ a SK, neobvyklá videa, období 3 až 90 dní, graf růstu, karta trendu s Creative DNA, nápady pro rádia, odstup mezi Českem a Slovenskem |
| 0.21.1 | 4. 11. 2026 | `82cfeae` | modelová sada TrendWatcheru se všemi fázemi a stavy přenosu, nahraná do dashboardu se štítkem SYNTHETIC DEMO |
| 0.21 | 4. 11. 2026 | `e066367` | TrendWatcher, fáze 1: oddělené trhy, ruční import, YouTube jen pro objevování, skóre a fáze trendu, přenos mezi trhy, týdenní report, stránky v dashboardu |
| 0.20 | 4. 11. 2026 | `91246ca` | horní menu s rozcestníkem Rádia na sítích a TrendWatcher; TrendWatcher zatím bez obsahu |
| 0.19 | 4. 11. 2026 | `d5123ab` | sentiment v Listeningu: skóre z komentářů hodnocených agentem `rozbor-nalady`, reakce na Facebooku zvlášť, vývoj, rozpady, ukázky bez jmen; sběr komentářů, `pipeline/komentare.py` a historie známek. Čeká na klíče Ayrshare a YouTube |
| 0.18 | 4. 11. 2026 | `242948a` | Analytika: nová stránka Stories, Shorts a Reels (hlavní čísla, tabulka formátů, galerie); dosavadní „Videa a reels“ se jmenuje Všechna videa. Stories zatím nejsou v archivu |
| 0.17 | 4. 11. 2026 | `149ad66` | podstanice: 18 regionálních a DAB+ verzí stanic v menu pod stanicí, karty podstanic a kompletní dashboard každé z nich; YouTube kanál Fajn radio spojený s Fajn Radio; v bočním panelu celkový počet účtů |
| 0.16 | 4. 11. 2026 | `16cc521` | místo jedné dlouhé stránky samostatné stránky: každé tlačítko v panelu načte jen svou sekci, nově i Typy obsahu a Čas publikace; příspěvek a report se otevřou na vlastní stránce; stránky i na mobilu. Oprava: menu stanic a kalendář při přímém otevření Analytiky a Listeningu |
| 0.15 | 4. 11. 2026 | `98df6d5` | rolovací menu stanic a sítí pod logem místo pruhu filtrů; klikací kalendář pod nadpisem s výběrem vlastního období (srovnání se stejně dlouhým úsekem předtím) a rychlými volbami |
| 0.14 | 3. 11. 2026 | `54c50f8` | přehlednější navigace: pět pohledů s ikonami v bočním panelu, odkazy na sekce jako tišší „Na této stránce“, nadpis = název pohledu s rozsahem a obdobím pod ním, stanice, období a síť v jednom pruhu výběru dat, který na počítači zůstává nahoře; zdroj a čas načtení dat v bočním panelu |
| 0.13 | 3. 11. 2026 | `5399a0e` | pohledy Obsah a Reporty podle šablony Social Media Dashboard Kit: seznam příspěvků se záložkami typu, hledáním, řazením a detailem příspěvku proti obvyklému; šest reportů sestavených z dat s doporučeními, stažení reportu (HTML k tisku do PDF) a export CSV. Na mobilu už stránka nepřetéká do šířky |
| 0.12 | 3. 11. 2026 | `3354e81` | pohledy Analytika a Listening podle šablony Social Media Dashboard Kit v našem vzhledu: skladba interakcí, srovnání sítí, typy obsahu, dny a nejlepší časy, radar stanic, hashtagy, videa; konverzace z počtů komentářů, sentiment jako „čeká na data“. Výřez nese hashtagy (`tags`) |
| 0.11 | 3. 11. 2026 | `059996f` | celá skupina a jednotlivé stanice: záložky nahoře místo výběru stanice; u celé skupiny sekce Stanice ve skupině s kartou za každou stanici a vývoj po stanicích, u stanice Postavení ve skupině; kalendářní měsíce jako kontrolované období se srovnáním s předchozím měsícem; postřehy o vedoucí stanici a největší změně |
| 0.10 | 3. 11. 2026 | `09676b0` | vzhled a rozvržení podle šablony kampaňového dashboardu: boční panel s navigací po sekcích a stavem dat, výběry v hlavičce, 7 dlaždic (nově prstence „nad obvyklým“ a „aktivní účty“), graf s plochami a popisky špiček, sloupce sítí proti 50 %, podíl stanic a mix obsahu, top 5 příspěvků, barevné karty upozornění, souhrnný pruh se stavem |
| 0.9 | 3. 11. 2026 | `4b0fdc0` | úroveň účtů: tabulka všech 37 účtů s rytmem publikace a filtr účtu; karta „Co si zaslouží pozornost“ (rozjeté příspěvky, ztichlé účty, pokles frekvence a výkonu); výpis všech příspěvků s řazením, hledáním a dalšími metrikami místo top 10 |
| 0.8 | 3. 11. 2026 | `e924ff1` | nový přehled na jedné stránce místo 12 záložek: filtry období, stanice a sítě; shrnutí s automatickými postřehy; hlavní čísla se změnou a průběhem; tabulka stanice × síť; vývoj po týdnech; typy obsahu; mapa času publikace; nejlepší a nejslabší příspěvky proti obvyklému výkonu účtu; vysvětlivky a chybějící data. Výřez nese `url` a `publishedAt`, nese `account`, nenese `id`. Předchozí stránka v `dashboard/index-v07.html` |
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
