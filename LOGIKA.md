# Logika dashboardu: výpočty a vykreslování

Tento dokument popisuje, jak dashboard „Rádia na sítích“ počítá každé číslo a co přesně kreslí. Popisuje aktuální stav kódu, ne historii změn. Popis souborů, agentů a provozu je v [README.md](README.md), metodika skóre TrendWatcheru v [trendwatcher/docs/METODIKA.md](trendwatcher/docs/METODIKA.md).

Výpočty jsou v `dashboard/index.html` (po zabalení `files/rn.js`). Vizualizace Přehledu a Analytiky (mapa příspěvků, frekvence, rozdělení výkonu, struktura skupiny, síť hashtagů, anatomie hitu, témata a zabarvení, stejný obsah, kalendář, vývoj pořadí a žebříček účtů) jsou i se svými výpočty v `dashboard/rn-viz.js`, TrendWatcher v `dashboard/rn-tw.js`, ContentBrain v `dashboard/rn-cb.js`, vykreslení reportů a export dat v `dashboard/rn-rep.js`, Experimenty v `dashboard/rn-exp.js` (`globalThis.RNEXP`). Každý soubor běží ve vlastním rozsahu: `rn.js` dá sdílené pomůcky do `globalThis.RN`, `rn-viz.js` vrátí vykreslení v `globalThis.RNVIZ` a do `RN` přidá `hitSlotName`, `hitStats`, `sameStats`, `tagScope` a `tagStats`. Dokud se `rn-viz.js` nenačte, zůstanou jeho pohledy prázdné; po načtení si vyžádá nové vykreslení. Názvy funkcí v textu odpovídají kódu. Dokument se aktualizuje s každou schválenou změnou, viz `CLAUDE.md`.

## 1. Cesta dat

```
archiv a napojení → pipeline/normalize.py → výřez sad → datové sady dashboardu
                                                            ↓
                         prep() → model() → render…() → SVG, canvas a HTML ve stránce
```

1. **Normalizace:** `pipeline/normalize.py` sjednotí zdroje a vytvoří výřez. Výřez obsahuje příspěvky za posledních 120 dní (`dashboardDni`), počítané od data běhu. Titulek se zkrátí na 70 znaků, hashtagy se předtím vytáhnou z celého textu. Ukázky komentářů (`quotes`) zůstávají jen u příspěvků za 30 dní. Pole s hodnotou null se ze souboru vypouští.
2. **Načtení:** stránka čte sady `content`, `accounts`, `runs`, `sources`, `tagy`, `trendwatcher`, `nahledy` a `experimenty`. Sada `experimenty` nemá soubor: řádky do úložiště `data/redakce/experimenty` zapisuje sama stránka (viz 10a). Sadu `nahledy` (zmenšené náhledy příspěvků jako data URI, klíč je odkaz příspěvku) připraví `pipeline/nahledy.py` z výřezu; dashboard na claude.ai obrázky z cizích serverů načíst nesmí. Náhled má 120 px delší strany v kvalitě JPEG 40 (asi 2,8 kB v data URI), sada se ukládá zhuštěně a její limit je `nahledyMaxKB` z `pipeline/config.json` (6 000 kB, asi 2 100 náhledů; bez něj platí `dashboardMaxKB`). Přednost mají nejnovější příspěvky. První řádek sady s odkazem „#“ nese počet vypadlých náhledů (`vypadlo`) a po zkrácení i datum nejstaršího příspěvku, který se vešel (`od`). Runtime dashboardu dává do řádků všechny sloupce sady a vnořené pole nebo objekt předává jako JSON text. `jsonCell()` a `jsonList()` proto přijímají obě podoby.
3. **Příprava:** `prep()` převede příspěvek na řádek, `prepared()` výsledek drží v mezipaměti podle pole dat a zahodí řádky bez data nebo sítě.
4. **Model:** `model()` z řádků, účtů a parametrů stránky spočítá vše pro jeden výběr. Je to čistá funkce bez práce se stránkou, proto jde testovat.
5. **Vykreslení:** `render()` zavolá `motionBefore()`, `renderView()` a `motionAfter()`. Kreslí se jen viditelný pohled a náročné stránky Přehledu jen tehdy, když jsou otevřené.

## 2. Základní metriky

| Název na stránce | Pole | Výpočet | Když chybí data |
|---|---|---|---|
| Interakce příspěvku | `inter` | reakce a lajky + komentáře + sdílení + uložení; neznámá složka se bere jako 0 | N/A, když neznáme žádnou složku |
| Interakce za výběr | `summarize().inter` | součet známých interakcí | N/A bez známých hodnot |
| Běžný příspěvek | `med` | medián interakcí na příspěvek | N/A |
| Zhlédnutí | `views` | součet známých zhlédnutí | N/A |
| Míra interakce podle dosahu | `erReach` | součet interakcí ÷ součet dosahu, jen příspěvky se známým dosahem nad 0 | N/A |
| Unikátní dosah účtu | `uniqueReachOf()` | ruční vstup z listu „Dosah účtů“ (pole `uniqueReach` v sadě `accounts`): počet různých lidí za období Od–Do; platí jen pro jeden účet a přesně stejné období, nesčítá se přes účty, stanice ani období | N/A |
| Opakované zhlédnutí | `uniqueReachKpi()` | součet dosahu příspěvků účtu v období ÷ unikátní dosah účtu; jen když jsou známá obě čísla | N/A |
| Míra interakce podle zhlédnutí | `erViews` | součet interakcí ÷ součet zhlédnutí, jen příspěvky bez dosahu a se zhlédnutími nad 0 | N/A |
| Obvyklý příspěvek účtu | `baselines()`, `baseKey()` | medián interakcí příspěvků účtu na dané síti a se stejným cílem bez prokazatelně placených; příspěvky bez cíle mají vlastní skupinu | měřítko nevznikne při méně než 10 příspěvcích nebo mediánu 0 |
| Výkon proti obvyklému | `indexOf()`, `idx` | interakce příspěvku ÷ obvyklý příspěvek účtu | N/A bez měřítka nebo interakcí |
| Nad obvyklým | `hitRate()` | podíl hodnocených příspěvků s výkonem aspoň 1× | N/A bez hodnocených příspěvků |
| Hit | `hitStats()` | výkon aspoň 3× a zároveň aspoň 20 interakcí | příspěvek bez výkonu se nehodnotí |
| Hodnocený příspěvek | `evaluated()` | starší než 2 dny a s výkonem proti obvyklému | |
| Změna | `rel()` | nové ÷ staré − 1 | N/A, když je jedna hodnota neznámá nebo stará hodnota 0 |

Důležité vlastnosti:

- **Distribuce:** `prep()` zachovává `paid=true/false/null`. Součty jsou popisné pro všechny řádky a hlásí počty podle distribuce. Z měřítka a výkonu proti obvyklému vypadne jen prokazatelně placený obsah (`paid=true`). Příznak dodá import archivu ze sloupce „Placená podpora“ nebo „Distribuce“ (`paid_of()` v `pipeline/import_archiv.py`), jinak zůstane `null`. Příspěvek s neznámou distribucí se hodnotí dál, protože bez příznaku by dashboard neměl co hodnotit; stránka u hlavních čísel, detailu, reportu a ContentBrainu píše, že organika není ověřená a výkon může zahrnovat placenou podporu.
- **Měřítko obvyklého** se počítá z celého výřezu bez prokazatelně placených příspěvků (`baselines(all)`), bez ohledu na výběr stanice, sítě, období i stáří příspěvku. Příspěvek je ve svém měřítku započítaný sám. Klíč je účet a síť, u příspěvku s cílem navíc cíl (`baseKey()`): příspěvek s cílem se srovnává jen se stejným cílem a bez dost příspěvků cíle měřítko nemá, nepůjčuje si ho od jiného cíle. Detail příspěvku bere za srovnatelné příspěvky stejný účet, síť, cíl a distribuci.
- **Cíl:** `prep()` převezme `goal` jen ze známých kódů (`GOAL`: discovery, attention, traffic, registration, community, loyalty), jinak `null`. Cíl dodá import archivu ze sloupce „Cíl“ (`goal_of()` v `pipeline/import_archiv.py`), při prázdné buňce ze štítku cíle v textu (`stitky.goal`). Filtr cíle (parametr `goal`) zúží v `model()` všechny výběry včetně `all`; den dat, první den, stanice a sítě se berou z celých dat (`every`), aby se období a menu výběrem cíle neposouvaly. Nabídka ukazuje jen cíle s aspoň jedním příspěvkem a jejich počty; bez cílů v datech je místo ní text „Cíle příspěvků v datech nejsou“. Popisky rozsahu (`scopeTxt()`, řádek pod nadpisem) vybraný cíl uvádějí. ContentBrain filtr cíle nepoužívá.
- **Účet** je dvojice účet a síť. Stejný název na dvou sítích jsou v tabulkách dva účty.
- **„Nad obvyklým“ a „hit“ jsou různé pojmy.** „Nad obvyklým“ znamená aspoň 1×, takže běžná úroveň je kolem 50 %. Hit znamená aspoň 3× a 20 interakcí.
- **Míra interakce účtu a dvojice stanice × síť:** použije se známý dosah, jinak známá zhlédnutí; chybějící míra se nevynucuje podle názvu sítě. Změna míry se neukáže, pokud se mezi obdobími změnil jmenovatel. Míry z různých jmenovatelů se nesrovnávají: tabulka Stanice a účty (po dvojicích i po účtech), Souhrn podle sítí a report Sítě mají zvlášť sloupec Míra z dosahu a Míra ze zhlédnutí (`erCols()`) a řádek má hodnotu jen ve sloupci svého jmenovatele; změna míry stojí v tabulce dvojic vedle hodnoty. V radaru stanic a hlavních číslech Analytiky je jen míra podle dosahu.
- **Medián** je průměr dvou prostředních hodnot při sudém počtu. Zaokrouhlení dělá až zobrazení, výpočty pracují s celým číslem.

## 3. Období a srovnání

Den dat `dataDay` je nejnovější den publikace v datech, ne dnešní datum.

**Neúplný poslední den (`partialDay()`):** archiv se exportuje během dne, takže poslední den v datech bývá jen jeho začátek (export z 3. 11. končí příspěvkem v 6:50). Když má den dat méně příspěvků než `PART_X` × medián počtu příspěvků za den z předchozích `PART_DAYS` dní, je to neúplný den exportu a poslední celý den `endDay` je den před ním; jinak `endDay = dataDay`. Počítá se z `every` (bez filtrů), dny bez příspěvků mají 0, a bez příspěvků v předchozích dnech se den za neúplný nebere. Do `endDay` končí období (`periodRange()`), nabídka měsíců, týdenní řady (`weeklySeries()`, `partWeeks()`, týdny `talk()` a `mood()`, týdny karet stanic), Vývoj pořadí (`rankStats()`), Kalendář výkonu (`kvStats()`, parametr `end`) i kalendář výběru období. Stáří příspěvků (`MIN_AGE`, `lag`, čerstvé příspěvky, Rozjíždí se, ztichlé účty) se dál měří od `dataDay`. Příspěvky neúplného dne se do období nepočítají, jsou jen v detailu příspěvku a v Rozjíždí se. Stav dat v bočním panelu, řádek pod nadpisem (když období končí `endDay`) a kalendář to napíšou (`partTxt()`).

Rozsah `inRange` nezahrnuje první mez a zahrnuje druhou, proto je `from` den před začátkem. `periodRange()` zná tři druhy období:

| Období | Parametr `period` | Rozsah | Srovnává se s |
|---|---|---|---|
| Dny | `7`, `28`, `56` | posledních N dní do posledního celého dne `endDay` | N dní těsně předtím |
| Měsíc | `m2026-10` | celý kalendářní měsíc | předchozí měsíc |
| Rozběhnutý měsíc | `m2026-11` | od 1. dne do posledního celého dne | stejný počet dní minulého měsíce |
| Rozsah z kalendáře | `r2026-10-05_2026-10-19` | zvolené dny, konec nejvýš poslední celý den | stejně dlouhý úsek těsně předtím |

Neplatné období spadne na 7 dní. Srovnání se ukáže, jen když data pokrývají celé předchozí období (`hasPrev`). Jinak jsou změny N/A a hlavička napíše, že srovnání chybí. Nabídka měsíců (`periodOptions()`) obsahuje nejvýš 12 měsíců pokrytých od prvního dne a rozběhnutý měsíc.

**Změny jen ze zralých dnů (`lag`):** když konec období leží blíž ke dni dat než `MIN_AGE` (2 dny), změny interakcí, mediánu, zhlédnutí, míry interakce, komentářů, sdílení a mediánu zhlédnutí videí se počítají bez posledních `lag` dnů v obou obdobích, takže se srovnávají stejně dlouhé úseky (`lag = max(0, dayDiff(to, dataDay − MIN_AGE))`, `ripe()`, `rip()`). Platí pro dlaždice Přehledu, karty stanic a podstanic (`stationTable()`), tabulku stanice × síť (`pairTable()`, změna míry interakce), sítě v Analytice (`netTable()`), průměry složek a míru interakce v Analytice, konverzaci v Listeningu (`ripeTalk()`), videa (`ripeVideo()`) a krátká videa (`shortStats()`). Hodnoty samotné jsou dál za celé období a počty příspěvků se srovnávají celé. Hlavička pod nadpisem pak připíše, že interakce a zhlédnutí jsou bez posledních dnů. Uzavřené období starší než 2 dny má `lag` 0. Tabulka účtů, upozornění a podíl nad obvyklým výkonem (ten už hodnotí jen příspěvky starší než `MIN_AGE`) tuto úpravu nemají.

**Malý vzorek (`m.small`):** `small.d` platí, když je období kratší než `MIN_DAYS` dní (třeba rozběhnutý měsíc nebo krátký rozsah z kalendáře) nebo když má aktuální nebo předchozí období ve zralých dnech méně než `MIN_CMP` příspěvků; `small.hit`, když má některé z obou období méně než `MIN_HIT` hodnocených příspěvků. Orientační změna se ukáže bez barvy a místo popisku má „malý vzorek, orientačně“ (`kpiTile()`, dlaždice Přehledu). Týká se dlaždic Interakce, Běžný příspěvek, Zhlédnutí a Nad obvyklým v Přehledu, míry interakce a průměrů na příspěvek v Analytice a komentářů a sdílení v Listeningu. Zhlédnutí na video je orientační za období kratší než `MIN_DAYS` dní, nebo když má některé období méně než `MIN_CMP` videí se zhlédnutími (`ripeVideo().weak`). Počet příspěvků se jako orientační neoznačuje.

Stejný práh `MIN_CMP` platí i pro změny v tabulkách a pro vítěze. Bez barvy (`dWeak()`) a s poznámkou pod tabulkou (`weakFoot()`) jsou změny, když má některé z obou období méně než `MIN_CMP` příspěvků: změna mediánu na příspěvek v tabulce dvojic stanice × síť (`pairTable().dMed`, ukáže se jen při aspoň 3 příspěvcích v obou obdobích) a v tabulce účtů (`dmed`), změna míry interakce v tabulce dvojic a změna interakcí v Souhrnu podle sítí (`netTable().small`). Vítěz nebo postřeh potřebuje aspoň `MIN_CMP` hodnocených příspěvků: nejsilnější síť (velín, karty stanic, report Stanice, živý údaj Sítě a stanice), nejlepší typ obsahu (`bestType()`) a posuny v Co se stalo (viz 6.5). V Sítě: příspěvky nad obvyklým jsou sítě pod `MIN_CMP` hodnocenými až za ostatními, bez barvy a s poznámkou „malý vzorek (N hodnocených), orientačně“.

Týdenní řady nepoužívají kalendářní týdny. Každý týden je 7 dní dozadu od posledního celého dne `endDay`, kromě Kalendáře výkonu, který začíná pondělím.

## 4. Co se čím filtruje

`model()` vytváří tyto výběry:

