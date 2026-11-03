# Rádia na sítích

Dashboard výkonu rádiových stanic na sociálních sítích (Facebook, Instagram, TikTok, YouTube, X, Threads) a sada agentů, kteří do něj mají dodávat data.

- **Dashboard:** https://claude.ai/artifact/5nmUjgkbprVscuVSDtCuo8 (soukromý artifact na claude.ai)
- **Repozitář:** https://github.com/FeedWatcher666/SoMe-Dashboard (soukromý)
- **Aktuální verze:** 0.3.1 ze 3. 11. 2026
- **Stav:** běží na ukázkových datech. Rádia i čísla jsou vymyšlená. Skutečná data přibudou po napojení API klíčů (viz [Co chybí](#co-chybí-ke-skutečnému-provozu)).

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
│  ├─ index-v12-stara.html        stará verze
│  └─ index-urovne-zamitnuto.html zamítnutá třípatrová navigace (nepoužívat)
├─ youtube-napojeni/              youtube_fetch.py, youtube_comments.py, config.json
├─ meta-napojeni/                 meta_api.py, ig_discovery.py, ad_library.py, config.json
└─ .claude/
   ├─ agents/                     10 subagentů
   └─ skills/
      ├─ denni-beh/               denní ranní běh (koordinátor)
      ├─ tydenni-beh/             týdenní běh s přehledem
      └─ unslop/                  pravidla vzhledu (převzato, viz ZDROJ.md)
```

Do gitu se neukládají stažená data, výstupy z API, reporty ani klíče (`data/`, `reporty/`, `*/output/`, `.env`; viz `.gitignore`).

## Architektura dashboardu

Dashboard je artifact typu Dashboard na claude.ai. Stránka i data jsou dokumenty v jeho úložišti.

### Soubory stránky

| Soubor v úložišti | Obsah | Velikost |
|---|---|---|
| `files/index.html` | HTML kostra, odkazy na styly a skript | ~47 kB |
| `files/rn.css` | styly (tmavý grafitový vzhled) | ~45 kB |
| `files/rn.js` | výpočty, vykreslování, ovládání | ~173 kB |

Každý dokument má limit 256 kB. Nahrávají se zhuštěné kopie z `dashboard/pack.py`, čitelný zdroj je `dashboard/index.html`.

### Data ve třech patrech

1. **Zdrojové datové sady.** Teď jsou to ukázkové soubory z `dashboard/ukazkova-data/`:
   - účty a obsah: `accounts` (stav napojení, sledující), `content` (1 543 příspěvků s metrikami), `weekly` (týdenní sledující);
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
   - `weekly12()` počítá 12 sedmidenních oken;
   - `wkOf()` sčítá vybrané stanice a sítě;
   - `kpiScoped()` počítá hlavní čísla podle filtru.

### Vykreslování a ovládání

- **Vykreslování:** 90 kreslicích funkcí (`dash.draw`), grafy přes d3. Prvek s `data-draw` se překreslí při změně dat, filtru nebo šířky.
- **Filtry** jsou uložené ve sdílených parametrech `dash/params`: `station`, `platforms`, `mediaType`, `goal`, `account`, `post`, `asof`.
- **Kliknutí** zachytává jeden posluchač na úrovni dokumentu, protože posluchače na jednotlivých prvcích v tomto prostředí nespolehlivě fungují.
- **Pravidlo jednoho zapisovatele:** stránka začíná `<meta name="dash-one-writer">`. Pevné texty jsou v HTML, skripty mimo kreslicí funkce smějí měnit jen `class`, `style`, `hidden` a `aria-*`.

## Obsah dashboardu

**Rozvržení:**
- **Postranní panel:** název, navigace (12 záložek), seznam stanic se stavovou tečkou a počtem sledujících. Klikem na stanici se vybere.
- **Hlavička:** nadpis týdne, shrnutí, lišta aktuálnosti dat a výběr „Stav k“.
- **Hlavní čísla:** 5 karet, řídí se filtrem.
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
2. `kontrola-dat`: čisté sady a verdikt „připraveno“.
3. Denní snímek do `data/historie/` (sledující, kopie čistých dat) a sestavení `weekly`.
4. `publikace-dashboardu`: nahrání do dashboardu, jen při verdiktu „připraveno“.
5. Vždy se zapíše záznam o běhu (`runs`).
6. V pondělí navíc týdenní přehled do `reporty/` (postup podle [`tydenni-beh`](.claude/skills/tydenni-beh/SKILL.md)).

**Omezení:**
- Agent `publikace-dashboardu` má zatím pravidlo, že před nahráním potřebuje souhlas uživatele. Dokud se nezmění, ranní běh data stáhne a uloží do historie, ale do dashboardu je nenahraje bez potvrzení.
- Agenti zvenku jen čtou: nic nepublikují, neodpovídají a nespouštějí reklamy.

## Jak upravit a nahrát stránku

1. Uprav `dashboard/index.html`, čitelný zdroj v jednom souboru.
2. Spusť `python3 pack.py` ve složce se zdrojem. Vzniknou `index.json`, `rn.css.json` a `rn.js.json` a vypíšou se jejich velikosti, každá musí být pod 256 kB.
3. Zkontroluj syntaxi skriptu, třeba `new Function` nad `page_script.part`.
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
- míry se srovnávají v procentních bodech;
- žádné univerzální skóre.

## Co chybí ke skutečnému provozu

- Klíč Ayrshare (vlastní účty stanic).
- `YOUTUBE_API_KEY` a seznam kanálů v `youtube-napojeni/config.json`.
- `META_ACCESS_TOKEN`, `IG_USER_ID` a účty v `meta-napojeni/config.json`.
- Rozhodnutí, zda má denní běh nahrávat do dashboardu bez potvrzení.

## Historie verzí

| Verze | Datum | Commit | Změny |
|---|---|---|---|
| 0.3.1 | 3. 11. 2026 | zatím necommitnuto | kontrola kvality: vlastní ověřená paleta sítí pro tmavé pozadí; kvadrant výkonu s okraji bublin a popisky nad nimi; první popisek osy x už nekoliduje s osou y (kvadrant, udržení diváků, objem proti kvalitě); méně popisků na ose v grafu udržení; tabulka Rychlost a plán ukazuje i sloupec Plnění plánu; mobil: stanice ve vodorovném řádku, menší hlavní čísla, legenda pod hlavním grafem |
| 0.3 | 3. 11. 2026 | `9488c7a` | stránka rozdělená na 3 soubory; lišta „Poslední stažení dat“ a tlačítko „Načíst aktuální data“; výběr „Stav k“ pro listování historií; denní běh v 6:00 (skill `denni-beh`, naplánovaná úloha); datová sada `runs`; tento README |
| 0.2 | 3. 11. 2026 | `bfad55a` | tmavý vzhled podle unslopu, postranní panel se záložkami a stanicemi, hlavní graf po sítích |
| 0.1 | 3. 11. 2026 | `2791726` | první verze: dashboard, agenti, napojení na YouTube a Meta |

## Jak se dokumentace aktualizuje

Po každé změně, kterou uživatel schválí, Claude v tomto souboru:
1. zvedne číslo a datum v hlavičce „Aktuální verze“,
2. upraví dotčené sekce tak, aby popisovaly aktuální stav (ne historii),
3. připíše řádek do [Historie verzí](#historie-verzí) a po commitu doplní jeho hash.

Pravidlo je zapsané v [CLAUDE.md](CLAUDE.md), takže platí i v nových konverzacích.