| Výběr | Stanice | Síť | Účet | Období | Kde se používá |
|---|---|---|---|---|---|
| `every` | ne | ne | ne | ne | den dat, neúplný poslední den, první den, stanice, sítě, nabídka cílů |
| `all` | ne | ne | ne | ne | měřítko obvyklého, menu, detail příspěvku; jen tento výběr a další pod ním zužuje filtr cíle |
| `netAll` | ne | ano | ne | ne | karty stanic (Stanice ve skupině), podstanice |
| `wide` | ano | ano | ne | ne | rytmus publikace účtů |
| `scoped` | ano | ano | ano | ne | Anatomie hitu, Stejný obsah, Kalendář výkonu, Vývoj pořadí, Čas publikace (mapy, doporučené časy, dny v týdnu), týdenní grafy |
| `wideCur`, `widePrev` | ano | ano | ne | ano | tabulka účtů `accts` |
| `cur`, `prev` | ano | ano | ano | ano | hlavní čísla, tabulky, seznamy, Mapa příspěvků, Rozdělení výkonu |

Sada `tagy` se filtruje podle stanice, sítě a účtu, ne podle období (`tagScope()`). Sledující jsou jen za stanici a síť, proto se u vybraného účtu nezobrazují.

**Výběr účtu a jeho zrušení (`setP()`, parametr `accFrom`):** výběr účtu (řádek tabulky účtů, bod ve Frekvenci × výkonu, podstanice v menu) nastaví i stanici a síť účtu. Když předtím žádný účet vybraný nebyl, uloží se stanice a síť z doby před výběrem do `accFrom` (`"stanice|síť"`, prázdné části znamenají celou skupinu a všechny sítě). Zrušení účtu (✕ u štítku účtu nebo druhý klik na vybraný účet) je vrátí a `accFrom` smaže. Přepnutí na jiný účet paměť nechá, přímá volba stanice nebo sítě ji smaže. Bez paměti (účet přišel z odkazu) zrušení nechá stanici a síť účtu. Štítek účtu v popisku říká, kam se zrušení vrátí (`accBackTo()`).

## 5. Prahy a konstanty

| Konstanta | Hodnota | Význam |
|---|---|---|
| `WEEKS` | 16 | týdnů v grafech vývoje |
| `MIN_AGE` | 2 dny | mladší příspěvek se nehodnotí, ukazuje se jako „zatím“ |
| `MIN_DAYS` | 7 dní | změna za období kratší než 7 dní je orientační (dny v týdnu se nevyrovnají) |
| `MIN_CMP` | 30 příspěvků | změna z menšího počtu příspěvků (ve zralých dnech) v některém z obou období je orientační; stejně tak změny mediánu, míry a interakcí v tabulkách; vítěz a postřeh potřebují aspoň tolik hodnocených příspěvků |
| `PART_X`, `PART_DAYS` | 0,5, 7 dní | den dat s méně příspěvky než polovina mediánu předchozích 7 dní je neúplný den exportu a do období se nepočítá |
| `NAV_MAX` | 30 míst | kolik míst si pamatuje tlačítko Zpět |
| `MODEL_MAX` | 4 modely | kolik spočítaných modelů drží mezipaměť (`modelFor()`) |
| `MIN_HIT` | 100 hodnocených | změna podílu nad obvyklým z menšího počtu hodnocených příspěvků v některém z obou období je orientační |
| `MIN_BASE` | 10 | příspěvků účtu na síti potřebných pro měřítko |
| `HEAT_MIN`, `HEAT_DAYS` | 5, 3 | příspěvků a dnů v buňce časové mapy |
| `TIME_MIN` | 5 | příspěvků ve vrstvě účet × síť × typ × měsíc pro srovnání času |
| `TIME_Z` | 2,58 | znaménkový test převahy dnů v buňce časové mapy |
| `RISE_DAYS`, `RISE_X`, `RISE_MAX` | 3 dny, 3×, 10 | Rozjíždí se; `RISE_MAX` je počet řádků v záložce Rozjíždí se |
| `FEED_STEP` | 30 | příspěvků na jedno načtení seznamu příspěvků v Obsahu |
| `HIT_X`, `HIT_ABS` | 3×, 20 | definice hitu |
| `HIT_MIN` | 20 | příspěvků v buňce Anatomie hitu |
| `HIT_Z` | 2,58 | Wilsonova mez pro pomocná srovnání; screening času používá samostatný práh podle počtu buněk |
| `HIT_SPREAD` | 0,6 | největší podíl jednoho účtu nebo měsíce v rámečku spolehlivosti |
| `TAG_MIN`, `TAG_PAIR`, `TAG_SMALL` | 20, 30, 500 | tag, kombinace tagů, hranice malého výběru |
| `TAG_Z` | 3,1 | interval u tagů (asi 99,8 %), přísnější kvůli počtu tagů |
| `SAME_DAYS`, `SAME_LEN`, `SAME_KEY` | 7, 25, 40 | okno a délky klíče Stejného obsahu |
| `SAME_X`, `SAME_N` | 2×, 20 | vedení sítě a nejmenší počet případů |
| `KV_MIN` | 3 | hodnocených příspěvků za den |
| `RK_WEEKS`, `RK_TOP`, `RK_MIN`, `RK_BACK` | 12, 10, 3, 4 | Vývoj pořadí |
| `RACE_N` | 12 | účtů v Žebříčku |
| `FQ_MIN`, `FQ_MIN_ACC` | 3, 4 | Frekvence × výkon |
| `DS_MIN`, `DS_HITS` | 5, 10 | Rozdělení výkonu |
| `PM_MAX` | 4 000 | teček v Mapě příspěvků |
| `TN_MAX` | 40 | uzlů v Síti hashtagů |
| `MOOD_MIN` | 20 | položek potřebných pro skóre nálady |
| `RET_MIN_S` | 3 s | video do této délky nemá modelovanou retenci |
| `RET_SKIP_S` | 3 s | hranice míry přeskočení v modelu s přeskočením |
| `MIN_N`, `MIN_N_STORY` (Experimenty) | 3, 5 | výchozí nejmenší N dozrálých příspěvků s hodnotou na variantu, u Stories |
| `VERDICT_AGE`, `STORY_AGE` | 7 dní, 3 dny | dozrání příspěvku testu; Stories 48 h po doznění |
| `REF_MIN` | 10 | příspěvků referenční skupiny, aby se ukázal její medián |
| `COV_MIN` | 80 % | pokrytí metriky ve formátu, aby šla zvolit; pod ním u vybraných příspěvků „slabá data“ |
| `DIFF_MIN` | 10 % | menší rozdíl mediánu B proti A je NEUTRAL |
| `LEARN_DAYS`, `EXTEND_DAYS` | 90, 7 dní | platnost poznatku, prodloužení sběru |

## 5a. Rozcestníky pohledů

První stránka Přehledu, Analytiky a Listeningu se jmenuje Souhrn, u Obsahu je rozcestník nad seznamem Příspěvky. `renderHub()` skládá:
- **Otázku a odpověď:** otázka pohledu (`HUB_Q`) a jedna věta z čísel výběru. Analytika (`analyticsAnswer()`): nejsilnější formát z `bestType()`, je-li aspoň 1×, nejsilnější čas z `bestSlots()` a míra interakce na Instagramu se změnou. Listening (`listeningAnswer()`): komentáře se změnou, podíl příspěvků s komentářem a síť s nejvíc komentáři. Obsah (`contentAnswer()`): počet příspěvků se změnou, podíl hodnocených nad obvyklým výkonem účtu a nejčastější typ obsahu. Přehled odpověď nemá, roli plní stav období v hlavní kartě velínu (viz 6).
- **Karty „Stojí za pozornost“:** zjištění se stejnými výpočty a prahy jako stránka, na kterou karta vede. Karta bez dat se vynechá.
  - Analytika (`analyticsCards()`): první doporučený čas z `bestSlots()`, bez něj nejsilnější den s rámečkem (obě karty vedou na Přehled · Čas publikace); nejsilnější formát z `bestType()` (vede na Přehled · Typy obsahu); hashtag s aspoň 3 použitími a výkonem aspoň 1,2× (stejné pravidlo jako doporučení v reportech); podíl videí a medián jejich zhlédnutí z `videoStats()`.
  - Listening (`listeningCards()`): týden s nejvíc komentáři z 16týdenního grafu (součet všech řad, `weeklyTotals()`) s malým průběhem; nejkomentovanější příspěvek z `talk().top`; síť s největším podílem komentářů a další dvě.
  - Obsah (`contentCards()`): nejlepší a nejslabší hodnocený příspěvek z `rankPosts()` (nejslabší jen pod 1×), karta otevře detail; nejsilnější formát z `bestType()`; počet příspěvků mladších než 2 dny, které ještě sbírají.
  - Přehled má dál „Kam se podívat“ (viz 6).
- **Mapu podstránek** (`hubMap()`) u Přehledu, Analytiky a Listeningu: karty seskupené jako v bočním panelu (Přehled bere skupiny z `data-grp`, ostatní z `HUB_GROUPS`), s popisem (`SUB_DESC`) a živým údajem (`subStat()`), například počet stanic s příspěvky, první doporučený čas nebo podíl sítě na komentářích. Údaj chybí, když pro něj nejsou data. Nad mapou je hledání (`hubFilter()`): filtruje stránky podle názvu, popisu a skupiny bez ohledu na diakritiku a velikost písmen, všechna slova musí sedět; Enter otevře první nalezenou stránku, Esc hledání vymaže. Klávesa `/` mimo textová pole skočí do hledání viditelné mapy. Každá skupina ukazuje počet stránek. Živé údaje Přehledu navíc: Sítě a stanice = síť s nejvyšším podílem příspěvků nad obvyklým mezi sítěmi s aspoň 5 hodnocenými (`m.netPerf`); Mapa příspěvků = počet hodnocených příspěvků; Anatomie hitu = podíl hitů z `hitStats()`; Struktura skupiny = kolik účtů s interakcemi dělá polovinu interakcí (stejně jako stránka Struktura skupiny); Kalendář výkonu = den období s nejvíc interakcemi (`m.daily`, poslední 2 dny ještě rostou); Co se stalo = počet postřehů (`m.insights`); Stanice a účty = stanice s příspěvky × sítě. Mapa má na všech rozcestnících vzhled velínu: skupiny mají kódy A, B, C…, stránky kódy A1, A2… v pořadí skupiny, živý údaj je odečet s kontrolkou a při najetí se ukáže šipka.

Dlaždice Analytiky jsou jen čísla na příspěvek; celkové interakce a zhlédnutí jsou v Přehledu. Dlaždice Sentiment v Listeningu se ukáže, až jsou ohodnocené komentáře.

## 5b. Jak číst čísla

Metodika je jedna stránka pro celý dashboard (`sub: 'about'`, `renderAbout()`). Položka Jak číst čísla je na konci bočního panelu u každého pohledu; nadpis stránky je jen „Jak číst čísla“, bez jména pohledu, a Zpět vede tam, odkud uživatel přišel. Metodika experimentů zůstává na stránkách Dostupnost metrik a Pravidla testů (viz 10a).
- **Obsah:** pojmy z konstanty `ABOUT` ve čtyřech oddílech: Výkon a srovnání (interakce, běžný příspěvek, výkon proti obvyklému, nad obvyklým, stav období, změna, míra interakce, zhlédnutí, skladba interakcí), Příspěvky a účty (stav příspěvku, placené a organické, rozjíždí se, ztichlý účet, aktivní účty, filtr cíle), Listening (sentiment, komentáře na příspěvek) a Reporty (report). Na konci je seznam Co v datech chybí (`renderGaps()`). Texty jsou pevné; jen Placené a organické doplní počty organických, placených a s neznámou distribucí z aktuálního výběru (`m.counts`) a větu, že výkon může zahrnovat placenou podporu, přidá jen tehdy, když jsou ve výběru příspěvky s neznámou distribucí.
- **Kotvy:** každý oddíl a pojem má kotvu `rn-m-<klíč>`, nahoře je rozcestník oddílů. Odkaz na kotvu nese parametr `term`. Po vykreslení se pojem posune pod horní lištu a krátce se zvýrazní (`showTerm()`, třída `rn-flash`); opakovaný klik na stejný odkaz posune znovu. Jiný přechod na stránku (`setP()` se `sub` bez `term`) kotvu smaže, takže položka v bočním panelu otevře metodiku od začátku.
- **Odkazy z karet:** nadpis karty s atributem `data-how` dostane při startu otazník (`howBtn()`) s popisem „Jak číst: pojem“. Sítě: příspěvky nad obvyklým a Souhrn podle sítí vedou na Nad obvyklým; Typy obsahu na Běžný příspěvek; Nejlepší příspěvky, Mapa příspěvků, Rozdělení výkonu a Detail příspěvku na Výkon proti obvyklému; Upozornění na oddíl Příspěvky a účty; Stanice a účty na Míru interakce; Skladba interakcí na Skladbu interakcí; Všechna videa na Zhlédnutí; Sentiment na Sentiment; Kde se diskutuje na Komentáře na příspěvek; Obsah · Příspěvky na Stav příspěvku; Šablony reportů na Report. Pod velínem Souhrnu je odkaz „Jak číst tato čísla“ na Stav období. Testy ověřují, že každý odkaz v kódu vede na existující kotvu.

## 6. Přehled

Stránky Přehledu jsou v bočním panelu v pěti skupinách: Základ (Souhrn až Nejlepší příspěvky), Účty a stanice (Žebříček účtů až Struktura skupiny), Co funguje (Anatomie hitu až Čas publikace), Hlídání (Upozornění, Co se stalo) a Data (Stanice a účty a odkaz Všechny příspěvky ↗, který otevře Obsah · Příspěvky; vlastní stránku v Přehledu nemá, viz 9). `renderNavGroups()` otevře skupinu aktuální stránky a ostatní sbalí; záhlaví skupiny (`toggleNavGroup()`) ji rozbalí nebo sbalí do příští změny stránky. Na šířce do 900 px jsou stránky ve vodorovném pruhu bez skupin.

Stránka Souhrn je velín (`renderKpis()`), rozvržený jako mřížka o dvou sloupcích (na šířce do 1 100 px jeden sloupec). Vzhled řídicího pultu: panely mají rohové zaměřovače, jemnou mřížku a štítek s kódem (01 až 04 u hlavních čísel, S1 až S4 u stanic, P1 a dál u podstanic; číslo stanice je její pořadí podle zvolené metriky). Kódy jen pojmenovávají panely, nic nepočítají.
- **Ovládací lišta:** nad velínem je štítek Velín, přepínač metriky Interakce / Zhlédnutí / Příspěvky a vpravo den posledních dat (`m.dataDay`). Zvolená metrika je v parametru `vmet` (výchozí `inter`, zůstává v adrese) a řídí velké číslo, hlavní graf i pás stanic; stejný parametr řídí i konzoli na stránce Stanice ve skupině a graf na stránce Vývoj (ten má navíc Medián na příspěvek; když je zvolený, velín a konzole stanic ukážou Interakce). Přepnout jde i klikem na malé číslo pod grafem.
- **Hlavní karta (dvě třetiny šířky):** zvolená metrika výběru velkým číslem se změnou proti minulému období (u interakcí a zhlédnutí ze zralých dnů s označením malého vzorku jako dřív, u příspěvků celá); nad číslem rozsah (celá skupina, stanice nebo účet, síť) a datum. Vpravo dva údaje: stav období (`recapState()`, viz 6.5) se světelnou kontrolkou a nejsilnější síť: síť s aspoň 5 hodnocenými příspěvky a nejvyšším mediánem výkonu proti obvyklému (`m.netPerf`). Barva zaměřovačů a horního okraje karty odpovídá stavu.
- **Hlavní graf (`heroChart()`):** zvolená metrika celého výběru po týdnech za 16 týdnů (`m.trendAll`, týdny z `weekPoints()`; stejná řada jako Vývoj · Celkem), čára s plochou v barvě vybrané sítě, bez ní tyrkysově. Svislé linky mřížky jsou po týdnech, pás s čárkovanými okraji označuje týdny, které zasahují do vybraného období. Stupnice vlevo má vodorovné linky po zaokrouhleném kroku (čtvrtina nejvyššího týdne zaokrouhlená nahoru na 1, 2, 2,5 nebo 5 × 10ⁿ, nejvýš 5 linek pod nejvyšším týdnem). Oranžová čárkovaná linka Běžný týden je medián týdnů se známou hodnotou za zobrazených 16 týdnů. Každý týden se známou hodnotou má bod, týdny vybraného období výraznější. Nejvyšší týden má zaměřovač s popiskem (hodnota a data týdne), poslední týden se známou hodnotou pulzující bod. Osa ukazuje začátek 1., 4., 7., 10., 13. a 16. týdne (na úzké obrazovce 1., 7. a 16.). Při vykreslení přejede grafem jednou skenovací linka. Odečet (`velCursor()`): najetí myší, klepnutí nebo šipky vlevo a vpravo na zaměřeném grafu ukážou svislý kurzor s bodem a údaj týdne: data, hodnota zvolené metriky, počet příspěvků (u metriky Příspěvky interakce), rozdíl proti běžnému týdnu v procentech (hodnota ÷ medián − 1) a zda týden patří do vybraného období. Zaměření grafu začne na posledním týdnu. Graf se nevykreslí, když mají známou hodnotu méně než 2 týdny. Pod grafem je odkaz „Rozšířený graf ve Vývoji“, který otevře Vývoj v pohledu Celkem se stejnou metrikou.
- **Malá čísla pod grafem:** dvě metriky, které nejsou zvolené, a Běžný příspěvek (medián interakcí), každé se změnou. Obě metriky mají pod sebou 16týdenní průběh (`spark()` nad `m.trendAll`); Běžný příspěvek průběh nemá.
- **Boční sloupec:** ciferník Nad obvyklým, ciferník Aktivní účty a Sledující (výpočty viz tabulka 6.1). Ciferník (`gauge()`) je oblouk 240° z 32 dílků; rozsvítí se dílky do hodnoty a hodnota je uprostřed. Nad obvyklým má navíc delší bílý dílek u 50 %, běžné úrovně (viz 2).
- **Pás stanic:** karta za každou stanici s příspěvky z `stationTable()` (`m.group`); při vybrané stanici, která má podstanice, karty podstanic (`m.subGroup`). Karty jsou seřazené podle zvolené metriky. Nad kartami je pruh Rozložení: jeden díl za kartu v barvě stanice, šířka dílu = podíl na součtu zvolené metriky za karty pásu (stejný podíl jako na kartě), kód vždy, procento u dílů od 12 %. Pruh se ukáže, když jsou aspoň 2 karty a součet je kladný; najetí na díl zvýrazní kartu a průběh stanice v grafu, klik otevře sken. Karta ukazuje kód s pořadím, podíl na součtu zvolené metriky za karty pásu číslem i pruhem přes horní okraj karty (délka = podíl), hodnotu se změnou (`dInter`, `dViews`, `dPosts` ze `stationTable()`; změna zhlédnutí ze zralých dnů jako u interakcí), počet příspěvků (u metriky Příspěvky interakce) a 16týdenní průběh zvolené metriky v barvě stanice (`stCol()`). Najetí nebo zaměření karty ukáže v hlavním grafu průběh stanice ve stejném měřítku a hlavní čáru ztlumí. Odečet je synchronní: kurzor v hlavním grafu se ukáže na stejném týdnu i v průbězích všech karet s hodnotou stanice, a najetí na průběh karty řídí kurzor celého velínu. Vybraná stanice ve filtru je zvýrazněná.
- **Sken stanice (`velScan()`):** klik na kartu rozbalí pod pásem panel stanice (další klik nebo ✕ ho zavře; zůstane otevřený i po přepnutí metriky). Panel ukazuje sítě stanice seřazené podle zvolené metriky s podílem na součtu stanice a počtem příspěvků (`byNet` ze `stationTable()`, aktuální období), výkon (podíl nad obvyklým se změnou v procentních bodech, běžný příspěvek, aktivní a ztichlé účty, nejsilnější síť) a nejlepší hodnocený příspěvek stanice s odkazem na jeho detail v Obsahu. Tlačítko „Otevřít stanici v dashboardu“ teprve přepne filtr na stanici nebo podstanici.

Pod velínem je rozcestník „Kam se podívat“ (`nextCards()`, `renderNext()`), počítaný jen na této stránce:
- Upozornění: součet položek ze `alerts()` (rozjíždí se, ztichlé účty, slabší výkon, méně příspěvků), jinak „Nic neobvyklého“;
- Nejlepší příspěvek: první z `rankPosts()` s výkonem proti obvyklému, účtem, sítí a dnem;
- Co dělá hity: první až tři kombinace z `hitStats().best` (stejné pořadí jako Anatomie hitu); `hitStats()` se pro model počítá jednou (`hitsOf()`) a sdílí ho i mapa stránek;
- Formáty: nejsilnější typ obsahu na síti z `bestType()` (medián výkonu proti obvyklému, aspoň `MIN_CMP` hodnocených příspěvků) a pod ním až 4 typy obsahu z `typePerf()` s aspoň 5 příspěvky a známým výkonem, seřazené podle mediánu výkonu; u každého podíl příspěvků období (pruh), medián výkonu a počet příspěvků. Klik vede na Typy obsahu.

Karty mají kódy K1–K4 v pořadí, v jakém se ukážou, a stojí ve dvou sloupcích (na širokých obrazovkách ve čtyřech, na úzkých v jednom). Karta bez dat se vynechá. Klik na volné místo karty otevře její stránku. Karta Upozornění kreslí poměr druhů upozornění jako dělený pruh s legendou (rozjíždí se zeleně, ztichlé účty šedě, slabší výkon červeně, méně příspěvků žlutě); najetí na položku legendy zvýrazní její díl pruhu a klik otevře Upozornění, posune stránku na kartu toho druhu a krátce ji rozsvítí. Pod legendou je za každý druh s položkami jeden řádek s první položkou ze `alerts()` (stejné pořadí jako na stránce Upozornění): rozjíždí se = začátek textu příspěvku a výkon proti obvyklému, ztichlý účet = účet a doba od posledního příspěvku, slabší výkon = účet a změna běžného příspěvku, méně příspěvků = účet a počet příspěvků minule → teď; klik na řádek funguje jako klik na legendu. Nejlepší příspěvek ukazuje výkon velkým číslem, začátek textu (při najetí až 4 řádky), interakce a zhlédnutí a odkaz na detail příspěvku v Obsahu; pod ním 2. a 3. příspěvek z `rankPosts()` s výkonem proti obvyklému, každý s odkazem na detail. Co dělá hity ukazuje podíl hitů kombinace jako ukazatel 0–100 % se svislou značkou běžné úrovně sítě (podíl hitů všech hodnocených příspěvků té sítě, `hitStats().panels[].rate`) a pod ním tři odečty: Kombinace, Běžně a Rozdíl (`lift` = podíl kombinace ÷ podíl sítě, stejný jako v Anatomii hitu). Pod odečty je sloupcový graf podílu hitů po časových oknech (`HIT_SLOTS`) pro typ obsahu a síť kombinace (buňky `hitStats().panels[].types[].cells`, stejná čísla jako řádek matice v Anatomii hitu): okno kombinace oranžově, okna s orientačním rozdílem (`sure`) v rámečku, čárkovaná čára = běžný podíl hitů sítě, okno pod minimem příspěvků (`HIT_MIN`) jako tečka bez sloupce; když `hitStats().best` obsahuje víc spolehlivých kombinací, přepínač #1 až #3 mezi nimi přepíná na místě. Pod ním je mapa podstránek (viz 5a).

Stav období se ukazuje textem a kontrolkou v hlavní kartě: Lepší než minule zeleně, Horší než minule červeně, Smíšené výsledky žlutě, Málo dat na srovnání šedě. Pod velínem je odkaz „Jak číst tato čísla“, který otevře metodiku na pojmu Stav období (viz 5b); tam jsou i počty placených, organických a příspěvků s neznámou distribucí. Při prvním vykreslení velínu po načtení stránky se ovládací lišta odkryje zleva a rohové zaměřovače panelů se postupně „zaměří“ (třída `rn-boot` na 1,8 s). Při omezeném pohybu (`prefers-reduced-motion`) kontrolka, pulzující bod, skenovací linka, rozsvěcení dílků ani náběh nejsou animované. Vysvětlivka o stavu, distribuci a měřítku je pod velínem v rozbalovacím „Jak číst tato čísla“.

| Stránka | Funkce | Logika |
|---|---|---|
| Souhrn | `model().kpi`, `renderKpis()`, `heroChart()`, `stationTable()` | velín: přepínač metriky (interakce, zhlédnutí, příspěvky) pro velké číslo, 16týdenní graf s odečtem týdne a pás stanic nebo podstanic s pořadím, podílem, změnou a průběhem; ostatní metriky a běžný příspěvek se změnou; ciferník Nad obvyklým se změnou v procentních bodech; ciferník Aktivní účty = účty s aspoň 1 příspěvkem ÷ účty ve výběru; sledující jsou součet aktuálního snímku bez historie |
| Stanice ve skupině | `stationTable()`, `renderGroup()`, `grpSpark()`, `grpCursor()` | konzole stanic: přepínač metriky Interakce / Zhlédnutí / Příspěvky (parametr `vmet`, sdílený s velínem); karty seřazené podle zvolené metriky s kódem S1… (u podstanic P1…), podílem na součtu metriky za karty (číslem a pruhem přes horní okraj), hodnotou se změnou (`dInter`, `dViews`, `dPosts`) a 16 týdny zvolené metriky; pruh rozložení stejných podílů (kód vždy, procento od 12 %); stupnice Nad obvyklým z 20 dílků (dílek = 5 p. b., značka 50 %) se změnou v p. b.; aktivní účty jako tečky (aktivní, ztichlé žlutě, ostatní prázdné; nejvýš 30, zbytek číslem); srovnávací řádky ostatních metrik a běžného příspěvku s pruhem = hodnota ÷ nejvyšší hodnota mezi kartami a pořadím #n mezi kartami; nejsilnější síť = nejvyšší medián výkonu z aspoň 5 hodnocených příspěvků; nejlepší příspěvek; platí filtr sítě, ne výběr stanice. Odečet: najetí na průběh ukáže stejný týden ve všech kartách (kurzor, bod, hodnota) a jeho data v liště. Najetí na kartu nebo díl pruhu zvýrazní stanici, najetí na řádek zvýrazní stejný řádek ve všech kartách s pořadím. U stanice s podstanicemi stejná konzole pro podstanice, pod ní tabulka postavení stanice ve skupině podle interakcí |
| Vývoj | `weekPoints()`, `weeklySeries()`, `renderTrend()`, `trendRail()`, `trendHl()` | rozšířený hlavní graf Souhrnu. Pohled (parametr `split`): Celkem (výchozí) = celý výběr jednou řadou `m.trendAll`, tatáž řada jako hlavní graf velínu, s kódem Σ; Stanice nebo Sítě = 16 týdnů za každou stanici, nebo síť (`m.trend`; s vybranou stanicí nebo účtem jen Celkem a Sítě). Medián v pohledu Celkem je medián všech příspěvků týdne, ne medián řad. Metrika (parametr `vmet`, sdílený s velínem): interakce, zhlédnutí, příspěvky, medián na příspěvek; popisky mají nejvyšší bod a další nejvyšší bod aspoň 3 týdny od něj; tažení vybere období. Konzole vývoje: lišta s počtem řad a datem odečteného týdne; řady mají kódy S1… (stanice) nebo N1… (sítě) podle součtu za 16 týdnů; panel řad ukazuje odečtený týden (bez odečtu poslední týden, kde má některá řada hodnotu) seřazený podle hodnoty: pořadí, hodnota, pruh = hodnota ÷ nejvyšší hodnota týdne, podíl na součtu týdne (ne u mediánu) a změna proti předchozímu týdnu (hodnota ÷ předchozí − 1). U týdne, který končí později než `MIN_AGE` dnů před dnem dat, se změna interakcí, zhlédnutí a mediánu neukazuje a týden má štítek „ještě roste“; u příspěvků se ukazuje. Při odečtu mají řady v grafu bod na odečteném týdnu. Najetí na řádek panelu nebo koncový popisek zvýrazní řadu (ostatní ztlumené), klik na řádek ji připne do dalšího kliknutí |
| Sítě a stanice | `netPerf()`, `shareBy()`, `renderNets()`, `renderShare()`, `meterRow()` | jednotné řádky: vlevo zaoblená barevná koncovka s pořadím 01, 02… (Ostatní „+“), název velkými písmeny, doplněk, hodnota a pod nimi pruh jako světelný meč (bílé jádro, záře v barvě položky, při vykreslení se rozsvítí zleva) na podkladu se stupnicí po 10 %. Sítě: seřazené podle podílu příspěvků nad obvyklým, sítě pod `MIN_CMP` hodnocenými až za ostatními s doplňkem „malý vzorek (N hodnocených), orientačně“ (síť bez hodnocených na konci s „—“), pruh = podíl na stupnici 0–100 %, čárkovaná ryska na 50 %, doplněk „nad běžnou“ (od 50 %) / „pod běžnou“ a počet příspěvků; klik nastaví filtr sítě, druhý klik ho zruší. Podíl stanic, nebo účtů na interakcích: tenký pruh rozložení bez popisků a řádky s počtem příspěvků, pruh řádku = podíl ÷ nejvyšší podíl; barva stanice z `stCol()`; účty vybrané stanice mají barvu stanice, od nejsilnějšího čím dál tlumenější (`color-mix` s podkladem, krok 13 %, nejméně 35 %), takže barva patří stanici, ne pořadí; štítek pořadí zůstává v plné barvě stanice, aby tmavé číslo bylo čitelné; Ostatní průsvitně šedě (`OTHER_TONE`); klik na stanici nastaví filtr stanice. Mix obsahu: podíl typů na počtu příspěvků, stejný pruh rozložení a řádky; typy obsahu nemají vlastní barvu: řádky mají neutrální odstíny od světlého po tmavý podle pořadí řádku (`MIX_TONE`, 6 stupňů), význam nese popisek. Najetí na řádek zvýrazní ho i jeho díl v pruhu rozložení, podrobnosti jsou v popisku. Nad 5 skupin jde zbytek do Ostatní. Pod kartou Sítě je odkaz na Analytika · Souhrn podle sítí (všechna čísla sítí v tabulce). Pod Mixem obsahu je odkaz na Typy obsahu, kde je podíl a medián typů po sítích |
| Typy obsahu | `typeTable()`, `renderTypes()`, `meterRow()` | jediná stránka s typy obsahu po sítích (dřív i Analytika · Typy obsahu podle sítí): po sítích medián interakcí, počet a podíl každého typu. Každá síť má panel LCARS: záhlaví s koncovkou (zkratka sítě), názvem, počtem příspěvků, typem s nejvyšším mediánem („vede“) a linkou v barvě sítě; pod ním řádky typů seřazené podle mediánu sestupně (typ bez mediánu na konci) s pořadím 01, 02…, mediánem interakcí, počtem příspěvků, podílem na příspěvcích sítě a pruhem světelného meče = medián ÷ nejvyšší medián typu v síti. Panely jsou na širší obrazovce vedle sebe |
| Nejlepší příspěvky | `rankPosts()`, `alerts()`, `renderTop()` | jediný seznam příspěvků podle výkonu; Mapa příspěvků, Upozornění a postřeh Nejlepší příspěvek na něj jen odkazují. Záložky (`tps`): Nejlepší = 5 hodnocených příspěvků období s nejvyšším výkonem (`m.top`), Nejslabší = 5 s nejnižším (`m.worst`), shoda se v obou řeší interakcemi; Rozjíždí se = prvních `RISE_MAX` z `m.alerts.rising` (viz 6.4, nezávisí na zvoleném období), počet je v názvu záložky. Řádky LCARS: koncovka s pořadím v barvě sítě, titulek s odkazem na příspěvek, síť, účet, typ, datum, zhlédnutí (jen když jsou v archivu) a interakce, výkon proti obvyklému (×, u Nejslabších červeně) a pruh světelného meče = výkon ÷ nejvyšší výkon v seznamu; „Detail →“ otevře detail příspěvku v Obsahu |
| Žebříček účtů | `renderRace()` | 12 účtů podle interakcí, běžného příspěvku, nebo počtu příspěvků; změna vyžaduje aspoň 3 příspěvky v obou obdobích. Řádky LCARS: koncovka s pořadím (`data-rank`) v barvě stanice (`stCol()`), pruh hodnoty jako světelný meč |
| Vývoj pořadí | `rankStats()` | účty se v každém ze 12 týdnů seřadí podle součtu interakcí, nebo mediánu; řadí se účet s aspoň 3 příspěvky v týdnu; ukazuje se prvních 10 posledního týdne; posun je pořadí před 4 týdny minus pořadí teď, seznamy mají nejvýš 3 účty; řádky seznamů s koncovkou pořadí v barvě stanice, posun zeleně (zlepšení), nebo červeně |
| Mapa příspěvků | `pmRows()`, `pmLayout()`, `renderMap()` | osa x je logaritmus výkonu, ořezaná na 0,1× až 10×; pásy jsou stanice, nebo sítě; rozložení počítá `d3-force` v 70 krocích; nad 4 000 příspěvků zůstanou ty s největší odchylkou od 1×; souhrn počítá aspoň 2× a nejvýš 0,5×; jen graf, seznam nejsilnějších a nejslabších příspěvků je v Nejlepších příspěvcích (odkaz pod grafem) |
| Frekvence × výkon | `renderFreq()` | účty s aspoň 3 příspěvky, každá síť zvlášť, osa y logaritmická; od 4 účtů dělí graf mediány počtu příspěvků a běžného příspěvku: málo příspěvků a nadprůměrný výkon = Zkusit přidat, hodně a nadprůměrný = Držet, málo a slabý = Prověřit, hodně a slabý = Ubrat a zlepšit; seznamy jako řádky s koncovkou pořadí v barvě stanice |
| Rozdělení výkonu | `renderDist()` | účty s aspoň 5 hodnocenými příspěvky; kvantily 10, 25, 50, 75 a 90 % s lineární interpolací (`dsQ()`); kolísání = Q75 (nejvýš 10) ÷ Q25 (aspoň 0,1); Top 3 = podíl tří nejsilnějších na interakcích účtu, řazení podle něj jen od 10 příspěvků. Řádky s koncovkou pořadí v barvě stanice, pásmo Q25–Q75 jako světelný meč |
| Struktura skupiny | `renderStruct()`, `stSquarify()` | plošný graf účtů po stanicích podle interakcí, nebo příspěvků; počítá, kolik největších účtů dá dohromady polovinu, podíl největšího a tří největších; účty s nulou se nekreslí; souhrnná čísla se září, popisky stanic s azurovou koncovkou, dlaždice se září v barvě stanice |
| Anatomie hitu | `hitStats()`, `renderHit()` | viz 6.1 |
| Témata a zabarvení | `tagOdds()`, `tagStats()`, `tagMatrix()`, `renderTone()` | viz 6.2 |
| Stejný obsah | `sameKey()`, `sameStats()`, `renderSame()` | viz 6.3 |
| Kalendář výkonu | `kvStats()`, `renderKv()` | den = medián výkonu z aspoň 3 hodnocených příspěvků, nebo součet interakcí, nebo počet příspěvků; interakce patří ke dni publikace; týden začíná pondělím. Na počítači je sloupec týden a řádek den v týdnu; na obrazovce do 700 px je řádek týden a sloupec den (buňky až 44 px, na 375 px 36 px), měsíc je u týdne, kterým začíná. Mřížka se jen otočí změnou toku CSS (`--kvw` = počet týdnů), pořadí buněk ani výpočet se nemění |
| Čas publikace | `hourGrid()`, `heatGrid()`, `bestSlots()`, `dowGrid()`, `renderHeat()`, `renderDow()` | jediná stránka o čase publikace (dřív i Analytika · Nejlepší časy). Mapa den × hodina, nebo den × tříhodinový blok (přepínač `hgr`, výchozí po hodinách), viz 6.6; bere všech 120 dní výběru a buňka potřebuje 5 příspěvků ze 3 dnů. Doporučené časy jsou z právě zobrazené mapy: aspoň 10 příspěvků z 5 dnů, převaha dnů nad 1× (rámeček), nejvýš jeden čas na den, ukazují se 3. Dny v týdnu mají stejné okno i metodu: jedna buňka na den (`timeGrid()` s jedním sloupcem), medián denních mediánů poměru ke stejnému účtu, typu a měsíci a rámeček podle stejného testu; oranžově je nejsilnější den s rámečkem |
| Upozornění | `alerts()`, `cadence()` | viz 6.4 |
| Co se stalo | `insights()` | viz 6.5 |
| Stanice a účty | `pairTable()`, `accountTable()`, `renderTable()`, `renderAccounts()` | řádek za dvojici stanice × síť, nebo účet; dvojice bez příspěvků v období jsou na konci; účty bez příspěvků v obou obdobích se skryjí a poznámka pod tabulkou je vyjmenuje (jsou mezi ztichlými v Upozorněních); změna mediánu vyžaduje aspoň 3 příspěvky v obou obdobích a pod `MIN_CMP` je bez barvy; míra interakce ve dvou sloupcích podle jmenovatele; sloupec Unikátní dosah se ukáže, jen když data mají aspoň jedno zadané období, a má číslo jen u účtu se záznamem pro přesně vybrané období |

### 6.1 Anatomie hitu

Bere celou historii výběru bez prokazatelně placených příspěvků, ne zvolené období. Pro každou síť vznikne matice typ obsahu × čas (bloky 0–6, 6–9, 9–12, 12–15, 15–18, 18–21 a 21–24 h). Typ obsahu musí mít na síti aspoň 20 hodnocených příspěvků.

- **Buňka:** podíl hitů z aspoň 20 příspěvků, jinak šrafování.
- **Barva:** podíl buňky ÷ běžný podíl hitů na síti, logaritmicky od 0,5× do 2×.
- **Rámeček:** `hitContrast()` porovnává zvolený čas s ostatními známými časy uvnitř strat účet × typ média × měsíc. Stratum musí mít příspěvky v obou skupinách. CMH skóre s korekcí kontinuity používá konzervativní práh `sqrt(2*log(2*M/0.01))`, kde M zahrnuje všechny prohlížené časové buňky. Obě skupiny vyžadují aspoň 20 příspěvků, očekávané hity i nehity aspoň 5. Zůstává i kontrola nejvýš 60 % jednoho účtu/měsíce, pokud má síť alespoň tři. Jde o observační screening s předpoklady nezávislosti, nikoli důkaz příčiny nebo záruku výhry.
- **Upravený rozdíl:** očekávané hity se skládají ze sazeb referenčního času v jednotlivých stratech. `adjustedLift` je pozorovaný počet hitů proti tomuto očekávání, není to hrubý podíl buňky proti celé síti. Skládání účtů bez vnitřního časového rozdílu nedostane doporučení.
- **Nejlepší kombinace:** rámečkované buňky seřazené podle upraveného rozdílu podílu, ukazuje se 5. Bez vhodné reference rámeček nevznikne.

### 6.2 Témata a zabarvení

Sada `tagy` je ruční snímek 3 002 příspěvků z archivu 3. 11. 2026 (1 501 hitů, 1 501 běžných). Sloupce: odkaz, síť, účet, stanice, typ obsahu, příznak hitu, téma, zabarvení, spouštěč a výzva. Tagy dal Claude naslepo, bez znalosti výkonu, ve dvou kolech: 2 002 příspěvků z prvních 120–150 znaků textu (6. 11.) a 1 000 dalších (500 hitů, 500 běžných se stejným mixem sítě a typu obsahu) z prvních 200 znaků (30. 11.). Příspěvek druhého kola se stejným textem jako příspěvek prvního kola (prvních 120 znaků) převzal jeho tagy, týká se to 497 příspěvků; opakované texty uvnitř druhého kola mají jednotné tagy. Hit je idx ≥ 3, běžný příspěvek 0,5 ≤ idx ≤ 1,5.

- **Poměr šancí:** Mantel-Haenszelův poměr uvnitř skupin stejného účtu, sítě a typu obsahu, aby rozdíl nevznikl tím, kdo tag používá. Chyba logaritmu poměru je z Robins-Breslow-Greenlandova vzorce, interval z = 3,1.
- **Výběrový signál:** interval neobsahuje 1. Tag pod 20 příspěvků se nehodnotí. Slovo „spolehlivý“ v názvech starších polí znamená jen tuto podmínku, nikoli důkaz příčiny či záruku výsledku; vzorek je retrospektivní a jeho distribuce organické/placené není ověřená.
- **Matice tag × stanice:** procento hitů z aspoň 20 příspěvků, barva proti podílu stanice, rámeček při Wilsonově mezi z = 3,1 nad nebo pod podílem stanice.
- **Kombinace:** zabarvení + spouštěč od 30 příspěvků, bez testu, jen jako hypotézy.
- **Omezení:** vzorek má hity a běžné příspěvky 1 : 1, proto podíl hitů v něm není šance na hit. Výběr pod 500 příspěvků je označený jako tip. Výběr pod 20 příspěvků se nevyhodnotí.

### 6.3 Stejný obsah

Hledá stejný text na Facebooku a Instagramu u jedné stanice.

1. Klíč je prvních 40 znaků textu bez odkazů, hashtagů a interpunkce, malými písmeny. Klíč musí mít aspoň 25 znaků.
2. Příspěvky jedné stanice se stejným klíčem se seřadí podle data a dělí na skupiny do 7 dnů od prvního z nich. Skupina se počítá, jen když obsahuje obě sítě.
3. Výkon sítě je medián výkonu jejích příspěvků ve skupině.
4. Síť vede, když má aspoň 2× vyšší výkon a její nejsilnější příspěvek má aspoň 20 interakcí. Jinak je výsledek vyrovnaný.
5. Převaha je tučná, když je rozhodnutých případů aspoň 20 a Wilsonova mez vítěze (z = 2,58) přesahuje 50 %. Rozpady po stanicích a typech obsahu potřebují aspoň 20 případů.

Výpočet bere celou historii. S vybranou sítí se stránka nezobrazí, protože potřebuje obě sítě.

### 6.4 Upozornění

| Karta | Podmínka | Řazení, počet |
|---|---|---|
| Rozjíždí se | příspěvek z posledních 3 dnů s výkonem aspoň 3× (i mladší než 2 dny) | podle výkonu, všechny; záložka Rozjíždí se ukáže prvních `RISE_MAX`, report prvních 6 |
| Ztichlé účty | dny od posledního příspěvku ≥ větší z hodnot 3 a 3× obvyklá mezera mezi publikačními dny; bez mezery 7 | nejdelší ticho, nejvýš 8 |
| Méně příspěvků | aspoň 5 příspěvků minule, teď nejvýš 60 % a účet není ztichlý | největší pokles, nejvýš 8 |
| Slabší výkon | aspoň 5 příspěvků v obou obdobích, minulý medián aspoň 5, pokles aspoň 30 % | největší pokles, nejvýš 8 |

Karta Rozjíždí se ukazuje jen počet, nejvyšší výkon a odkaz na záložku Rozjíždí se v Nejlepších příspěvcích. Ostatní karty ukazují 3 položky a odkaz na zbytek. Odznak u Upozornění v bočním panelu i rozcestník Kam se podívat sčítají položky všech čtyř karet. Méně příspěvků a Slabší výkon potřebují srovnání s minulým obdobím.

### 6.5 Automatické postřehy

`insights()` skládá větu o období a nejvýš 5 postřehů:

| Postřeh | Podmínka |
|---|---|
| Nejvíc si polepšil, nejvíc ztratil | změna mediánu dvojice stanice × síť o víc než 10 %, aspoň `MIN_CMP` příspěvků v obou obdobích, minulý medián aspoň 5 |
| Největší stanice, největší změna | celá skupina; změna aspoň 10 % u stanice s aspoň `MIN_CMP` příspěvky |
| Nejlepší příspěvek | první řádek Nejlepších příspěvků (`m.top[0]`) s výkonem aspoň 2×; na stránce má odkaz na Nejlepší příspěvky (pole `go`), report ho vynechá |
| Nejlepší typ obsahu | medián výkonu aspoň 1,15× z aspoň `MIN_CMP` hodnocených příspěvků |
| Nejsilnější čas | první doporučený čas po hodinách (`m.an.slots[0]`, stejný jako na stránce Čas publikace, v rozcestníku Analytiky a v reportech) s mediánem aspoň 1,2× |
| Chybějící dosah | víc než 30 % příspěvků období nemá dosah ani zhlédnutí |

Stav období ve velínu (`recapState()`) je Lepší než minule, když interakce, medián i Nad obvyklým neklesly. Horší než minule ukáže, když žádná z nich nestoupla. Jinak ukáže Smíšené výsledky. Orientační změny (malý vzorek) se do stavu nepočítají; když jsou orientační všechny, ukáže Málo dat na srovnání.

### 6.6 Časové mapy (`timeIndex()`, `timeGrid()`)

Čas publikace (obě mapy i dny v týdnu) srovnává čas uvnitř stejného účtu, sítě, typu obsahu a měsíce. Bez toho by čas vyhrál jen tím, kdo a co v něm publikuje.

1. Každý hodnocený příspěvek dostane poměr: výkon proti obvyklému ÷ medián výkonu své vrstvy (účet × síť × typ obsahu × měsíc). Vrstva pod 5 příspěvků se nehodnotí.
2. Buňka je medián denních mediánů tohoto poměru, aby jedna mimořádná noc nepřebila ostatní dny. Hodnota 1,0 znamená, že čas na výkon nemá vliv.
3. Rámeček (`sure`) má buňka, kde dny nad 1,0 převažují nad dny pod 1,0 víc než náhodou: znaménkový test po dnech s korekcí kontinuity, z nad 2,58. Při samých dnech nad 1,0 to znamená aspoň 9 dnů.
4. Doporučení (Doporučené časy, postřeh Nejsilnější čas, Plánovat na čas v reportu, nejsilnější den) vznikne jen z buňky nebo dne s rámečkem.

Test nezohledňuje počet buněk mapy. Za 120 dní má den × hodina nejvýš 17 výskytů, takže přísnější práh by nesplnila žádná buňka. Doporučení času je proto orientační a stránka to píše. Srovnání neodstraní vliv opakovaného formátu, který vychází vždy ve stejný čas.

## 7. Analytika

Dny v týdnu a nejlepší časy publikace jsou na stránce Přehled · Čas publikace (viz 6 a 6.6).

| Stránka | Funkce | Logika |
|---|---|---|
| Souhrn | `avgOf()`, `renderAKpis()`, `uniqTile()`, `renderHub()` | rozcestník (viz 5a); průměr složky na příspěvek ze známých hodnot; míra interakce podle dosahu se změnou v procentních bodech; medián zhlédnutí videa z `videoStats()` se změnou; dlaždice Unikátní dosah, jen když data mají aspoň jedno zadané období: u vybraného účtu a sítě číslo, zdroj a kolikrát průměrně člověk obsah viděl, jinak „—“ s důvodem (celá skupina nebo stanice: nesčítá se; jiné období: nezadáno, s nejvýš dvěma zadanými obdobími) |
| Skladba interakcí | `partWeeks()` | součet reakcí, komentářů, sdílení a uložení po 16 týdnech |
| Srovnání stanic | `renderARadar()` | šest os: interakce, příspěvky, běžný příspěvek, Nad obvyklým, míra interakce IG, zhlédnutí; každá je poměr k nejlepší stanici; vyžaduje aspoň 2 stanice; tabulka přidává příspěvky týdně a změnu interakcí |
| Hashtagy | `tagTable()` | hashtagy použité aspoň 2× v období, nejvýš 30; trend: nový, roste od +20 %, klesá od −20 %, jinak beze změny |
| Síť hashtagů | `tagGraph()`, `renderTagNet()` | hrana = dvojice ve stejném příspěvku aspoň 2×; tvary s diakritikou a bez ní jsou jeden uzel; režim Bez názvů stanic skryje značky stanic a účtů; 40 nejčastějších uzlů; barva je stanice s nejvíc příspěvky |
| Stories, Shorts a Reels | `shortStats()` | formáty z `SHORT_FMT`; mediány zhlédnutí a interakcí, dokoukanost, doba sledování, 8 nejsledovanějších na formát; Stories se v datech teď nevyskytují |
| Všechna videa | `videoStats()` | reel, short a dlouhé video; mediány zhlédnutí, dokoukanosti a doby sledování; 6 nejsledovanějších |
| Souhrn podle sítí | `netTable()`, `netPerf()`, `renderASum()` | jediná tabulka sítí (dřív i stránka Analytika · Sítě): sledující, příspěvky, interakce a jejich změna, Nad obvyklým (podíl hodnocených příspěvků nad obvyklým z `netPerf()`, stejné číslo jako karta Sítě v Přehledu), zhlédnutí, dosah, míra interakce z dosahu a ze zhlédnutí. Změna interakcí sítě s méně než `MIN_CMP` příspěvky v jednom z období a Nad obvyklým s méně než `MIN_CMP` hodnocenými jsou bez barvy; Nad obvyklým je zelené od 50 %, jinak červené. Popisek vyjmenuje sítě, které mají v datech aspoň jeden dosah (`m.reachNets`). Klik na řádek nastaví filtr sítě, na vybranou síť ho zruší. Pod tabulkou odkaz na Přehled · Typy obsahu |

## 8. Listening

Archiv nemá texty komentářů, proto se konverzace počítá z počtů.

| Stránka | Funkce | Logika |
|---|---|---|
| Souhrn | `talk()`, `renderLKpis()`, `renderHub()` | rozcestník (viz 5a); komentáře, komentáře na příspěvek, podíl příspěvků s komentářem, sdílení, nejvíc diskutující stanice nebo účet, sentiment jen s ohodnocenými komentáři; počítají se jen příspěvky se známým počtem komentářů |
| Sentiment | `moodOf()`, `mood()`, `renderLSent()` | skóre = (pozitivní − negativní) ÷ všechny hodnocené komentáře, od 20 položek; od +0,2 spíš pozitivní, do −0,2 spíš negativní; pokrytí = hodnocené ÷ všechny komentáře |
| Reakce | `reactOf()` | srdíčko a objetí proti smutku a hněvu, smích a údiv se do skóre nepočítají; od 20 emočních reakcí |
| Nejhorší nálada | `mood().worst` | příspěvky s aspoň 5 hodnocenými komentáři a negativním komentářem, podle podílu negativních, nejvýš 5 |
| Komentáře v čase | `talk().weeks` | 16 týdnů po stanicích, nebo sítích |
| Kde se diskutuje | `talk().nets`, `talk().per` | podíl sítí na komentářích; komentáře na příspěvek po stanicích, nebo účtech; změna vyžaduje aspoň 3 příspěvky v obou obdobích |
| Nejdiskutovanější | `talk().top` | 10 příspěvků s nejvíc komentáři a poměrem komentářů k interakcím |

Bez známek z denního běhu ukazuje Sentiment „Čeká na data“.

## 9. Obsah

- **Rozcestník:** nad seznamem otázka, odpověď a karty (viz 5a).
- **Příspěvky (`contentList()`, `feedPosts()`):** jediný seznam všech příspěvků období (dřív i Přehled · Všechny příspěvky). Záložky typu se ukážou jen neprázdné, hledání prochází text, účet a hashtag, úvodní `#` se ignoruje. Řazení (`CSORT`): nejnovější, nejlepší, nejslabší, nejvíc interakcí, nejvíc komentářů; nejlepší a nejslabší vynechávají příspěvky mladší než 2 dny a bez obvyklého výkonu. Načítá se po `FEED_STEP`. Stav řádku vychází z výkonu proti obvyklému a stáří příspěvku.
- **Zavřít v detailu (`navClose()`):** vrátí se na poslední místo z historie Zpět, které nebylo detailem příspěvku (Nejlepší příspěvky, Mapa, Anatomie hitu, Upozornění…), i s posunem stránky. Bez historie vede na seznam příspěvků.
- **Detail (`postDetail()`):** příspěvek se najde podle klíče `key` (odkaz, jinak účet, síť, čas a začátek textu). Pole „obvykle“ u základních metrik je medián dané metriky přes všechny příspěvky účtu na síti. Pořadí je mezi příspěvky účtu podle interakcí. Míra interakce používá dosah, jinak zhlédnutí. Dole je 5 nejnovějších dalších příspěvků účtu.
- **Náhled (`previewHtml()`):** obrázek z datové sady `nahledy` podle odkazu příspěvku. Stránka přijme jen obrázek jako data URI (`THUMB_RE`), jiný obsah zahodí. Bez náhledu ukáže síť, formát a důvod: příspěvek je starší než datum `od` zkrácené sady (náhled se nevešel), u YouTube se obrázek nepodařilo stáhnout, u Facebooku a Instagramu nemá archiv ani doplňková tabulka odkaz na obrázek.
- **Poměry formátu (`fmtCard()`, tabulky `RATIO` a `FMT_CARD`):** každá kombinace sítě a formátu má svůj výběr poměrů, například u fotky a carouselu na Instagramu interakce, uložení a sdílení na dosah a zhlédnutí na zasaženého, u odkazu na Facebooku prokliky na dosah a podíl prokliků ze všech akcí (prokliky / (prokliky + interakce)), u videa průměrně zhlédnutou část (průměrná doba sledování / délka), u YouTube lajky a komentáře na 1 000 zhlédnutí. Poměr se počítá jen ze známých čísel s kladným jmenovatelem, jinak se dlaždice nevykreslí. „Obvykle“ je medián téhož poměru přes ostatní příspěvky účtu na stejné síti ve stejném formátu bez prokázané placené podpory. Pod dlaždicemi je, co archiv u formátu neměří; u reelů Instagramu a Facebooku se nápověda k doplnění doby sledování, přeskočení a délky ukáže jen u příspěvku, kterému údaj chybí.
- **Retence videa (`retModel()`, `retHtml()`):** jen u videí (reel, short, dlouhé video). Žádná síť z dat dashboardu nedává měřenou křivku, proto detail vždy kreslí model označený „MODELOVANÁ“ a čárkovanou čarou. Vstupy jsou délka L („Délka (s)“), průměrná doba sledování A (`avgWatchS`; u YouTube minuty sledování × 60 / zhlédnutí v okně, u Facebooku čas sledování / zhlédnutí, u Instagramu volitelný sloupec) a u Instagramu míra přeskočení s (podíl přehrání opuštěných do 3 s). Průměrná doba sledování je plocha pod křivkou retence, proto obě třídy modelu hledají parametr λ ≥ 0 bisekcí tak, aby plocha na 0…L byla A:
  - **Model s přeskočením** (`basic`, potřebuje L, A, s): do 3 s R(t) = e^(−αt), α = −ln(1 − s)/3, takže R(3) = 1 − s; od 3 s R(t) = (1 − s)·e^(−λ(t − 3)). Referenční vstup 30 s, 35 %, 12 s dává λ = 0,0507 a R(30) = 16,55 %.
  - **Model z průměru** (`avg`, potřebuje L a A): R(t) = e^(−λt).
  - **Bez dat** (`none`): chybí L nebo A, video trvá nejvýš `RET_MIN_S`, nebo je míra přeskočení 100 %. Detail napíše, co chybí a který sloupec archivu doplnit.
  - **Nesedí čísla** (`odd`): A ≥ L (opakované přehrávání), nebo A nejde dosáhnout žádnou klesající křivkou s danou mírou přeskočení (A je kratší než plocha prvních 3 s, nebo delší než nejvyšší možná plocha). Křivka se nekreslí.
  Pod grafem je podíl diváků ve 3. s (jen model s přeskočením), ve 25, 50 a 75 % délky a na konci, a poznámka, co síť sama měří (`RET_NET`).
- **Rozřazení videí (`retSummary()`):** na záložce Videa v seznamu Obsahu je tabulka síť × formát s počty videí v každé třídě retence a s tím, co síť měří a co doplnit (do listu archivu nebo do doplňkové tabulky `pipeline/doplnky.py`). Poznámka u modelu říká, že vstupy jsou z importovaných dat (archiv, doplňková tabulka), ne z měření. Přepínač tříd (parametr `cret`) filtruje seznam. U každého videa v seznamu je třída retence v popisku.

## 10. Reporty a export

| Šablona | Období (`reportPeriod()`) |
|---|---|
| Měsíční výkon | vybraný měsíc, jinak poslední celý měsíc |
| Týdenní souhrn | posledních 7 dní |
| Srovnání sítí, Srovnání stanic, Audit obsahu, Manažerské shrnutí | zvolené období |

Výpočet reportu (`reportPeriod()`, `reportData()`, `recommendations()`) je v `rn.js`. Vykreslení šablon, reportu na stránce i ve staženém souboru (`renderReports()`, `reportHtml()`, `reportDoc()`), export (`exportFile()`) a uložení souboru (`saveFile()`) jsou v `rn-rep.js` a stránka je volá přes `globalThis.RNREP`. Dokud se `rn-rep.js` nenačte, zůstane stránka Reporty prázdná a tlačítka stažení nic nedělají; po načtení si soubor vyžádá nové vykreslení.

`reportData()` sestaví model pro období šablony. Výkon typů obsahu dává `typePerf()`, nejlepší typ na síti `bestType()`.

**Doporučení (`recommendations()`)** vznikají pevnými pravidly:

| Doporučení | Podmínka |
|---|---|
| Plánovat na čas | nejlepší doporučený čas (viz 6.6) s mediánem aspoň 1,2× |
| Přidat typ obsahu | nejlepší typ s mediánem aspoň 1,15× z aspoň `MIN_CMP` hodnocených příspěvků |
| Nejsilnější a nejslabší den | aspoň 3 dny s hodnotou, nejlepší aspoň 1,15×, nejslabší nejvýš 0,9× |
| Hashtag | použitý aspoň 3× s mediánem výkonu aspoň 1,2× |
| Oživit účty | ztichlé účty |
| Hlídat tempo | účty s kartou Méně příspěvků |
| Projít slabé příspěvky | Nad obvyklým pod 45 % |

**Export (`exportFile()`):** CSV pro český Excel se středníkem, desetinnou čárkou a BOM, čísla na 4 desetinná místa. Soubory: příspěvky období, tabulka stanice × síť, účty a report jako samostatná stránka HTML.

## 10a. Experimenty

Záložka Experimenty (`rn-exp.js`, `renderExp()`) podle zadání v8.2 má podstránky Experimenty (přehled a tabulka), Nový experiment (formulář), Detail experimentu, Knihovna poznatků, Dostupnost metrik a Pravidla testů. Ignoruje výběr stanice, sítě a období v bočním panelu: test má vlastní účet, síť, formát a distribuci a hodnotí se nad celým výřezem příspěvků (`prepared(content)`) ke dni dat. Termíny a „za 30 dní“ se počítají od dnešního data, dozrání příspěvků ode dne dat.

**Záznam:** řádek v úložišti `data/redakce/experimenty` (čtou všichni, zakládají, upravují, vyhodnocují a mažou editoři dashboardu, `user.canEdit()`). Pole: `title`, `hyp`, `account`, `platform`, `mt` (formát), `goal` (`discovery` Objevování, `attention` Pozornost, `traffic` Návštěvnost, `signup` Registrace), `dist` (`organic`, `paid`), `metric`, `den` (jmenovatel: `reach`, `views`, `organic_reach` u Facebooku, `duration`), `src` (`calc` odvozeno z archivu, `arch` sloupec archivu), `secondary` (nejvýš 2), `aLabel` (kontrola A), `bLabel` (test B), `a`, `b` (klíče příspěvků, bez duplicit, příspěvek nemůže být v obou variantách), `minN`, `due` (termín verdiktu), `owner`, `utm`, `status` (`open`, `closed`), `result` (`win`, `fail`, `neutral`), `reasonKey`, `reasonNote`, `reason` (věta z dat při verdiktu), `next` (další krok), `stats` (mediány a N variant a referenční skupiny při verdiktu), `coverage`, `created`, `closed`, `log` (audit: čas, id editora, co udělal; nejvýš 50 záznamů).

**Povolený seznam primárních metrik (`ALLOWED`, `allowedFor()`):** síť × skupina formátu × cíl. Skupiny formátu (`FGROUP`): Instagram fotka, carousel, Reels, Stories; Facebook fotka / odkaz (`photo`, `link`, `text`), carousel, Reels (všechna videa, archiv Reels a dlouhé video nerozlišuje), dlouhé video; YouTube video (`short`, `long`).

| Síť · formát | Objevování | Pozornost | Návštěvnost | Registrace |
|---|---|---|---|---|
| IG fotka, carousel | Share Rate ÷ dosah | Save Rate | nelze (bez odkazu) | nelze (bez odkazu) |
| IG Reels | Share Rate ÷ dosah, nebo ÷ zhlédnutí | Attention Rate | Link CTR | CTR + Registrace (UTM) |
| IG Stories | nelze | Completion Rate, Reply Rate | Link CTR | CTR + Registrace (UTM) |
| FB fotka / odkaz, carousel | Share Rate ÷ organický dosah | Comments / reach | CTR | CTR + Registrace (UTM) |
| FB Reels | Share Rate ÷ organický dosah, nebo ÷ zhlédnutí | Attention Rate | Link CTR | CTR + Registrace (UTM) |
| FB dlouhé video | Share Rate | 1min Hold Rate | CTR | CTR + Registrace (UTM) |
| YouTube video (mimo zadání) | nelze | Attention Rate | nelze | nelze |

Vzorce (`METRICS`): Share Rate = sdílení ÷ dosah (Facebook organický dosah), nebo ÷ zhlédnutí; Save Rate = uložení ÷ dosah; Attention Rate = průměrná doba sledování ÷ délka videa; Comments / reach; CTR a Link CTR = prokliky ÷ dosah; Completion Rate Stories = (zhlédnutí − odchody) ÷ zhlédnutí; Reply Rate = odpovědi ÷ dosah; 1min Hold = zhlédnutí 1 min ÷ zhlédnutí 3 s; CTR + Registrace = prokliky ÷ dosah a registrace z webu přes UTM. Metrika se dá vybrat, jen když ji archiv má aspoň u `COV_MIN` příspěvků formátu na síti (`coverage()`, `metricOptions()`); jinak je v nabídce zakázaná s důvodem (`naWhy()`: který vstup chybí a u kolika procent příspěvků je). Vstupy, které archiv vůbec nemá (odchody a odpovědi Stories, zhlédnutí 3 s a 1 min, registrace), dávají vždy N/A. Carousel Depth, Distribution Score, Sends, Search Traffic, retenční křivka, Saves u Facebooku ani organický ThruPlay v nabídce nejsou (tabulka `EXCLUDED` s náhradami).

**Sekundární metriky (`secondaryOptions()`):** nejvýš 2 z povoleného seznamu (Save Rate jen Instagram, Non-follower %, 3s Retention, Completion Rate, Loop Rate, Profile Visits / reach, Follows / reach, Reply Rate a Exit Rate jen Stories, Comments / reach, Avg. Watch Time); videometriky jen u Reels a videa, nabízí se jen měřitelné (`COV_MIN`) a ne primární metrika. V detailu jsou až po rozbalení.

**Formulář (`draftErr()`):** povinné jsou název, hypotéza, účet a síť, formát, cíl, primární metrika, vlastník a termín verdiktu. Kombinace bez povolené metriky se odmítne větou „Pro tuto kombinaci Meta neposkytuje měřitelnou primární metriku. Změň cíl nebo formát.“, metrika mimo seznam větou „Meta tuto metriku neposkytuje — vyber z povoleného seznamu“, metrika s N/A v archivu s důvodem. Test na Registraci vyžaduje UTM (`utm_…=`). Minimální N je aspoň `MIN_N` (Stories `MIN_N_STORY`). Termín je nejdřív den, kdy dozraje poslední vybraný příspěvek. Výběr příspěvků ukazuje jen příspěvky účtu, sítě a formátu s distribucí testu (organický test bez označených jako placené, placený jen označené); stejný příspěvek se nepřidá dvakrát. Po založení jsou účet, formát, cíl, distribuce a primární metrika zamčené, změny ostatních polí se zapisují do auditu.

**Vyhodnocení (`evalExp()`):**
- Do varianty jde vybraný příspěvek jen se stejným účtem, sítí, formátem a distribucí. Hodnotí se dozrálé (`VERDICT_AGE` dní, Stories `STORY_AGE`) se známou hodnotou metriky; N/A se nepočítá jako 0. Hodnota varianty je medián, k ní N, rozptyl min–max a IQR (lineární kvartily) a coverage (podíl dozrálých příspěvků s hodnotou).
- **Referenční skupina:** ostatní dozrálé příspěvky stejného účtu, sítě, formátu a distribuce mimo obě varianty: medián (od `REF_MIN`), N, rozptyl a období. Cíl příspěvků archiv nemá, skupina ho nebere v úvahu.
- **Stav:** Uzavřeno; Čeká na verdikt, když obě varianty mají aspoň minimální N hodnot, nic nepatří mimo srovnání a metrika je v seznamu; jinak Sbíráme data s počtem chybějících příspěvků (minimální N − hodnoty − ještě zrající) nebo datem dozrání. Výsledek otevřeného testu bez verdiktu je NEDOSTATEK DAT. Coverage pod `COV_MIN` je „slabá data“.
- **Návrh verdiktu:** d = medián B ÷ medián A − 1 (A kontrola, B test). |d| < `DIFF_MIN` NEUTRAL, d > 0 WIN, d < 0 FAIL; při mediánu A 0 a kladném B WIN. Zdůvodnění (`reasonText()`): oba mediány s N, referenční skupina a rozdíl.
- **Verdikt (`closeErr()`):** jen editor a jen při dostatku dat; při N pod minimem jde jen prodloužit sběr o `EXTEND_DAYS` dní (termín od pozdějšího z dneška a termínu). Výsledek WIN, FAIL nebo NEUTRAL (návrh je předvybraný), důvod z povoleného seznamu (`REASONS`; Save Rate jen u Instagramu; „Jiný“ s povinným textem; předvybírá se podle metriky a výsledku, při slabých datech „Nedostatek dat“) a další krok předvyplněný šablonou (`nextTemplate()`): WIN zařadit do playbooku 3× týdně s kontrolou metriky ≥ medián a review za 30 dní, FAIL stop a varianta C od data za týden, NEUTRAL prodloužit sběr nebo N 5. Neprojde text se „shadowban“, „algoritmus nás potlačil“ nebo „nechytlo“ ani další krok s nevyplněným místem v hranatých závorkách. Po verdiktu je test uzamčený (bez úprav); znovu otevřít ho jde s auditním záznamem.

**Přehled (`strip()`):** Běží, Čeká na verdikt, Vyhráno / prohráno za 30 dní (podle data verdiktu) a Test Velocity = testy založené za posledních 28 dní ÷ 4. Tabulka ukazuje u testu jen primární metriku, medián B, jeho rozdíl proti mediánu referenční skupiny a N; termín po uplynutí červeně.

**Knihovna poznatků (`learnings()`, `learnText()`):** vyhodnocené testy (WIN, FAIL, NEUTRAL) jako karty: co jsme zjistili (věta z uložených mediánů, rozdílu a N), pro jakou síť, formát a cíl to platí, důvod, další krok a platnost `LEARN_DAYS` dní od verdiktu (pak „Expirováno“). Filtr sítě a výsledku a hledání v textu. „Znovu otestovat“ předvyplní nový test (bez příspěvků, nový termín).

**Napojení:** detail příspěvku v Obsahu ukazuje odznak „Součást testu: název · kontrola A / test B“ (`badgeFor()`), klik otevře detail testu.

**Dostupnost metrik:** matice povoleného seznamu po síti, skupině formátu a cíli s dostupností v archivu (✓ a podíl příspěvků, nebo N/A s důvodem, nebo „nelze“ s vysvětlením), tabulka sekundárních metrik a tabulka vyřazených metrik s náhradami. **Pravidla testů:** statický text osmi pravidel zadání.

## 11. TrendWatcher

`rn-tw.js` nic neskóruje, jen ukazuje řádky sady `trendwatcher`. Pole `t` určuje druh řádku: `meta`, `trend`, `card`, `outlier`, `creator`, `transfer`, `source` a `discovery`. `twData()` je rozdělí a `twCells()` převede vnořené hodnoty (`coverage`, `windows`, `flags`, `countries`, `series`, `examples`, `origins`, `analysis`, `records`).

| Záložka | Souhrn nahoře | Graf | Karty |
|---|---|---|---|
| Trendy | trendů ve vzorku, se skóre, ve fázi vznikající a průlom, nejvyšší skóre vzniku | pruh fází a mapa trendů | trendy trhu a období, skórované první, pak podle skóre vzniku |
| Neobvyklá videa | počet videí a autorů, medián a maximum násobku normálu | stáří × násobek normálu | videa aspoň 2× nad normálem autora, řazení nad normálem, za hodinu, nejnovější |
| Sledovaní autoři | autorů, sítí, autorů s videem aspoň 2× nad normálem, příspěvků ve vzorku | velikost účtu × nejlepší video | autoři trhu, velikost účtu: pod 10 tisíc malý, pod 100 tisíc střední, pod 1 milion velký, jinak obří |
| Přenos mezi trhy | u Česka a Slovenska: sledovaných trendů, už ve vzorku trhu (první místní příklady a doložené šíření), zatím jen ve světě (možný přenos), medián odstupu za světem | časová osa přenosu | jen u Česka a Slovenska, rozestup prvních pozorování ve vzorku |
| Nápady pro rádia | — | — | karty trendů trhu s vyplněným konceptem |
| YouTube: objevování | — | — | nejvýš 50 položek žebříčku trhu, do skóre nevstupují |
| Zdroje a pokrytí | — | — | stav zdrojů a počet příspěvků po trzích |

Karty jsou v mřížce. Karta trendu ukazuje fázi, skóre vzniku, důvěru, autory, zrychlení (čtyři čísla jsou na šířce do 600 px ve dvou sloupcích), graf nových příspěvků a varování; první pozorování, počet příspěvků, původ, příklady a kreativní rozbor jsou pod „Příklady“. Společná upozornění (vizuální rozbor chybí, zvuk jen z metadat, ověřit práva u nápadů) jsou jednou nad kartami.

### 11.1 Grafy

| Graf | Funkce | Jak se kreslí |
|---|---|---|
| Pruh fází | `twStageCounts()`, `twStageBar()` | počty trendů vybraného trhu a období ve fázích zárodek, vznikající, průlom, mainstream, nasycený, klesající a na konci neověřeno; prázdné fáze se vynechají. Tlačítka pod pruhem filtrují karty i mapu (parametr `twst`), druhý klik filtr zruší. Fáze, která v novém výběru není, se nepoužije |
| Mapa trendů | `twMapSvg()` | x skóre vzniku 0–100, y důvěra od nejbližší desítky pod nejnižší hodnotou minus 10 (nejvýš od 50) do 100, velikost podle počtu autorů, barva podle fáze. Čárkovaná čára důvěry 50 odpovídá prahu ContentBrainu pro „sledovat“. Trend bez skóre nebo důvěry se nekreslí a počet se uvede |
| Stáří a síla videí | `twOutlierPts()`, `twScatterSvg()` | x stáří videa ve dnech 0 až délka období, y násobek normálu autora na logaritmické ose, velikost podle zhlédnutí, barva podle sítě. Čárkovaná čára je 2× normál. Logaritmická osa má popisky v hodnotách 1, 2 a 5 × 10ⁿ; když jich rozsah obsahuje méně než dvě, popíšou se okraje osy |
| Velikost účtu a nejlepší video | `twCreatorPts()`, `twScatterSvg()` | x sledující, y nejlepší video × normál, obě osy logaritmické, velikost podle příspěvků ve vzorku, barva podle sítě. Autor bez sledujících nebo bez nejlepšího videa se nekreslí a počet se uvede |
| Časová osa přenosu | `twFlow()`, `twFlowSvg()` | stejný graf jako v ContentBrainu (12.5). U světa všechny trendy s řádkem `transfer`, u Česka a Slovenska jen trendy s řádkem pro daný trh |

**Tabulky pod grafy (`twTable()`):** pod každým grafem je sbalená tabulka „Čísla v tabulce“ se stejnými hodnotami jako popisky bodů, pro čtečky obrazovky a kopírování. Mapa trendů (`twMapTable()`) má všechny trendy výběru seřazené podle skóre vzniku, i ty bez skóre nebo důvěry, které graf nekreslí; stáří a síla videí (`twOutlierTable()`) má videa v pořadí seznamu; velikost účtu (`twCreatorTable()`) všechny sledované autory, i bez sledujících; časová osa přenosu (`twFlowTable()`) první zachycení ve světě, v Česku a na Slovensku, u trhu odstup ve dnech, a „zatím ne“, kde trend ve vzorku trhu není. Chybějící hodnota je pomlčka, ne nula. Na telefonu se buňky zalamují a širší tabulka se posouvá uvnitř karty.

**Barvy fází (`TW_STAGE_COL`):** zárodek `--st-seed` #a6bcfd, vznikající `--st-emerging` #4ffffb, průlom `--accent` #ff7a1a, mainstream `--ok` #4cc38a, nasycený `--st-saturated` #fccd36, klesající `--st-declining` #c5434c, neověřeno `--st-unverified` #7c879e (dřívější šedá textu; `--muted` se zesvětlila kvůli kontrastu, fáze zůstala). Sada je ověřená pro všech 21 dvojic proti pozadí karty `--panel` #121a2b: rozdíl v OKLab ×100 je pro běžné oko aspoň 18 (hranice 15) a při simulaci protanopie, deuteranopie i tritanopie (Machado 2009, plná závažnost) aspoň 9,5 (hranice 8). Každá barva má proti pozadí kontrast aspoň 3,5 : 1. Fáze má navíc vždy i textový popisek.

Popisky bodů rozmísťuje `twLabels()`: podle priority (skóre vzniku, u bodových grafů hodnota na ose y) zkusí místo vpravo, vlevo, nad a pod bodem a popisek, který by překryl jiný bod nebo popisek, vynechá. Na mobilu je popisků méně. Najetí nebo přechod klávesnicí ukáže popisek s čísly (`twHover()`, sdílený s ContentBrainem). Klik nebo Enter na bod otevře a zvýrazní jeho kartu pod grafem. Graf si při vykreslení jen uloží svůj stav na obal (`box.twViz`). Najetí, fokus, klik a klávesy zachytí jediná sada posluchačů na úrovni dokumentu (`twListen()`), stejně jako zbytek dashboardu, protože posluchače na jednotlivých prvcích tu nespolehlivě fungují. Popisek je vidět vždy nanejvýš u jednoho grafu.

Pohledy a trh jsou v levém panelu stejně jako v Rádiích na sítích (`sideNav()`), období a řazení zůstávají nad seznamem. Stav dat v panelu ukazuje datum trendů, zda jde o modelová data, a velikost vzorku vybraného trhu.

Skóre, důvěru, fáze i poměr nad normálem počítá `trendwatcher/`. Momentum je vždy počet nových příspěvků za den; views/den je samostatná diagnostika, nikdy alternativní jednotka pro stejné pořadí. Ruční reimport opravuje výslovně vyplněná metadata, prázdnými nemaže známé údaje; změny eviduje SQLite `post_corrections`. Metriky stejného snímku zachovají nedodané známé složky. Historické pokrytí, běhy zdrojů a watchlist nečtou budoucí pozorování. Sada má teď modelová data se štítkem SYNTHETIC DEMO; ostrá databáze je prázdná, dokud redakce nevyplní tabulku `trendwatcher/examples/sber_trendu.xlsx`.

Import tabulky (`read_file()` v `radar/importer.py`) čte list podle příkazu: `import` list Příspěvky, `cards` list Karty trendů, `watchlist` list Sledovaní autoři. `rows_from_sheet()` v `radar/sablona.py` přiřadí české hlavičky k polím importu (hvězdička povinného sloupce se ignoruje) a převede hodnoty: položky nabídek na kódy (Ano → yes, Adaptace → adaptation, Formát videa → video_format), excelové datum u Zveřejněno a Ověřeno dne na den, u Zjištěno na pražský čas, desetinnou čárku u jistoty trhu na tečku. Prázdná buňka zůstane prázdná, tedy neznámá, ne nula. Chyba se hlásí s číslem řádku v Excelu, i když nad ním jsou prázdné řádky.

## 12. ContentBrain

`rn-cb.js` nic nového neměří. Skládá doporučení z výpočtů Rádií na sítích a z řádků TrendWatcheru. Pomůcky bere z `globalThis.RN`, které doplní `rn.js` na konci skriptu a `rn-viz.js` o výpočty hitu, stejného obsahu a hashtagů, a z `globalThis.RNTW`. `renderView()` pro něj spočítá `model()` s vybranou stanicí (`cbs`), bez sítě a účtu. Všechny podklady z vlastních dat proto berou celou historii stanice.

### 12.1 Podklady

| Podklad | Funkce | Co se z něj bere |
|---|---|---|
| Anatomie hitu | `hitStats(m.scoped)` | kombinace síť × typ × čas po stratifikovaném observačním screeningu, seřazené podle upraveného rozdílu |
| Témata a zabarvení | `tagStats()` nad `tagScope()` | tagy se spolehlivým poměrem šancí (interval neobsahuje 1) |
| Stejný obsah | `sameStats(m.scoped)` | spolehlivá převaha Facebooku, nebo Instagramu u stejného textu |
| Krátká videa | `cbPlace()` | medián výkonu reels a shorts po sítích z aspoň 10 hodnocených příspěvků |
| Trendy | `cbTrends()` | trendy vybraného trhu za 7 dní s kartou a přenosem |
| Souvislosti tagů | `cbTagNet()` nad `tagScope()` | dvojice hodnot tagů ve stejném příspěvku a jejich poměr šancí (`tagOdds()`) |
| Přenos, cyklus, autoři | `twFlow()` z `rn-tw.js`, `cbLife()`, `cbAuthors()` | řádky `transfer`, `trend` a `outlier` z TrendWatcheru, nic se nedopočítává |

### 12.2 Tagy (`cbTags()`)

- Vyřazené hodnoty: úmrtí, smutek, obava a rozhořčení se nedoporučují, „bez výzvy“ je jen chybějící výzva.
- Za stanici se počítá z jejích otagovaných příspěvků. Když tam žádný spolehlivý tag v daném směru není, vezme se celá skupina a karta to řekne.
- Podíl tagu = jeho běžné příspěvky ÷ všechny běžné příspěvky výběru. Běžné příspěvky ve vzorku přibližují běžnou produkci. Tag je „málo využitý“, když je jeho podíl nejvýš medián podílů tagů stejné dimenze.
- Výběr pod 500 otagovaných příspěvků je označený jako tip, pod 20 se nehodnotí.

### 12.3 Doporučení (`cbActions()`, `cbRecipe()`)

Každá karta má hlavní číslo (podíl hitů, poměr šancí, nebo kolikrát vedla síť), krátký řádek s intervalem nebo počty a pod „Proč“ celé zdůvodnění. Společné výhrady (distribuce, observační screening, retrospektivní vzorek) jsou jednou nahoře v rozbalovacím „Jak číst doporučení“. Karta z výběru pod 500 otagovaných příspěvků je označená „tip, malý vzorek“, tag se soutěží má upozornění přímo na kartě.

| Karta | Počet | Podmínka |
|---|---|---|
| Formát a čas | nejvýš 3 | kombinace ze stratifikovaného screeningu Anatomie hitu k ověření experimentem |
| Přidat téma, zabarvení, spouštěč, výzvu | nejvýš 4 | spolehlivý tag s poměrem nad 1 |
| Ubrat | nejvýš 2 | spolehlivý tag s poměrem pod 1 |
| Stejný text | nejvýš 1 | spolehlivá převaha sítě; s vybranou sítí se nepočítá |

Tag se soutěží má upozornění, že komentář bývá podmínkou účasti. **Recept** skládá nejlepší kombinaci formátu a času s nejsilnějším tagem každé dimenze, soutěže vynechává. Prvky jsou doložené každý zvlášť, kombinace jako celek ověřená není.

### 12.4 Verdikt trendu (`cbVerdict()`)

Pravidla platí v tomto pořadí, první splněné rozhoduje:

| Verdikt | Podmínka |
|---|---|
| Málo dat | trend nemá stav `scored` |
| Nechat být | fáze nasycený nebo klesající, nebo varování `jeden_autor` či `placeny_obsah` |
| Sledovat | varování `maly_vzorek`, důvěra pod 50, nebo jiná fáze než vznikající a průlom |
| Zapojit teď | karta trendu má nápad pro rádia |
| Připravit nápad | nápad chybí |

Trendy se řadí podle verdiktu a pak podle skóre vzniku. Karta použitelného trendu ukáže síť, kde mají krátká videa stanice nejvyšší medián výkonu, a čas, kdy tam mají krátká videa nejvíc hitů, pokud ho Anatomie hitu spolehlivě ukazuje.

### 12.5 Souvislosti

| Graf | Data | Jak se kreslí |
|---|---|---|
| Co se v našich příspěvcích spojuje (`cbTagNet()`, `cbTagNetSvg()`) | otagovaný vzorek výběru stanice; pod 200 příspěvky celá skupina, pod 200 ani tam se nekreslí | uzel je hodnota tématu, zabarvení, spouštěče nebo výzvy s aspoň 20 příspěvky („bez výzvy“ je chybějící hodnota a uzel nemá), hrana dvojice hodnot z různých dimenzí ve stejném příspěvku s aspoň 30 příspěvky. Uzly jsou na kruhu po dimenzích, velikost podle počtu příspěvků. Poměr šancí hrany je `tagOdds()` uvnitř účtu, sítě a typu obsahu; zelená nad 1 a červená pod 1 jen tam, kde interval neobsahuje 1, jinak šedá. Přepínač (parametr `cbn`): Spolehlivá spojení ukáže jen zelené a červené hrany, Nejčastější spojení 40 nejčastějších dvojic. Pod grafem tabulky 6 nejsilnějších dvojic nad 1 a 4 pod 1 |
| Jak trendy přecházejí mezi trhy (`twFlow()`, `twFlowSvg()` z `rn-tw.js`) | řádky `transfer` všech trhů | řádek na trend, seřazené podle nejdřívějšího výskytu. Kolečko je první výskyt ve světě, v Česku a na Slovensku na časové ose, čára vede od světa k místnímu trhu. Trh se stavem „možný přenos“ (bez místního výskytu) má čárkovanou čáru k prázdnému kolečku u data dat TrendWatcheru. Místní vznik nemá světový bod |
| Kde jsou trendy v životním cyklu (`cbLife()`, `cbLifeSvg()`) | trendy vybraného trhu za 7 dní s verdiktem | sloupec podle fáze (zárodek až klesající), výška podle skóre vzniku 0–100, velikost podle počtu autorů, barva podle verdiktu. Pásmo vznikající a průlom je „okno pro zapojení“. Když na sloupec připadá méně než 70 px (telefon), názvy fází se střídají ve dvou řádcích. Trend bez fáze (neověřeno) nebo bez skóre se nekreslí a počet se uvede |
| Kdo trendy táhne (`cbAuthors()`, `cbAuthorsSvg()`) | řádky `outlier` vybraného trhu s autorem i trendem | autoři vlevo, trendy vpravo, seřazené podle počtu neobvyklých videí; tloušťka čáry je počet videí autora v trendu. Trend s varováním `jeden_autor` je červený s vykřičníkem |

Popisek po najetí (nebo po přechodu klávesnicí) ukáže počty a poměr šancí; u sítě tagů a autorů zvýrazní hrany a sousední uzly. Grafy jsou SVG kreslené až po vložení karty, aby znaly šířku; nejmenší šířka je 280 px (TrendWatcher i ContentBrain), takže se na telefonu graf nezmenšuje. Tabulky spojení pod sítí tagů se na šířce do 600 px zalamují a interval poměru šancí je na vlastním řádku, aby nebylo potřeba posouvat do strany. Popisek a zvýraznění obstarává `twHover()` z `rn-tw.js` přes posluchače dokumentu. Klik na prvek grafu v ContentBrainu kartu neotevírá.

### 12.6 Pohledy

| Pohled | Obsah |
|---|---|
| Doporučení | Jak číst doporučení, recept jako štítky, mřížka karet z vlastních dat, nejvýš 3 trendy se Zapojit teď |
| Trendy | graf životního cyklu a trendy trhu za 7 dní seskupené podle verdiktu s počtem v nadpisu |
| Souvislosti | síť tagů, přenos mezi trhy, životní cyklus, autoři a trendy |
| Mezery a rezervy | málo využité spolehlivé tagy, často používané tagy s poměrem pod 1, trendy s Připravit nápad |
| Jak to počítá | podklady, pravidla verdiktu, souvislosti a limity |

Pohledy, stanice a trh jsou v levém panelu stejně jako v Rádiích na sítích (`sideNav()`); dole je Stav dat s datem vlastních příspěvků, datem trendů a velikostí otagovaného vzorku. Výběr trhu je jen v pohledech Trendy a Souvislosti; Doporučení a Mezery a rezervy používají naposledy vybraný trh a uvádějí ho v nadpisu. Modelová data TrendWatcheru (`meta.demo`, štítek SYNTHETIC DEMO) ukazuje ContentBrain jen v pohledech Trendy a Souvislosti, s upozorněním nahoře a štítkem na každé kartě a grafu trendů. Síť tagů je ze skutečných dat a štítek nemá. Doporučení a Mezery a rezervy modelové trendy vynechají a místo nich napíšou, že ostré trendy přijdou z tabulky redakce. Recept a karty z vlastních dat se tím nemění.

## 13. Vykreslování

- **Rozhodnutí o obsahu:** `renderView()` vybere nástroj, vezme model z `modelFor()`, nastaví hlavičku, skryje ostatní stránky přes `data-sub` a `data-page` a zavolá kresby vybraného pohledu.
- **Mezipaměť modelu (`modelFor()`):** `model()` se přepočítá jen při změně dat nebo parametrů, které čte (`MODEL_KEYS`: období, stanice, síť, účet, cíl, otevřený příspěvek, řazení účtů a příspěvků, hledání, rozdělení Vývoje a filtry Obsahu). Data se poznají podle identity polí, která vrací `dash.data`. Přepnutí pohledu, podstránky nebo metriky grafu model nepočítá, jen nastaví `m.page` a překreslí. Mezipaměť drží posledních `MODEL_MAX` modelů, takže ji sdílí i ContentBrain a report za jiné období. Kresby model nemění (ověřeno vykreslením stránek v obou pořadích); kresby, které si na model ukládají pomocná data (`hitsOf()`), je počítají jen z něj. Test hlídá, že každý parametr, který `model()` čte, je v `MODEL_KEYS`.
- **Zpět (`navTrack()`, `navGo()`):** při každém vykreslení Rádií na sítích se místo (pohled, podstránka, otevřený příspěvek, report, experiment, stanice, síť, účet, `accFrom`, období) porovná s předchozím. Když se liší, předchozí místo i s posunem stránky z doby odchodu jde do zásobníku (nejvýš `NAV_MAX`). Zachytí tak každou změnu bez ohledu na to, které tlačítko ji udělalo. Rozepsaný formulář experimentu se neukládá. Tlačítko Zpět v hlavičce se ukáže, když zásobník není prázdný; na počítači ukazuje cíl (`navLabel()`: pohled a stránka, jinak výběr nebo „předchozí období“). Návrat vezme místo ze zásobníku (dopředu se nejde), nastaví jeho parametry a po vykreslení vrátí posun stránky. Obnovení dat bez změny místa nic nepřidá.
- **Hlavička:** nadpis s tlačítkem Zpět, období, řádek o výběru, štítek účtu a filtr cíle. Bez cílů v datech se filtr cíle nevykreslí vůbec. Varování o stáří dat je na počítači věta, na mobilu krátký štítek „Data nejsou aktuální. Poslední z …“.
- **Mobil (do 900 px):** značka a výběr skupiny jsou v jednom řádku, bez podtitulu značky a bez popisků Pohledy a Stránky; Zpět ukazuje jen slovo bez cíle. Na 375 px začíná první číslo Souhrnu na 545. pixelu.
- **Dotykové cíle:** na obrazovce do 900 px a na dotykovém zařízení (`pointer: coarse`) mají přepínače, tlačítka postranního panelu, čipy TrendWatcheru, řádky Témat a zabarvení, Kam se podívat a Upozornění, buňky Anatomie hitu a Témat a zabarvení a pruh stanic ve velínu aspoň 32 px na výšku. Textové odkazy („Detail →“, „Typy obsahu →“, „Jak číst tato čísla →“, rozcestník metodiky) mají svislý vnitřní okraj 8 px se záporným vnějším okrajem, takže plocha pro prst roste bez posunu rozložení; otazník u nadpisu karty má neviditelné rozšíření na 32 × 32 px. Body Sítě hashtagů, grafů TrendWatcheru a sítě v ContentBrainu mají neviditelný zásahový kruh, na dotyk o poloměru 16 px (jinak aspoň 12).
- **Názvy na mobilu (do 600 px):** názvy příspěvků a účtů v seznamech (řádky příspěvků a účtů, Všechny příspěvky, Kam se podívat, Rozdělení výkonu) a doplněk u Typů obsahu jsou nejvýš na dva řádky místo zkrácení na jeden; v řádcích příspěvků a účtů jde hodnota pod název, když se vedle nevejde.
- **Boční panel:** `renderScope()` kreslí menu stanic, podstanic (`subTable()`) a sítí (`stationNets()`), `renderSide()` stav dat: den dat, větu o neúplném dni exportu (`partTxt()`), zdroj, datum načtení, počet příspěvků a podíl příspěvků s dosahem nebo zhlédnutími. `renderCal()` kreslí kalendář období, `subOf()` vrací platnou stránku pohledu.
- **Součet křivek:** hlavní graf velínu, malé průběhy pod ním a Vývoj · Celkem berou řadu celého výběru `m.trendAll` (součty a medián přímo z příspěvků týdne), ne součet řad stanic.
- **Grafy:** ruční SVG, Mapa příspěvků je canvas. Průběh v dlaždicích a kartách stanic (`spark()`) i hlavní graf velínu (`heroChart()`, navíc se září čáry) je čára s plochou s přechodem dolů a tečkou na posledním týdnu se známou hodnotou; změna v dlaždici je štítek se šipkou, zelený při růstu, červený při poklesu a šedý u orientační změny. Rozložení Mapy a Sítě hashtagů počítá d3. Barvy sítí jsou v `NET_COL`, stanic ve `STATION_COL` podle abecedního pořadí stanic.
- **Teplotní barvy:** `heatColor()` má střed 1× (`--mid`), azurovou nad (`--pos`, `POS_RGB`) a švestkovou pod ním (`--neg`, `NEG_RGB`), logaritmicky do 2× a 0,5×. Stejný pár kreslí pruhy hitů, stopy Témat a zabarvení a Kalendář výkonu.
- **Palety:** každá barva má jeden význam.
  - Sítě (`NET_COL`): Facebook `#3987e5`, Instagram `#d8482e`, TikTok `#199e70`, YouTube `#c08800`, X `#d55181`, Threads `#9085e9`.
  - Stanice (`STATION_COL`, podle pořadí v `m.stations`, `stCol()`): světlá paleta mimo odstíny sítí `#f0da1c`, `#ff85a2`, `#49f7d0`, `#b4c0ff` pro první 4 stanice a záložní `#9b86c1`, `#25984d`, `#a9c719`, `#feb79e` pro další. Stanice se od sítí liší i světlostí (L 0,76–0,88 proti 0,60–0,67).
  - Škála výkonu: `--pos` `#22b8cf` (nad obvyklým), `--neg` `#a04a96` (pod obvyklým), střed `--mid`.
  - Stavy (`--ok`, `--bad`, `--warn`) jen pro stav a změnu, vždy se slovem nebo šipkou.
  - Typy obsahu bez vlastní barvy (viz Sítě a stanice).
  - Ověření (simulace barvosleposti podle Machado 2009, ΔE v OKLab × 100, podklad karty `#121a2b`): 4 hlavní stanice mezi sebou nejméně 11 při každé barvosleposti a 18 při běžném vidění; od sítí Facebook, Instagram a YouTube nejméně 18 a při barvosleposti 8; póly škály mezi sebou 29 (17 při barvosleposti) a „pod obvyklým“ od Facebooku 21 (12 při barvosleposti). Kontrast barev stanic na kartě 7,6–12,8 : 1, pólů 7,3 a 3,2 : 1 (jen plochy; text v buňkách viz Kontrast textu).
- **Typografie:** velikosti písma jdou ze stupnice tokenů na `.rn`: `--fs-11`, `--fs-12`, `--fs-13`, `--fs-14` (základ textu), `--fs-16`, `--fs-20`, `--fs-24`, `--fs-32` a pro velká čísla `--fs-44` a `--fs-60`; číslo v názvu je velikost v pixelech. Nic na stránce není menší než 11 px: `small` má 85 % písma rodiče zaokrouhlených na celé pixely, nejméně 11 px. Neproporcionální písmo (`--mono`) mají štítky, kódy, nadpisy karet, záhlaví tabulek a čísla. Věty a vysvětlivky jsou v systémovém písmu bez verzálek: doplněk u sítě v Anatomii hitu („18 % hitů z 3 809 příspěvků“), živé údaje rozcestníků, nápověda odečtu ve velínu, poznámka na kartách Kam se podívat a doplňky v řádcích s pruhy (`.rn-trow`, např. Typy obsahu, Dny v týdnu). Výjimkou je mrak hashtagů, kde velikost 12–24 px kóduje počet použití. Report (`RP_CSS`) má stejnou stupnici v pixelech, protože se ukládá i jako samostatný soubor. Test „Typografie“ hlídá, že každá velikost v CSS stránky a reportu je ze stupnice.
- **Čísla:** od 10 000 zkrácený zápis, procenta na 1 desetinné místo, změny se znaménkem, neznámá hodnota jako `—`.
- **Animace:** přehrají se při změně období, výběru, metriky nebo stránky (`moSig()`). Stránka je vždy nejdřív vykreslená hotová. Bez knihovny, při omezeném pohybu a na skryté stránce zůstává statická.
- **Parametry:** výběr je ve sdílených parametrech dashboardu, seznam je v `params()`. Patří k nim i `accFrom` (paměť výběru účtu, viz 4) a `hgr` (mapa Času publikace po hodinách, nebo po 3 hodinách) a `tps` (záložka Nejlepších příspěvků: `best`, `worst`, `rise`). Metrika velínu, konzole stanic a Vývoje je jeden parametr `vmet`, pohled Vývoje je `split` (`total`, `stations`, `nets`; výchozí `total`). Kotva stránky Jak číst čísla je `term` (viz 5b). Stránky zrušené sloučením převádí `params()` přes `MOVED` na stránku, kam se obsah přesunul (Analytika · Nejlepší časy → Přehled · Čas publikace, Přehled · Všechny příspěvky → Obsah · Příspěvky, Analytika · Sítě → Analytika · Souhrn podle sítí), takže uložené parametry ani starý odkaz nevedou na prázdnou stránku. Při první změně parametrů (`setP()`) se stará adresa přepíše na novou, aby další klik nevedl zpět na zrušenou stránku.
- **Přístupnost:** každý bod grafu, který jde fokusovat klávesnicí (TrendWatcher, ContentBrain, Síť hashtagů), má roli a popis pro čtečky obrazovky (`twAria()`). Popis je text popisku bodu bez značek HTML (`tipText()`). Body, které vedou na kartu pod grafem, mají roli tlačítka a popis končí „Přejít na kartu níže“; Enter nebo mezerník kartu zvýrazní a posune se na ni. Ostatní body mají roli obrázku. Fokus je vidět jako obrys bodu.
- **Vzhled HUD:** celý projekt (dashboard, TrendWatcher, ContentBrain, Reporty, Experimenty) má vzhled velínu. Karty, dlaždice, karty stanic, karty TrendWatcheru, šablony reportů a karty rozcestníků mají rohové zaměřovače (při najetí jasnější) a jemnou mřížku v pozadí. Nadpisy karet jsou neproporcionálním písmem s kódem 01, 02… podle pořadí viditelných karet na stránce (čítač CSS, skryté karty se nepočítají); kód jen pojmenovává kartu. Záhlaví tabulek, přepínače, popisky dlaždic a bočního panelu jsou ve stejném stylu. Grafy mají vzhled hlavního grafu velínu: čáry, sloupce, výseče, body a radar září ve vlastní barvě (SVG filtry `rn-glow` a `rn-glow-s` v kořeni stránky), mřížka a osy radaru jsou přerušované azurové, popisky os azurově tlumené, plochy pod čarami v grafu Vývoj po týdnech mají přechod dolů, kurzor odečtu je přerušovaný a popisek bodu (`.rn-tip`) má azurový rámeček se září; vybrané období v grafu Vývoj je azurový pás s čárkovanými okraji, poslední body řad pulzují a odečet týdne v tomto grafu ukazuje panel řad místo popisku. Stránky velínu sdílejí stejné prvky: kódy (S1, P1, A1… i pořadí 01, 02…) mají tvar koncovky LCARS zaoblené vlevo; vodorovné pruhy hodnot (řádky Sítí a stanic, Typů obsahu a panelu řad ve Vývoji, podíl přes horní okraj karet stanic) jsou světelné meče s bílým jádrem a září v barvě položky na podkladu se stupnicí po 10 %; pruhy rozložení mají zaoblený levý konec; lišty konzolí (Stanice ve skupině, Vývoj) mají vlevo azurovou koncovku. Stránky Účty a stanice mají řádky seznamů, Žebříčku účtů a Rozdělení výkonu s koncovkou pořadí 01, 02… v barvě stanice (u seznamů čítač CSS, u Žebříčku a Rozdělení atribut `data-rank`, protože řádky Žebříčku se přesouvají animací); jejich pruhy jsou světelné meče. Stejné prvky má celý projekt: každý seznam příspěvků nebo účtů (`.rn-pmrow`, například Anatomie hitu, Témata a zabarvení, Stejný obsah, Kalendář výkonu) má koncovku s pořadím v barvě stanice, u příspěvků v barvě sítě; pruhy hodnot v řádcích (Dny v týdnu v Čase publikace, Kde se diskutuje, Anatomie hitu, dokoukanost videí, pruh v tabulce Stanice a účty) a pásma v Tématech a zabarvení jsou světelné meče; buňky heatmap, upozornění, řádky obsahu, doporučené časy, postřehy Co se stalo, pravidla testů a tlačítka mají tvar koncovky LCARS; tabulky mají v záhlaví azurovou koncovku a řádek při najetí azurově podsvícený; pořadí ve Všech příspěvcích je koncovka. Vzhled nic nepočítá ani nemění data.
- **Kontrast textu:** text má proti svému podkladu aspoň 4,5 : 1 (WCAG AA), výjimky jsou ve Známých limitech. Test „Kontrast“ to hlídá.
  - Tlumený text `--muted` #8792a8: 5,55 : 1 na `--panel`, 4,96 na zvýrazněném `--raised` (najetí, řádky Obsahu), aspoň 4,78 na tónovaných kartách Upozornění. Od `--fg2` se liší poměrem 1,39.
  - Červený text je vždy `--bad-text` #ec6166 (5,35 : 1 na `--panel`, 4,78 na `--raised`): poklesy (`.rn-down`, štítky a stavy „down“, negativní tón tagu), nadpis a ikona karty Slabší výkon v Upozorněních (`.rn-al-down`) a šipka poklesu v postřezích. `--bad` #e5484d zůstává pro čáry, výplně a značky; odznak počtu upozornění má na `--bad` tmavý text (4,78).
  - Kódy karet (`.rn-v-code`) mají podklad z 90 % barvy kontextu (`--code`, výchozí `--cyan`, v hlavní kartě velínu barva stavu `--st`) smíchané s `--panel` a tmavý text: aspoň 4,9 : 1. Štítek „Data k …“ ve velínu má `--info` z 85 % (5,2), štítky nadpisů (Kam se podívat, Stojí za pozornost) `--cyan` z 75 % (5,0) s tmavým textem.
  - Štítky pořadí v řádcích Sítí a stanic (`.rn-mr-r`): účty vybrané stanice mají štítek v plné barvě stanice (`--cr`), tlumí se jen pruhy a díly rozložení; Ostatní má na průsvitné šedé světlý text (`--ci`).
  - Buňky škály s číslem (Anatomie hitu, Témata a zabarvení, Čas publikace po 3 hodinách) mají text z `heatInk()`: tmavý (`--bg`), nebo světlý (`--fg`) podle toho, co má na barvě buňky (`heatRgb()`) vyšší kontrast. Oba konce škály mají 4,5 : 1 a víc.
  - Doplněk v dlaždicích Struktury skupiny je `--fg` (na dlaždici v barvě stanice).

## 14. Známé limity

- **Historie metadat TrendWatcheru:** audit oprav neznamená automatickou rekonstrukci všech tehdejších metadat; přepočet používá aktuální opravený popis. Časové filtry omezují dostupné příspěvky, snímky a běhy, nikoli všechny historické změny redakčních karet.
- **Čísla jsou k datu měření:** příspěvky jsou změřené k různým dnům a nejnovější ještě sbírají interakce, proto jsou poslední dny období slabší. Změny proto vynechávají posledních `MIN_AGE` dnů, ale ani pak nejsou příspěvky obou období stejně staré (aktuální 2–7 dní, předchozí 9–14 dní u 7denního období); tabulka účtů a upozornění srovnávají všechny příspěvky.
- **Neúplný den exportu se pozná jen podle počtu příspěvků.** Export pozdě večer nechá den v období, i když chybí jeho konec, a den s výjimečně malým počtem příspěvků (svátek, výpadek) by se vzal za neúplný. Archiv čas exportu neuvádí.
- **Malý vzorek je jeden práh (`MIN_CMP` = 30) pro všechno:** u 7denního období má většina jednotlivých účtů méně příspěvků, takže jejich změny v tabulce účtů bývají bez barvy.
- **Zhlédnutí YouTube** jsou celková za život videa, ne za období.
- **Facebook** v archivu nemá dosah a neodliší reels od běžných videí. Dosah přinese jen volitelný sloupec „Dosah“ v listu Facebook (import ho čte, záporná nebo nečíselná hodnota zůstane N/A); s ním dostanou příspěvky, dvojice stanice × síť i účty Facebooku míru interakce na dosah. Dosah z exportu stránky může zahrnovat placený zásah, pokud distribuce není známá.
- **Dokoukanost** má jen YouTube. Hodnoty přes 100 % (až 1 037 %) čekají na vyjasnění zdroje, stránka je zatím neupravuje.
- **Křivka retence videa** v datech není u žádné sítě. Detail videa ukazuje jen model z agregovaných čísel: zachová průměrnou dobu sledování (a u Instagramu míru přeskočení), ale tvar je předpoklad, takže neukáže místa, kde diváci odcházejí. Míra přeskočení není přesně podíl diváků ve 3. sekundě. Průměrná doba sledování u Facebooku a Instagramu může zahrnovat opakované přehrání. Měřenou křivku YouTube dodá až YouTube Analytics API s přihlášením vlastníka kanálu; Instagram a Meta Business Suite ji ukazují jen v aplikaci. Facebook potřebuje sloupec „Délka (s)“, Instagram sloupce „Délka (s)“, „Průměrná doba sledování (s)“ a „Míra přeskočení (%)“; archiv je zatím nemá. Lze je doplnit ručně přes doplňkovou tabulku (`pipeline/doplnky.py`, import s `--doplnky`), která vypíše videa z výřezu; hodnota z archivu má vždy přednost.
- **Náhledy** má zatím jen YouTube (veřejný obrázek videa). Facebook a Instagram je dostanou jen ze sloupce „Náhled“ v archivu nebo v doplňkové tabulce; odkazy na obrázky z Meta často po čase přestanou fungovat, proto je pipeline stahuje hned. Když sada náhledů přeroste `nahledyMaxKB`, vypadnou nejstarší a jejich karty to řeknou; s náhledy u všech videí a příspěvků tří sítí se do limitu nevejde celý výřez.
- **Sledující** jsou jediný snímek bez historie, jen za stanici a síť.
- **Zhlédnutí ve velínu** sčítají jen příspěvky se známými zhlédnutími; podíl stanic na zhlédnutích proto může zvýhodnit stanice se sítěmi, které zhlédnutí měří (YouTube jsou navíc za celý život videa).
- **Cíle příspěvků** dodá jen sloupec „Cíl“ v archivu nebo štítek v textu; skutečný archiv zatím nemá ani jedno, takže filtr cíle se nezobrazí. I s cíli se hodnotí stejnými interakcemi jako ostatní příspěvky, protože hlavní výsledky cílů (dosah mimo sledující, doba sledování, vracející se diváci) archiv nemá.
- **Cílové skupiny stanic** v datech nejsou, proto dashboard rozdíly mezi stanicemi nevysvětluje.
- **Tagy** ukazují souvislost, ne příčinu. U soutěží může interakce zvyšovat i to, že komentář bývá podmínkou účasti.
- **Dvě kola tagování se úplně neshodují.** Na 40 kontrolních příspěvcích z prvního kola, vložených naslepo do druhého, se shodlo téma u 38, zabarvení u 36, spouštěč u 35, výzva u 33 a všechny čtyři tagy u 23 (první kolo proti své kontrole: 38 ze 40). Druhé kolo četlo delší úsek textu a dávalo častěji výzvu „otázka“ (35 % proti 20 %) a víc „každodenní život“ a „humor“. Hity a běžné příspěvky jsou v každém kole tagované stejně, takže rozdíl hitů proti běžným tím zkreslený není, ale sloučený vzorek má víc šumu.
- **ContentBrain** porovnává trendy s vlastními daty jen přes krátká videa, protože trendy jsou kreativní postupy bez tématu. Výkon krátkých videí je proti ostatním příspěvkům účtu na téže síti, ne počet diváků.
- **Souvislosti v ContentBrainu:** síť tagů stojí na vzorku, kde je polovina hitů, takže počty hitů u dvojic neodpovídají běžné produkci; spolehlivost ukazuje jen poměr šancí. Dvojice tagů nejsou kombinace ověřené experimentem. Grafy přenosu, cyklu a autorů mají zatím jen modelová data TrendWatcheru; s ostrými daty z ručního vzorku ukážou jen to, co redakce zachytila. Barvy dimenzí sítě nebyly ověřené nástrojem na barvoslepost, rozlišení proto nese i popisek a pořadí na kruhu.
- **Grafy TrendWatcheru** ukazují jen ruční vzorek. Body na mapě trendů a v bodových grafech nejsou celý trh. Logaritmické osy zkreslují vzdálenosti u malých hodnot. Barvy fází jsou ověřené jen výpočtem (simulace barvosleposti a kontrast), ne testem s lidmi.
- **Účty z různých sítí** se ve Struktuře skupiny sčítají přímo, i když interakce na sítích nejsou stejně hodnotné.
- **Experimenty** srovnávají mediány, není to statistický test; při 3 příspěvcích na variantu rozhoduje i náhoda (téma, den, zpráva dne). Varianty nejsou náhodně přidělené, redakce je vybírá z už zveřejněných příspěvků. Z povoleného seznamu archiv rádií pokrývá jen Share Rate a Save Rate u fotky a carouselu Instagramu, Share Rate ÷ dosah i ÷ zhlédnutí u Reels Instagramu a Attention Rate u YouTube. Facebook v archivu nemá dosah ani délku videa a sdílení má jen u 45–54 % příspěvků, takže test na Facebooku zatím založit nejde; Reels Instagramu nemají dobu sledování, prokliky ani registrace, Stories v archivu nejsou. Distribuci archiv nemá, organický test vylučuje jen příspěvky označené jako placené a placený test nemá z čeho vybírat. Facebook podle zadání počítá s organickým dosahem; archiv organický a placený dosah nerozlišuje. YouTube zadání nepokrývá, Attention Rate je u něj rozšíření dashboardu. Cíl testu se k příspěvkům nepřiřazuje, referenční skupina je bez ohledu na cíl. Jména v auditu se ukážou jen tam, kde je prostředí claude.ai vrátí.
- **Rozjíždí se roste s počtem účtů.** Práh 3× za poslední 3 dny je stejný pro každý účet, takže ve skupině s mnoha účty ho překročí hodně příspěvků (v exportu z 3. 11. jich je 80). Stejné číslo je v Upozorněních, na odznaku a v rozcestníku Kam se podívat.
- **Zpět je jen uvnitř stránky.** Historie míst je v paměti otevřené stránky: zmizí po obnovení stránky a tlačítko Zpět prohlížeče ani gesto zpět na telefonu ji nepoužívají, protože stránka běží v rámu claude.ai a do historie prohlížeče nezapisuje. Ve sdílených parametrech živého dashboardu by se do historie dostala i změna, kterou udělá jiný divák.
- **Unikátní dosah účtu** je jen to, co redakce opíše z přehledů sítí za konkrétní období. Ukáže se jen při přesné shodě období; období 7, 28 a 56 dní končí posledním celým dnem dat, takže zadané období musí končit stejným dnem. Za skupinu a stanici se nepočítá, protože by se lidé sledující víc účtů počítali víckrát.
- **Barvy od páté stanice.** Ověřené jsou 4 hlavní barvy stanic. Pátá a další stanice dostanou záložní barvy, které jsou si se sítěmi a navzájem podobnější (při barvosleposti ΔE od 6); dnešní data mají 4 stanice.
- **Popisky SVG grafů na mobilu.** Grafy v SVG se na úzké obrazovce zmenšují i s popisky. Na 375 px mají popisky os ve Vývoji, Vývoji pořadí, Skladbě interakcí a Komentářích v čase zhruba 10,5 px místo 11 px.
- **Malé cíle, které zůstaly.** Na 375 px jsou menší než 32 px: buňky Anatomie hitu (29 px na šířku, víc sloupců se nevejde), malé dlaždice Struktury skupiny (velikost je údaj), body grafů Přenosu v TrendWatcheru a Souvislostí v ContentBrainu (12–19 px, čísla jsou i v tabulce). Jména účtů v Žebříčku účtů zůstávají zkrácená na jeden řádek, protože řádky mají kvůli animaci pevnou výšku.
- **Kontrast pod 4,5 : 1, který zůstal.** Štítky v barvě Instagramu (#d8482e: pořadí, zkratka IG) mají s tmavým textem 4,36 : 1; zesvětlení by zhoršilo rozlišení Instagramu a YouTube při deuteranopii (ΔE 6,5 → 5,4). Buňky škály kolem 1,4–1,6× leží uprostřed mezi tmavým a světlým textem a mají nejvýš 4,0–4,5 : 1.

## 15. Kontrola

Regresní testy jsou v `dashboard/tests/`, spouští je `python3 dashboard/tests/run_calc_tests.py`. Volají přímo výpočty i vykreslení nad ukázkovými daty z `dashboard/ukazkova-data/`: sady `content`, `accounts`, `sources` a `runs` čtou výpočty, `competitors` a `weekly` jen kontrola schématu v `tests/test_pipeline.py`. Modelové příspěvky a zdroje vyrábí `gen_v2.py`. Lokální náhled `dashboard/nahled.py` dává data ve stejném tvaru jako runtime.
