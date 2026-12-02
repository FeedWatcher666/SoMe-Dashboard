# Katalog funkcí: co dashboard umí, z čeho to počítá a co je potřeba napojit

Tento dokument popisuje každou funkci všech nástrojů dashboardu „Rádia na sítích“:
- Rádia na sítích a jejich pohledy Přehled, Analytika, Listening, Obsah, Reporty a Experimenty;
- TrendWatcher;
- ContentBrain.

U každé funkce uvádí čtyři věci:
- co ukazuje;
- z čeho se skládá a jak se počítá;
- odkud bere data;
- jestli funguje s dnešními daty, a pokud ne, co je potřeba napojit nebo doplnit.

Přesné vzorce, prahy a názvy funkcí v kódu jsou v [LOGIKA.md](LOGIKA.md). Provoz, soubory a agenti jsou v [README.md](README.md). Tento katalog popisuje aktuální stav a mění se s každou schválenou změnou funkce nebo napojení.

**Stav funkce:**
- ✅ **Funguje:** počítá se ze skutečných dat, která dashboard dnes má.
- ◐ **Částečně:** funguje jen pro některé sítě nebo formáty; chybějící část je popsaná.
- ⏳ **Čeká:** bez napojení nebo doplnění dat ukazuje „Čeká na data“, N/A, nebo se vůbec nezobrazí.
- 🧪 **Model:** ukazuje model nebo modelová data a je tak označená.

## Obsah

1. [Zdroje dat](#1-zdroje-dat)
2. [Společné stavební kameny](#2-společné-stavební-kameny)
3. [Rádia na sítích: Přehled](#3-rádia-na-sítích-přehled)
4. [Rádia na sítích: Analytika](#4-rádia-na-sítích-analytika)
5. [Rádia na sítích: Listening](#5-rádia-na-sítích-listening)
6. [Rádia na sítích: Obsah](#6-rádia-na-sítích-obsah)
7. [Rádia na sítích: Reporty a export](#7-rádia-na-sítích-reporty-a-export)
8. [Rádia na sítích: Experimenty](#8-rádia-na-sítích-experimenty)
9. [TrendWatcher](#9-trendwatcher)
10. [ContentBrain](#10-contentbrain)
11. [Ovládání a společné prvky](#11-ovládání-a-společné-prvky)
12. [Co napojit a co to odemkne](#12-co-napojit-a-co-to-odemkne)

## 1. Zdroje dat

Rádia nemají přístup k API Mety ani k Ayrshare. Vlastní data proto pocházejí z exportovaného archivu příspěvků (xlsx) a z YouTube, trendy z ruční tabulky redakce. Kód napojení na Ayrshare a Metu v repozitáři zůstal z dřívějška a provoz s ním nepočítá.

### 1.1 Archiv příspěvků (xlsx)

Hlavní zdroj. Import `pipeline/import_archiv.py` přečte listy Facebook, Instagram a YouTube, převod `pipeline/normalize.py` z nich udělá datové sady. Do dashboardu jde výřez: příspěvky za posledních 120 dní. Poslední nahraný archiv je z 3. 11. 2026 (4 stanice: Hitrádio, Rádio Blaník, Fajn rádio, Rock radio). Dashboard je jen tak čerstvý jako poslední export.

| List | Sloupce, které import čte | Co z nich vzniká |
|---|---|---|
| Facebook | Stanice, Stránka, Publikováno, Typ obsahu, Odkaz, Text (prvních 300 znaků), Reakce celkem, Komentáře, Sdílení, Prokliky, Zhlédnutí videa (za život), Čas sledování (s), Měřeno k | příspěvek: stanice, účet, čas, typ (fotka, odkaz, text, video jako reel), reakce, komentáře, sdílení, prokliky, zhlédnutí videí, průměrná doba sledování |
| Instagram | Stanice, Účet, Publikováno, Typ média, Odkaz, Text, To se mi líbí, Komentáře, Uložení, Sdílení, Dosah, Zhlédnutí, Sledujících účtu, Měřeno k | příspěvek: typ (fotka, carousel, reel), lajky, komentáře, uložení, sdílení, dosah, zhlédnutí; sledující účtu |
| YouTube | Stanice, Kanál, Publikováno, Typ obsahu, Odkaz, Název videa, Zhlédnutí celkem (za život videa), To se mi líbí celkem, Komentáře celkem, Délka (s), Minuty sledování, Dokoukanost (%), Statistiky k | video: typ (short, dlouhé), zhlédnutí, lajky, komentáře, délka, průměrná doba sledování, dokoukanost, veřejný náhled |

**Volitelné sloupce, které import umí číst, ale archiv je zatím nemá:**

| Sloupec | List | Co odemkne |
|---|---|---|
| Dosah | Facebook | míra interakce na dosah u Facebooku, poměry na dosah v detailu, experimenty na Facebooku |
| Placená podpora nebo Distribuce | kterýkoli | ověřená organika: měřítko obvyklého bez placených příspěvků, organické a placené experimenty |
| Cíl | kterýkoli | filtr cíle a měřítko obvyklého podle cíle |
| Délka (s) | Facebook, Instagram | modelovaná retence videí |
| Průměrná doba sledování (s), Míra přeskočení (%) | Instagram | modelovaná retence reelů, Attention Rate v experimentech |
| Náhled | Facebook, Instagram | obrázek v kartě příspěvku |
| list Dosah účtů | samostatný list | unikátní dosah účtu za období |

Volitelné sloupce jde doplnit i ručně přes doplňkovou tabulku (`pipeline/doplnky.py`), kterou import páruje podle odkazu. Hodnota z archivu má vždy přednost.

### 1.2 YouTube

YouTube je v archivu (list YouTube). Přímé napojení přes `youtube-napojeni/` čeká na `YOUTUBE_API_KEY` a seznam kanálů v `youtube-napojeni/config.json`. Klíč přinese:
- průběžná data vlastních kanálů;
- komentáře pod vlastními videi, tedy jediný zdroj textů komentářů pro sentiment;
- konkurenci na YouTube;
- objevování v TrendWatcheru.

### 1.3 Ruční sady

- **`tagy`:** ruční snímek 3 002 příspěvků z archivu 3. 11. 2026. Polovina jsou hity, polovina běžné příspěvky. Claude jim naslepo, bez znalosti výkonu, dal téma, zabarvení, spouštěč a výzvu. Denní běh sadu nemění.
- **`trendwatcher`:** export radaru trendů z `trendwatcher/`. Dnes obsahuje modelová data se štítkem SYNTHETIC DEMO. Ostrá data přijdou, až redakce vyplní tabulku `trendwatcher/examples/sber_trendu.xlsx`.
- **`experimenty`:** úložiště `data/redakce/experimenty`, do kterého zapisují editoři přímo ve stránce.
- **`nahledy`:** zmenšené obrázky příspěvků. Připraví je `pipeline/nahledy.py` z odkazů v archivu.

### 1.4 Datové sady, které stránka čte

`content` (příspěvky), `accounts` (účty a sledující), `sources` (zdroje do hlavičky), `runs` (datum načtení), `tagy`, `trendwatcher`, `nahledy`, `experimenty`. Sady `weekly`, `competitors` a `sentiment` v úložišti zůstaly z dřívější verze a stránka je nečte.

## 2. Společné stavební kameny

Tyto výpočty používá většina funkcí. Je dobré je znát dřív, než se čte zbytek.

| Pojem | Jak se počítá | Data |
|---|---|---|
| **Interakce příspěvku** | reakce nebo lajky + komentáře + sdílení + uložení; neznámá složka se bere jako 0, a když neznáme žádnou, je to N/A | archiv: Reakce celkem / To se mi líbí, Komentáře, Sdílení, Uložení |
| **Běžný příspěvek** | medián interakcí na příspěvek ve výběru | interakce |
| **Míra interakce** | součet interakcí ÷ součet dosahu (jen příspěvky se známým dosahem); bez dosahu ÷ zhlédnutí. Tabulky mají zvlášť sloupec Míra z dosahu a Míra ze zhlédnutí, aby se nesrovnávaly různé jmenovatele | dosah má jen Instagram, zhlédnutí videa a YouTube |
| **Obvyklý příspěvek účtu** | medián interakcí příspěvků stejného účtu na stejné síti (a se stejným cílem, je-li známý) za celý výřez, bez prokazatelně placených; vzniká od 10 příspěvků | celý výřez 120 dní |
| **Výkon proti obvyklému** | interakce příspěvku ÷ obvyklý příspěvek účtu; 1× je běžná úroveň | z předchozích dvou |
| **Hodnocený příspěvek** | starší než 2 dny a s výkonem proti obvyklému; mladší „zatím sbírá“ | datum publikace a den dat |
| **Nad obvyklým** | podíl hodnocených příspěvků s výkonem aspoň 1× (běžně kolem 50 %) | výkon |
| **Hit** | výkon aspoň 3× a zároveň aspoň 20 interakcí | výkon a interakce |
| **Den dat** | nejnovější den publikace v datech, ne dnešek | archiv |
| **Neúplný den exportu** | když má den dat méně než polovinu obvyklého počtu příspěvků (medián předchozích 7 dní), je to jen začátek dne, kdy vznikl export. Do období se nepočítá a období končí posledním celým dnem; stav dat, řádek pod nadpisem a kalendář to napíšou | archiv |
| **Období a srovnání** | 7, 28 nebo 56 dní do posledního celého dne, kalendářní měsíc nebo rozsah z kalendáře; srovnává se se stejně dlouhým úsekem těsně předtím; srovnání jen když data pokrývají celé předchozí období | den dat |
| **Zralé dny** | když období končí méně než 2 dny před dnem dat, změny vynechají poslední dny v obou obdobích, protože nové příspěvky ještě sbírají | den dat |
| **Malý vzorek** | změna za období kratší než 7 dní, z méně než 30 příspěvků nebo u podílu nad obvyklým z méně než 100 hodnocených je bez barvy a „orientačně“. Totéž platí pro změny v tabulkách (medián, míra, interakce sítě) s poznámkou pod tabulkou. Vítěz a postřeh (nejsilnější síť, největší posun, nejlepší typ obsahu) potřebují aspoň 30 hodnocených příspěvků | počty |

**Platí všude:** chybějící údaj je N/A, ne 0. Distribuce (placená/organická) v archivu chybí, proto stránka u hlavních čísel píše, že organika není ověřená a výkon může zahrnovat placenou podporu. **Co napojit:** sloupec „Placená podpora“ nebo „Distribuce“ v archivu.

**Barvy:** každá barva má jeden význam. Sítě mají své barvy (Facebook modrá, Instagram červená, YouTube zlatá…), stanice vlastní světlou paletu (žlutá, růžová, mátová, levandulová), škála výkonu je švestková (pod obvyklým) – šedá – azurová (nad obvyklým) a stavy (zelená, červená, žlutá) jsou vždy se slovem nebo šipkou. Typy obsahu barvu nemají. Palety jsou ověřené na barvoslepost. Text má proti podkladu kontrast aspoň 4,5 : 1 (výjimky: štítky v barvě Instagramu a buňky škály kolem 1,5×); čísla v buňkách škály jsou tmavá nebo světlá podle barvy buňky.

**Mobil:** přepínače, tlačítka a odkazy mají na dotyk aspoň 32 px; názvy příspěvků a účtů jsou na dva řádky místo zkrácení.

**Písmo:** jedna stupnice velikostí, nejmenší text má 11 px. Štítky, kódy a čísla jsou neproporcionálním písmem, věty a vysvětlivky běžným písmem bez verzálek.

**Jak číst čísla:** jedna stránka pro celý dashboard, v bočním panelu na konci u každého pohledu. Pojmy jsou v oddílech Výkon a srovnání, Příspěvky a účty, Listening a Reporty, s rozcestníkem nahoře a seznamem Co v datech chybí na konci; Placené a organické ukazuje počty z aktuálního výběru. Otazník u nadpisu karty a odkaz „Jak číst tato čísla“ pod velínem otevřou stránku přímo na pojmu, který karta používá.

## 3. Rádia na sítích: Přehled

Přehled odpovídá na otázku „jak se nám daří“. Stránky jsou v pěti skupinách: Základ, Účty a stanice, Co funguje, Hlídání a Data. Filtry stanice, sítě, účtu a období platí, pokud není uvedeno jinak.

### Souhrn

- **Ukazuje:** velín s hlavními čísly a rozcestník „Kam se podívat“.
- **Skládá se:**
  - ovládací lišta s přepínačem metriky Interakce / Zhlédnutí / Příspěvky a dnem posledních dat; metrika řídí velké číslo, graf i stanice;
  - hlavní karta: zvolená metrika se změnou proti minulému období, stav období (Lepší, Horší, Smíšené, nebo Málo dat na srovnání), nejsilnější síť a graf zvolené metriky po týdnech za 16 týdnů se stupnicí, linkou běžného týdne (medián), body týdnů, vyznačeným vybraným obdobím, zaměřovačem na nejvyšším týdnu a odečtem týdne myší, klepnutím nebo šipkami (včetně rozdílu proti běžnému týdnu);
  - pod grafem odkaz „Rozšířený graf ve Vývoji“ (stejná řada s rozpadem na stanice a sítě a výběrem období tažením), zbylé dvě metriky s malým průběhem (klik je přepne do grafu) a Běžný příspěvek, každé se změnou;
  - ciferník Nad obvyklým se změnou v procentních bodech a značkou běžné úrovně 50 %;
  - ciferník Aktivní účty (účty s aspoň 1 příspěvkem ÷ účty ve výběru);
  - Sledující;
  - pruh rozložení zvolené metriky mezi stanice (klik otevře sken);
  - pás stanic (u vybrané stanice podstanic) s pořadím S1–S4 podle zvolené metriky, podílem číslem i pruhem, změnou a průběhem; najetí ukáže průběh stanice v hlavním grafu, kurzor odečtu je synchronní ve všech grafech velínu; klik rozbalí sken stanice (sítě, výkon, účty, nejlepší příspěvek) s tlačítkem pro přepnutí dashboardu na stanici;
  - karty „Kam se podívat“ (K1–K4, dva sloupce): počet upozornění s první položkou každého druhu (klik otevře Upozornění na jeho kartě), nejlepší příspěvek s textem, odkazem na detail a 2. a 3. místem, co dělá hity se srovnáním proti běžné úrovni sítě, grafem podílu hitů po časových oknech a přepínačem až tří kombinací, formáty s nejsilnějším typem obsahu a pořadím typů;
  - mapa podstránek s kódy skupin a stránek, živým údajem (u Přehledu i sítě, mapa, hity, struktura, kalendář, postřehy a tabulka) a hledáním (klávesa /);
  - pod velínem odkaz „Jak číst tato čísla“ na pojem Stav období na stránce Jak číst čísla (tam jsou i počty placených a organických příspěvků).
- **Data:** příspěvky z archivu; sledující ze sady `accounts`.
- **Stav:** ✅. Sledující ◐: jen Instagram a jen jeden snímek z 3. 11., takže bez změny a průběhu. Facebook a YouTube sledující v archivu nemají. **Co napojit:** pravidelný export archivu, ze kterého vzniká historie sledujících v `data/historie/sledujici.csv`.

### Stanice ve skupině

- **Ukazuje:** konzoli stanic ve vzhledu velínu: lištu s přepínačem metriky (interakce, zhlédnutí, příspěvky), pruh rozložení a karty stanic vedle sebe.
- **Skládá se:** za každou stanici:
  - kód S1… v pořadí podle zvolené metriky, podíl na jejím součtu a hodnota se změnou;
  - 16týdenní průběh zvolené metriky s odečtem týdne, který se ukáže ve všech kartách naráz;
  - stupnice Nad obvyklým z dílků a aktivní a ztichlé účty jako tečky;
  - srovnávací řádky ostatních metrik a běžného příspěvku: najetí zvýrazní stejný řádek ve všech kartách s pořadím;
  - nejsilnější síť: nejvyšší medián výkonu z aspoň 30 hodnocených příspěvků;
  - nejlepší příspěvek.
  
  U vybrané stanice to samé za podstanice (kódy P1…).
- **Počítá se:** se filtrem sítě, ale bez výběru stanice, aby šly stanice srovnat.
- **Data:** příspěvky z archivu.
- **Stav:** ✅.

### Vývoj

- **Ukazuje:** rozšířený hlavní graf Souhrnu, 16 týdnů. Pohled **Celkem** (výchozí) je stejná řada jako hlavní graf velínu, **Stanice** a **Sítě** ji rozloží na řady (s vybranou stanicí jen Celkem a Sítě).
- **Metriky:** interakce, zhlédnutí, příspěvky nebo medián na příspěvek. Metrika je společná s velínem a konzolí stanic; medián má jen Vývoj, velín pak ukáže interakce. Popisky ukazují špičky. Tažením přes týdny se vybere období.
- **Konzole vývoje:** lišta s datem odečteného týdne, body na čarách při odečtu a panel řad pod grafem: kód, pořadí, hodnota, pruh, podíl a změna proti předchozímu týdnu pro odečtený týden (jinak poslední), živě přeřazený. Týden, který ještě roste, změnu interakcí neukazuje. Najetí zvýrazní řadu, klik ji připne.
- **Počítá se:** týden je 7 dní dozadu ode dne dat.
- **Data:** příspěvky z archivu.
- **Stav:** ✅. Zhlédnutí jsou ◐: Instagram, videa Facebooku a YouTube (u YouTube celkem za život videa).

### Sítě a stanice

- **Ukazuje:**
  - sítě seřazené podle podílu příspěvků nad obvyklým: pruh 0–100 % s čárkovanou ryskou na 50 %, číslo, „nad běžnou“ / „pod běžnou“ a počet příspěvků; síť s méně než 30 hodnocenými je až za ostatními, bez barvy a s poznámkou „malý vzorek, orientačně“;
  - podíl stanic nebo účtů na interakcích: tenký pruh rozložení a řádky s pořadím a pruhy v barvách stanic; účty vybrané stanice v barvě stanice, slabší tlumeněji;
  - mix obsahu: podíl typů na počtu příspěvků stejnými řádky v neutrálních odstínech (typ obsahu nemá vlastní barvu, nese ho popisek); pod ním odkaz na Typy obsahu (podíl a medián po sítích).
  
  Víc než 5 skupin se slučuje do „Ostatní“.
- **Vzhled:** řádky s barevnou koncovkou a pořadím jako ovládací panel ze Star Treku a pruhy jako světelné meče, které se při načtení rozsvítí.
- **Ovládání:** najetí na řádek ho zvýrazní i s jeho dílem v pruhu rozložení. Klik na síť nastaví filtr sítě (druhý klik ho zruší), klik na stanici nastaví filtr stanice. Pod kartou sítí je odkaz na Souhrn podle sítí v Analytice se všemi čísly sítí.
- **Data:** příspěvky z archivu.
- **Stav:** ✅.

### Typy obsahu

- **Ukazuje:** za každou síť medián interakcí, počet a podíl každého typu (fotka, carousel, reel, odkaz, text, short, dlouhé video). Je to jediná stránka s typy obsahu po sítích; Analytika · Souhrn podle sítí a Mix obsahu sem odkazují.
- **Vzhled:** za každou síť panel ve stylu LCARS se záhlavím v barvě sítě a s typem, který vede; typy seřazené od nejsilnějšího s pořadím 01, 02… a pruhy jako světelné meče.
- **Data:** typ obsahu z archivu.
- **Stav:** ✅. Facebook nerozlišuje reel a dlouhé video (archiv nemá délku), všechna videa Facebooku jsou proto „reel“. **Co doplnit:** sloupec „Délka (s)“ u Facebooku.

### Nejlepší příspěvky

- **Ukazuje:** jediný seznam příspěvků podle výkonu proti obvyklému, ve třech záložkách:
  - **Nejlepší:** 5 hodnocených příspěvků období s nejvyšším výkonem;
  - **Nejslabší:** 5 hodnocených příspěvků období s nejnižším výkonem;
  - **Rozjíždí se:** příspěvky z posledních 3 dnů s výkonem aspoň 3× (prvních 10, počet je v názvu záložky), bez ohledu na zvolené období.
  Při shodě rozhodují interakce. Mapa příspěvků, Upozornění a postřeh Nejlepší příspěvek v Co se stalo sem odkazují.
- **Vzhled a ovládání:** řádky ve stylu LCARS s pořadím, titulkem (odkaz na příspěvek), údaji a výkonem jako světelný meč; „Detail →“ otevře detail příspěvku.
- **Data:** výkon z archivu.
- **Stav:** ✅.

### Žebříček účtů

- **Ukazuje:** 12 účtů podle interakcí, běžného příspěvku nebo počtu příspěvků, se změnou.
- **Počítá se:** změna jen u účtu s aspoň 3 příspěvky v obou obdobích.
- **Vzhled:** řádky LCARS s pořadím v barvě stanice a pruhem hodnoty jako světelný meč.
- **Data:** archiv.
- **Stav:** ✅.

### Vývoj pořadí

- **Ukazuje:** jak se mění pořadí účtů ve 12 týdnech podle součtu interakcí, nebo mediánu.
- **Počítá se:**
  - řadí se účet s aspoň 3 příspěvky v týdnu;
  - ukazuje se prvních 10 posledního týdne;
  - posun je pořadí před 4 týdny minus pořadí teď.
- **Vzhled:** seznamy Polepšili si a Pohoršili si jako řádky LCARS s pořadím v barvě stanice; posun zeleně, nebo červeně.
- **Data:** archiv.
- **Stav:** ✅.

### Struktura skupiny

- **Ukazuje:** plošný graf účtů po stanicích podle interakcí, nebo příspěvků.
- **Počítá se:** kolik největších účtů dá dohromady polovinu, podíl největšího účtu a podíl tří největších.
- **Vzhled:** čísla velkým neproporcionálním písmem se září, popisky stanic s azurovou koncovkou, dlaždice účtů se září v barvě stanice.
- **Data:** archiv.
- **Stav:** ✅. Interakce různých sítí se sčítají přímo, i když nemají stejnou hodnotu.

### Mapa příspěvků

- **Ukazuje:** každý příspěvek jako tečku. Osa x je výkon proti obvyklému na logaritmické škále (0,1× až 10×), pásy jsou stanice nebo sítě.
- **Počítá se:**
  - rozložení počítá d3-force;
  - nad 4 000 příspěvků zůstanou ty s největší odchylkou od 1×;
  - souhrn počítá příspěvky aspoň 2× a nejvýš 0,5×.
- **Vzhled:** jen graf. Seznam nejsilnějších a nejslabších příspěvků je v Nejlepších příspěvcích, odkaz je pod grafem.
- **Data:** archiv.
- **Stav:** ✅.

### Frekvence × výkon

- **Ukazuje:** bodový graf účtů: počet příspěvků proti běžnému příspěvku, každá síť zvlášť.
- **Počítá se:**
  - účty s aspoň 3 příspěvky;
  - od 4 účtů dělí graf mediány na čtyři pole: Zkusit přidat, Držet, Prověřit a Ubrat a zlepšit.
- **Vzhled:** seznamy Zkusit přidat a Ubrat a zlepšit jako řádky LCARS s pořadím v barvě stanice.
- **Data:** archiv.
- **Stav:** ✅.

### Rozdělení výkonu

- **Ukazuje:** jak stabilní jsou účty.
- **Počítá se:**
  - kvantily výkonu 10, 25, 50, 75 a 90 %;
  - kolísání = Q75 ÷ Q25;
  - Top 3 = podíl tří nejsilnějších příspěvků na interakcích účtu.
- **Vzhled:** řádky LCARS s pořadím v barvě stanice; pásmo Q25–Q75 jako světelný meč.
  
  Jen účty s aspoň 5 hodnocenými příspěvky.
- **Data:** archiv.
- **Stav:** ✅.

### Anatomie hitu

- **Ukazuje:** matici typ obsahu × denní doba za každou síť: v jakém formátu a čase vznikají hity.
- **Počítá se:**
  - buňka je podíl hitů z aspoň 20 příspěvků, jinak šrafování;
  - barva je podíl buňky proti běžnému podílu hitů na síti;
  - rámeček dostane buňka, kde je čas lepší i po srovnání uvnitř stejného účtu, typu média a měsíce (stratifikovaný test s přísným prahem);
  - 5 nejlepších kombinací.
- **Data:** celá historie výřezu (ne zvolené období), bez prokazatelně placených.
- **Stav:** ✅. Je to observační screening, ne důkaz příčiny.

### Témata a zabarvení

- **Ukazuje:** která témata, zabarvení, spouštěče a výzvy souvisejí s hity.
- **Skládá se:**
  - poměr šancí s intervalem a signálem, když interval neobsahuje 1;
  - matice tag × stanice;
  - kombinace zabarvení a spouštěče, jen jako hypotézy.
- **Počítá se:** poměr šancí uvnitř skupin stejného účtu, sítě a typu (Mantel-Haenszel), interval z = 3,1. Tag pod 20 příspěvků se nehodnotí.
- **Data:** ruční sada `tagy` (3 002 příspěvků z 3. 11.), filtruje se podle stanice, sítě a účtu, ne podle období.
- **Stav:** ✅ nad snímkem z 3. 11. Nové příspěvky tagy nemají. **Co doplnit:** nové kolo tagování, pokud mají tagy pokrýt novější data.

### Stejný obsah

- **Ukazuje:** kde funguje stejný text líp, jestli na Facebooku, nebo na Instagramu.
- **Počítá se:**
  - klíč je prvních 40 znaků textu;
  - skupina = stejná stanice do 7 dní na obou sítích;
  - síť vede, když má aspoň 2× vyšší medián výkonu a aspoň 20 interakcí;
  - převaha je tučná od 20 rozhodnutých případů s Wilsonovou mezí nad 50 %.
- **Data:** celá historie výřezu.
- **Stav:** ✅. S vybranou sítí se nezobrazí.

### Kalendář výkonu

- **Ukazuje:** kalendář po dnech (týden od pondělí): medián výkonu z aspoň 3 hodnocených příspěvků, součet interakcí, nebo počet příspěvků.
- **Na mobilu:** řádek je týden a sloupec den v týdnu, čtverečky jsou dost velké na prst.
- **Data:** archiv.
- **Stav:** ✅.

### Čas publikace

- **Ukazuje:** jedinou stránku o čase publikace (dřív byla i v Analytice jako Nejlepší časy):
  - mapu den × hodina, nebo den × tříhodinový blok (přepínač, výchozí po hodinách);
  - doporučené časy z právě zobrazené mapy;
  - dny v týdnu.
- **Počítá se:**
  - každý příspěvek se srovná s mediánem svého účtu, sítě, typu a měsíce;
  - buňka je medián denních mediánů;
  - rámeček dostane buňka, kde dny nad 1× převažují víc než náhodou (znaménkový test, z > 2,58);
  - buňka potřebuje 5 příspěvků ze 3 dnů;
  - doporučený čas má aspoň 10 příspěvků z 5 dnů a rámeček, na den připadá nejvýš jeden, ukazují se 3;
  - dny v týdnu stejným oknem a metodou jako mapa (jedna buňka na den), takže si s mapou neprotiřečí;
  - nejsilnější čas v Co se stalo, v rozcestníku Analytiky a v reportech je první doporučený čas po hodinách.
- **Data:** všech 120 dní výběru.
- **Stav:** ✅. Doporučení času je orientační.

### Upozornění

- **Ukazuje:** čtyři karty:
  - **Rozjíždí se:** jen počet příspěvků z posledních 3 dnů s výkonem aspoň 3×, nejvyšší výkon a odkaz na záložku Rozjíždí se v Nejlepších příspěvcích.
  - **Ztichlé účty:** účet mlčí déle než 3× svou obvyklou mezeru (aspoň 3 dny), nejvýš 8.
  - **Méně příspěvků:** teď nejvýš 60 % minulého počtu (minule aspoň 5), nejvýš 8.
  - **Slabší výkon:** medián klesl aspoň o 30 % (aspoň 5 příspěvků v obou obdobích), nejvýš 8.
- **Data:** archiv.
- **Stav:** ✅. Karta Rozjíždí se má smysl jen s čerstvým exportem. **Co napojit:** pravidelný export archivu.

### Co se stalo

- **Ukazuje:** větu o období a nejvýš 5 automatických postřehů:
  - kdo si nejvíc polepšil a kdo nejvíc ztratil (dvojice s aspoň 30 příspěvky v obou obdobích);
  - největší stanice a největší změna;
  - nejlepší příspěvek (první řádek Nejlepších příspěvků, s odkazem na ně);
  - nejlepší typ obsahu;
  - nejsilnější čas;
  - upozornění na chybějící dosah, když víc než 30 % příspěvků nemá dosah ani zhlédnutí.
- **Data:** archiv.
- **Stav:** ✅. Postřeh o chybějícím dosahu se dnes ukazuje kvůli Facebooku. **Co doplnit:** sloupec „Dosah“ u Facebooku.

### Stanice a účty

- **Ukazuje:** tabulku dvojic stanice × síť, nebo účtů: příspěvky, interakce, medián, míru interakce z dosahu a ze zhlédnutí ve dvou sloupcích, změny a rytmus publikace.
- **Skládá se:**
  - sloupec Unikátní dosah se ukáže, jen když data mají zadané období;
  - změna mediánu z méně než 30 příspěvků je bez barvy a pod tabulkou je to vysvětlené;
  - dvojice bez příspěvků v období jsou na konci; účty bez příspěvků v obou obdobích se skryjí a poznámka pod tabulkou je vyjmenuje.
  - klik na účet vybere účet i jeho stanici a síť; ✕ u štítku účtu nebo druhý klik výběr zruší a vrátí stanici a síť, které byly vybrané předtím.
- **Data:** archiv; unikátní dosah z listu „Dosah účtů“.
- **Stav:** ✅. Míra interakce u Facebooku a Unikátní dosah jsou ⏳. **Co doplnit:** sloupec „Dosah“ u Facebooku a list „Dosah účtů“ (čísla z Meta Business Suite, Přehledy → Dosah, nebo z YouTube Studia, Unikátní diváci).

### Všechny příspěvky

- **Ukazuje:** jen odkaz v bočním panelu (skupina Data, se šipkou ↗). Seznam všech příspěvků je v Obsahu, viz [Rozcestník a seznam příspěvků](#rozcestník-a-seznam-příspěvků). Starý odkaz na tuto stránku vede tam.

## 4. Rádia na sítích: Analytika

Analytika odpovídá na otázku „co funguje a proč“. Ukazuje čísla na příspěvek; celkové součty jsou v Přehledu.

### Souhrn

- **Ukazuje:**
  - otázku s odpovědí z čísel: nejsilnější formát, čas a míra interakce na Instagramu;
  - karty „Stojí za pozornost“: doporučený čas, formát, hashtag a videa;
  - průměry složek interakcí na příspěvek;
  - míru interakce podle dosahu se změnou;
  - medián zhlédnutí videa;
  - dlaždici Unikátní dosah.
- **Data:** archiv.
- **Stav:** ✅. Míra interakce je ◐: jen Instagram, protože jen ten má dosah. Unikátní dosah je ⏳ (list „Dosah účtů“).

### Skladba interakcí

- **Ukazuje:** součty reakcí, komentářů, sdílení a uložení po 16 týdnech.
- **Data:** archiv.
- **Stav:** ✅. Uložení má jen Instagram. Sdílení na Facebooku chybí u zhruba poloviny příspěvků, protože Meta nulové sdílení do exportu nepíše.

### Srovnání stanic

- **Ukazuje:** radar se šesti osami: interakce, příspěvky, běžný příspěvek, Nad obvyklým, míra interakce na Instagramu a zhlédnutí. Každá osa je poměr k nejlepší stanici. Pod radarem je tabulka.
- **Data:** archiv.
- **Stav:** ✅. Potřebuje aspoň 2 stanice.

### Hashtagy

- **Ukazuje:** hashtagy použité aspoň 2× v období (nejvýš 30) s trendem: nový, roste o 20 % a víc, klesá o 20 % a víc.
- **Data:** hashtagy vytažené z celého textu příspěvku v archivu.
- **Stav:** ✅.

### Síť hashtagů

- **Ukazuje:** graf 40 nejčastějších hashtagů. Hrana spojuje hashtagy použité spolu aspoň 2×, barva je stanice. Jde skrýt značky stanic.
- **Data:** archiv.
- **Stav:** ✅.

### Stories, Shorts a Reels

- **Ukazuje:** mediány zhlédnutí a interakcí, dokoukanost, dobu sledování a 8 nejsledovanějších na formát.
- **Data:** archiv.
- **Stav:** ◐:
  - Shorts z YouTube ✅;
  - Reels Instagramu bez doby sledování (⏳ sloupec „Průměrná doba sledování (s)“);
  - Reels Facebooku jsou všechna videa;
  - Stories v archivu nejsou (⏳ export Stories).

### Všechna videa

- **Ukazuje:** reel, short a dlouhé video: mediány zhlédnutí, dokoukanosti a doby sledování a 6 nejsledovanějších.
- **Data:** archiv.
- **Stav:** ◐. Dokoukanost má jen YouTube a u některých videí je přes 100 %, zdroj se teprve vyjasňuje.

### Souhrn podle sítí

- **Ukazuje:** jedinou tabulku sítí: sledující, příspěvky, interakce se změnou, Nad obvyklým (podíl hodnocených příspěvků nad obvyklým příspěvkem účtu, stejné číslo jako karta Sítě v Přehledu), zhlédnutí, dosah a míru interakce z dosahu a ze zhlédnutí. Změna a Nad obvyklým s méně než 30 příspěvky jsou bez barvy. Stará stránka Analytika · Sítě vede sem.
- **Ovládání:** klik na řádek nastaví filtr sítě, druhý klik ho zruší. Pod tabulkou je odkaz na Přehled · Typy obsahu.
- **Data:** archiv a `accounts`.
- **Stav:** ✅. Dosah a sledující mají jen Instagram (⏳ u Facebooku dosah, u Facebooku a YouTube sledující).

## 5. Rádia na sítích: Listening

Listening odpovídá na otázku „o čem a jak lidé mluví“. Archiv nemá texty komentářů, proto se konverzace počítá z počtů.

### Souhrn

- **Ukazuje:**
  - komentáře celkem a na příspěvek;
  - podíl příspěvků s komentářem;
  - sdílení;
  - nejvíc diskutující stanici nebo účet;
  - karty: týden s nejvíc komentáři, nejkomentovanější příspěvek a síť s největším podílem.
- **Data:** počty komentářů a sdílení z archivu.
- **Stav:** ✅. Dlaždice Sentiment se ukáže, až budou ohodnocené komentáře (viz níže).

### Sentiment

- **Ukazuje:** náladu komentářů.
- **Počítá se:**
  - skóre = (pozitivní − negativní) ÷ všechny hodnocené, od 20 komentářů;
  - od +0,2 spíš pozitivní, do −0,2 spíš negativní;
  - pokrytí = hodnocené ÷ všechny komentáře.
- **Data:** známky z `data/historie/komentare.json`. Agent `rozbor-nalady` v denním běhu hodnotí texty komentářů.
- **Stav:** ⏳ „Čeká na data“. **Co napojit:** `YOUTUBE_API_KEY`. Komentáře pod vlastními videi na YouTube jsou jediný dostupný zdroj textů; archiv texty komentářů z Facebooku ani Instagramu nemá.

### Reakce

- **Ukazuje:** emoční reakce (srdíčko a objetí proti smutku a hněvu) od 20 reakcí.
- **Data:** rozpad reakcí podle druhu.
- **Stav:** ⏳. Archiv má u Facebooku jen „Reakce celkem“. **Co doplnit:** rozpad reakcí podle druhu v exportu.

### Nejhorší nálada

- **Ukazuje:** příspěvky s aspoň 5 hodnocenými komentáři a negativním komentářem, podle podílu negativních, nejvýš 5.
- **Stav:** ⏳, stejně jako Sentiment.

### Komentáře v čase

- **Ukazuje:** komentáře po 16 týdnech po stanicích, nebo sítích.
- **Data:** archiv.
- **Stav:** ✅.

### Kde se diskutuje

- **Ukazuje:** podíl sítí na komentářích a komentáře na příspěvek po stanicích, nebo účtech, se změnou (aspoň 3 příspěvky v obou obdobích).
- **Data:** archiv.
- **Stav:** ✅.

### Nejdiskutovanější

- **Ukazuje:** 10 příspěvků s nejvíc komentáři a poměr komentářů k interakcím.
- **Data:** archiv.
- **Stav:** ✅.

## 6. Rádia na sítích: Obsah

Obsah odpovídá na otázku „jak dopadl konkrétní příspěvek“.

### Rozcestník a seznam příspěvků

- **Ukazuje:**
  - otázku s odpovědí: počet příspěvků, podíl nad obvyklým a nejčastější typ;
  - karty: nejlepší a nejslabší příspěvek, nejsilnější formát, kolik příspěvků ještě sbírá;
  - seznam všech příspěvků období se záložkami podle typu, hledáním (text, účet, hashtag) a řazením: nejnovější, nejlepší, nejslabší, nejvíc interakcí, nejvíc komentářů. Načítá se po 30. Je to jediný seznam všech příspěvků; Přehled na něj odkazuje.
- **Počítá se:** stav řádku vychází z výkonu proti obvyklému a stáří příspěvku. Nejlepší a nejslabší vynechávají příspěvky mladší než 2 dny.
- **Data:** archiv.
- **Stav:** ✅.

### Detail příspěvku

- **Ukazuje:**
  - základní metriky s hodnotou „obvykle“ (medián metriky přes příspěvky účtu na síti);
  - pořadí mezi příspěvky účtu;
  - míru interakce (dosah, jinak zhlédnutí);
  - 5 dalších příspěvků účtu;
  - odznak, pokud je příspěvek součástí experimentu.
- **Zavřít:** vrátí se tam, odkud uživatel detail otevřel (Nejlepší příspěvky, Mapa, Anatomie hitu, Upozornění…), i s posunem stránky; bez historie na seznam příspěvků.
- **Data:** archiv.
- **Stav:** ✅.

### Náhled příspěvku

- **Ukazuje:** obrázek příspěvku (120 px, uložený přímo v datech, protože dashboard nesmí načítat obrázky z cizích serverů).
- **Data:** sada `nahledy` ze sloupce „Náhled“ v archivu; u YouTube veřejný náhled videa.
- **Stav:** ◐:
  - YouTube ✅;
  - Facebook a Instagram ⏳: **co doplnit** je sloupec „Náhled“ (odkaz na obrázek) v archivu nebo v doplňkové tabulce a pak spustit `pipeline/nahledy.py`.
  
  Do limitu se vejde asi 2 100 náhledů, nejstarší vypadnou.

### Poměry formátu

- **Ukazuje:** dlaždice poměrů podle sítě a formátu s hodnotou „obvykle“ (medián stejného poměru u ostatních příspěvků účtu ve stejném formátu). Příklady:
  - Instagram fotka a carousel: interakce, uložení a sdílení na dosah;
  - Facebook odkaz: prokliky na dosah a podíl prokliků ze všech akcí;
  - video: zhlédnutá část (průměrná doba sledování ÷ délka);
  - YouTube: lajky a komentáře na 1 000 zhlédnutí.
- **Počítá se:** jen ze známých čísel s kladným jmenovatelem, jinak se dlaždice nevykreslí. Pod dlaždicemi je, co archiv u formátu neměří.
- **Data:** archiv.
- **Stav:** ◐:
  - Instagram a YouTube ✅;
  - Facebook má jen poměry bez dosahu (⏳ sloupec „Dosah“);
  - zhlédnutá část videí Facebooku a Instagramu je ⏳ (sloupce „Délka (s)“ a u Instagramu „Průměrná doba sledování (s)“).

### Retence videa

- **Ukazuje:** křivku, kolik diváků video ještě sleduje v čase. Pod ní je podíl diváků ve 3. s, ve 25, 50 a 75 % délky a na konci.
- **Počítá se:** žádná síť z dat dashboardu nedává měřenou křivku, proto je to **model** označený „MODELOVANÁ“ a čárkovanou čarou.
  - Model s přeskočením (Instagram): do 3 s klesá podle míry přeskočení, potom exponenciálně tak, aby plocha pod křivkou byla průměrná doba sledování.
  - Model z průměru: exponenciála se stejnou plochou.
  - Bez dat nebo s čísly, která nesedí, se křivka nekreslí a detail napíše, co doplnit.
- **Data:** délka videa, průměrná doba sledování a u Instagramu míra přeskočení.
- **Stav:** 🧪 model:
  - YouTube ✅ (délka a minuty sledování v archivu);
  - Facebook ⏳ (sloupec „Délka (s)“);
  - Instagram ⏳ (sloupce „Délka (s)“, „Průměrná doba sledování (s)“ a „Míra přeskočení (%)“).
  
  Jde doplnit přes doplňkovou tabulku. Měřenou křivku YouTube by dodalo YouTube Analytics API s přihlášením vlastníka kanálu; Instagram a Meta Business Suite ji ukazují jen v aplikaci.

### Rozřazení videí

- **Ukazuje:** tabulku síť × formát s počty videí v každé třídě retence (model s přeskočením, model z průměru, bez dat, nesedí). U každé třídy je napsané, co doplnit. Přepínač filtruje seznam.
- **Stav:** ✅ jako přehled; ukazuje, kolik videí čeká na doplnění.

## 7. Rádia na sítích: Reporty a export

### Šablony reportů

| Šablona | Období |
|---|---|
| Měsíční výkon | vybraný měsíc, jinak poslední celý měsíc |
| Týdenní souhrn | posledních 7 dní |
| Srovnání sítí, Srovnání stanic, Audit obsahu, Manažerské shrnutí | zvolené období |

- **Skládá se:** report sestaví stejný model jako stránka pro období šablony: hlavní čísla, tabulky, nejlepší a nejslabší příspěvky, typy obsahu a doporučení. Zobrazí se na stránce a jde stáhnout jako samostatná stránka HTML.
- **Data:** archiv.
- **Stav:** ✅.

### Doporučení

Pevná pravidla, žádný odhad:

| Doporučení | Podmínka |
|---|---|
| Plánovat na čas | nejlepší doporučený čas s mediánem aspoň 1,2× |
| Přidat typ obsahu | nejlepší typ s mediánem aspoň 1,15× z aspoň 5 příspěvků |
| Nejsilnější a nejslabší den | aspoň 3 dny s hodnotou; nejlepší aspoň 1,15×, nejslabší nejvýš 0,9× |
| Hashtag | použitý aspoň 3× s mediánem výkonu aspoň 1,2× |
| Oživit účty | ztichlé účty |
| Hlídat tempo | účty s kartou Méně příspěvků |
| Projít slabé příspěvky | Nad obvyklým pod 45 % |

**Stav:** ✅.

### Export dat

- **Skládá se:** CSV pro český Excel (středník, desetinná čárka, BOM):
  - příspěvky období;
  - tabulka stanice × síť;
  - účty;
  - report jako stránka HTML.
- **Stav:** ✅.

## 8. Rádia na sítích: Experimenty

Experimenty slouží k testování A/B nad už zveřejněnými příspěvky. Ignorují filtr stanice, sítě a období: test má vlastní účet, síť, formát a distribuci a hodnotí se nad celým výřezem.

### Nový experiment

- **Ukazuje:** formulář s poli název, hypotéza, účet a síť, formát, cíl (Objevování, Pozornost, Návštěvnost, Registrace), distribuce, primární metrika, až 2 sekundární metriky, kontrola A, test B, minimální N, vlastník, termín a UTM.
- **Počítá se:**
  - nabídka primárních metrik je povolený seznam podle sítě × formátu × cíle;
  - metrika jde vybrat, jen když ji archiv má aspoň u 80 % příspěvků formátu, jinak je zakázaná s důvodem;
  - Registrace vyžaduje UTM;
  - termín je nejdřív den, kdy dozraje poslední příspěvek;
  - po založení se zamknou účet, formát, cíl, distribuce a metrika.
- **Data:** archiv; záznam se ukládá do `data/redakce/experimenty`. Zakládat a hodnotit mohou jen editoři dashboardu.
- **Stav:** ◐. Testovat jde:
  - Share Rate a Save Rate u fotky a carouselu Instagramu;
  - Share Rate u Reels Instagramu;
  - Attention Rate u YouTube.
  
  **Co chybí:**
  - Facebook: sloupec „Dosah“ a „Délka (s)“; sdílení má jen asi polovina příspěvků;
  - Reels Instagramu: dobu sledování, prokliky a registrace;
  - Stories: v archivu nejsou;
  - organický a placený test: sloupec „Placená podpora“;
  - Registrace: měření registrací z webu přes UTM.

### Vyhodnocení a verdikt

- **Počítá se:**
  - varianta = medián metriky z dozrálých příspěvků (7 dní, Stories 3 dny) se známou hodnotou, k tomu N, rozptyl a IQR;
  - referenční skupina = ostatní dozrálé příspěvky stejného účtu, sítě, formátu a distribuce, medián od 10 příspěvků;
  - d = medián B ÷ medián A − 1: |d| pod 10 % je NEUTRAL, d > 0 je WIN, d < 0 je FAIL;
  - stav: Sbíráme data, Čeká na verdikt, nebo Uzavřeno;
  - verdikt uzavírá editor s důvodem z povoleného seznamu a dalším krokem ze šablony, při málo datech jen prodlouží sběr o 7 dní;
  - po verdiktu je test zamčený a každá změna jde do auditu.
- **Stav:** ✅ pro testovatelné kombinace. Je to srovnání mediánů, ne statistický test.

### Přehled experimentů

- **Ukazuje:** pruh Běží / Čeká na verdikt / Vyhráno a prohráno za 30 dní / Test Velocity (testy za 28 dní ÷ 4) a tabulku testů.
- **Stav:** ✅.

### Knihovna poznatků

- **Ukazuje:** vyhodnocené testy jako karty: co jsme zjistili, pro jakou síť, formát a cíl to platí, důvod, další krok a platnost 90 dní. Má filtr, hledání a tlačítko „Znovu otestovat“.
- **Stav:** ✅. Naplní se, až redakce testy uzavře.

### Dostupnost metrik a Pravidla testů

- **Ukazuje:**
  - matici povolených metrik s dostupností v archivu (✓ a podíl, N/A s důvodem, nebo „nelze“);
  - sekundární a vyřazené metriky s náhradami;
  - osm pravidel testů.
- **Stav:** ✅. Matice sama ukazuje, co je potřeba doplnit.

## 9. TrendWatcher

TrendWatcher hledá trendy na sítích ve světě, v Česku a na Slovensku. Skóre, důvěru, fáze a násobky normálu počítá `trendwatcher/` (metodika v [trendwatcher/docs/METODIKA.md](trendwatcher/docs/METODIKA.md)); stránka jen ukazuje řádky sady `trendwatcher`.

**Společný stav všech funkcí:** 🧪 modelová data se štítkem SYNTHETIC DEMO. **Co napojit:** redakce vyplní tabulku `trendwatcher/examples/sber_trendu.xlsx` s listy Příspěvky, Karty trendů a Sledovaní autoři. Pak se tabulka naimportuje (`python3 trendwatcher/cli.py import`, `cards` a `watchlist`), spočítají se skóre a přenosy (`detect`, `transfers`) a `export` připraví ostrou sadu `trendwatcher`. Grafy pak ukážou jen to, co redakce zachytila, ne celý trh.

| Funkce | Co ukazuje a jak se počítá | Data | Další napojení |
|---|---|---|---|
| **Trendy** | souhrn (trendů ve vzorku, se skóre, ve fázi vznikající a průlom, nejvyšší skóre vzniku); pruh fází zárodek → klesající, který filtruje karty; mapa trendů (x skóre vzniku 0–100, y důvěra, velikost počet autorů, barva fáze); karty s fází, skóre, důvěrou, autory, zrychlením, grafem nových příspěvků a příklady | řádky `trend` a `card` | ruční tabulka |
| **Neobvyklá videa** | videa aspoň 2× nad normálem svého autora; graf stáří × násobek normálu (logaritmicky) | řádky `outlier` | ruční tabulka |
| **Sledovaní autoři** | autoři trhu a velikost účtu (malý pod 10 tisíc, střední pod 100 tisíc, velký pod 1 milion, jinak obří); graf sledující × nejlepší video | řádky `creator` | list Sledovaní autoři |
| **Přenos mezi trhy** | u Česka a Slovenska: kolik světových trendů už je ve vzorku trhu, kolik zatím jen ve světě a medián odstupu za světem; časová osa přenosu | řádky `transfer` | ruční tabulka |
| **Nápady pro rádia** | karty trendů trhu s vyplněným konceptem pro rádio | karty trendů | list Karty trendů |
| **YouTube: objevování** | nejvýš 50 položek žebříčku trhu, do skóre nevstupují | řádky `discovery` | `YOUTUBE_API_KEY` |
| **Zdroje a pokrytí** | stav zdrojů a počet příspěvků po trzích | řádky `source` | ruční tabulka |

Pod každým grafem je sbalená tabulka se stejnými čísly.

## 10. ContentBrain

ContentBrain nic nového neměří. Skládá doporučení z výpočtů Rádií na sítích (vlastní data stanice za celou historii) a z řádků TrendWatcheru.

| Funkce | Co ukazuje a jak se počítá | Data | Stav |
|---|---|---|---|
| **Doporučení: Formát a čas** | nejvýš 3 kombinace síť × typ × čas z Anatomie hitu k ověření experimentem | archiv | ✅ |
| **Doporučení: Přidat a Ubrat** | nejvýš 4 tagy s poměrem šancí nad 1 (téma, zabarvení, spouštěč, výzva) a nejvýš 2 pod 1; vyřazené jsou úmrtí, smutek, obava a rozhořčení; bez spolehlivého tagu za stanici se vezme celá skupina; pod 500 otagovanými příspěvky „tip, malý vzorek“ | sada `tagy` | ✅ nad snímkem z 3. 11. |
| **Doporučení: Stejný text** | nejvýš 1 karta, když jedna síť spolehlivě vede u stejného textu | archiv | ✅ |
| **Recept** | nejlepší kombinace formátu a času s nejsilnějším tagem každé dimenze; každý prvek je doložený zvlášť, celek ne | archiv a `tagy` | ✅ |
| **Trendy se Zapojit teď** | nejvýš 3 použitelné trendy s doporučenou sítí (kde mají krátká videa stanice nejvyšší medián výkonu) a časem z Anatomie hitu | `trendwatcher` a archiv | ⏳ modelové trendy se tu nezobrazují; čeká na ostrá data TrendWatcheru |
| **Verdikt trendu** | první splněné pravidlo: Málo dat (trend nemá skóre) → Nechat být (nasycený, klesající, jeden autor, placený obsah) → Sledovat (malý vzorek, důvěra pod 50, jiná fáze) → Zapojit teď (je nápad) → Připravit nápad | `trendwatcher` | 🧪 |
| **Trendy (pohled)** | graf životního cyklu a trendy trhu za 7 dní seskupené podle verdiktu | `trendwatcher` | 🧪 se štítkem |
| **Souvislosti: síť tagů** | které hodnoty tagů se v příspěvcích potkávají; uzel od 20 příspěvků, hrana od 30, zelená nad 1 a červená pod 1 jen se spolehlivým poměrem šancí; pod 200 příspěvky stanice celá skupina | `tagy` | ✅ |
| **Souvislosti: přenos, cyklus, autoři** | časová osa přenosu mezi trhy, fáze trendů a autoři, kteří trendy táhnou | `trendwatcher` | 🧪 se štítkem |
| **Mezery a rezervy** | málo využité spolehlivé tagy (podíl nejvýš medián své dimenze), často používané tagy s poměrem pod 1, trendy s Připravit nápad | `tagy` a `trendwatcher` | ✅ tagy, ⏳ trendy |
| **Krátká videa po sítích** | medián výkonu reels a shorts po sítích z aspoň 10 hodnocených | archiv | ✅ |
| **Jak to počítá** | podklady, pravidla verdiktu, souvislosti a limity | — | ✅ |

## 11. Ovládání a společné prvky

| Prvek | Co dělá | Stav |
|---|---|---|
| Horní menu | přepíná nástroje Rádia na sítích, TrendWatcher a ContentBrain; filtry zůstávají | ✅ |
| Boční panel | pohledy, stránky, výběr stanice, podstanice a sítě, Stav dat (den dat, neúplný den exportu, zdroj, datum načtení, počet příspěvků, podíl s dosahem nebo zhlédnutími) | ✅ |
| Kalendář období | rychlé volby 7, 28, 56 dní a měsíce, vlastní rozsah; vedle je, s čím se srovnává | ✅ |
| Zpět | tlačítko v hlavičce vrátí předchozí pohled, stránku, detail, výběr nebo období i s posunem stránky; pamatuje si 30 míst; na počítači ukazuje, kam vede | ✅ jen uvnitř stránky; tlačítko Zpět prohlížeče a obnovení stránky historii nemají |
| Rychlost přepínání | přepnutí pohledu nebo stránky jen překreslí, čísla se přepočítají jen při změně dat nebo filtrů (v náhledu většinou 7–20 ms, nejdéle Mapa 70 ms; dřív 104–229 ms) | ✅ |
| Mobilní hlavička | značka a výběr skupiny v jednom řádku, varování o stáří dat jako štítek; první číslo Souhrnu na 375 px začíná na 545. pixelu | ✅ |
| Filtr cíle | zúží všechna čísla na jeden cíl příspěvku | ⏳ sloupec „Cíl“ v archivu; bez něj se filtr nezobrazí |
| Upozornění na stáří dat | skutečná data starší než 3 dny označí nahoře (na mobilu krátkým štítkem) a ve Stavu dat | ✅ (dnes svítí, archiv je z 3. 11.) |
| Vzhled velínu (HUD) | všechny nástroje a stránky: rohové zaměřovače a mřížka na kartách, kódy karet 01, 02…, kódy skupin a stránek v mapách všech rozcestníků, jednotné záhlaví tabulek a přepínače; grafy se zářícími čarami, sloupci a body, přerušovanou mřížkou, přechodem pod čarami a popiskem bodu ve stylu velínu; na stránkách velínu jednotné kódy jako koncovky LCARS, pruhy hodnot jako světelné meče a lišty konzolí s koncovkou; stejné koncovky s pořadím, světelné meče, buňky heatmap, upozornění, tabulky a tlačítka na všech stránkách Přehledu, Analytiky, Listeningu, Obsahu, Reportů, Experimentů, TrendWatcheru a ContentBrainu | ✅ |
| Animace | čísla a grafy doběhnou při změně výběru; při omezeném pohybu statické | ✅ |
| Přístupnost | body grafů jdou ovládat klávesnicí a mají popis pro čtečky; pod grafy TrendWatcheru tabulky | ✅ |

Mimo dashboard je v repozitáři ještě [mapa znalostí](README.md#mapa-znalostí) (`mapa-znalosti/`), 3D graf dokumentace. Potřebuje jen soubory projektu.

## 12. Co napojit a co to odemkne

Seřazeno podle toho, kolik funkcí doplnění odemkne.

| Co doplnit nebo napojit | Kdo, jak | Co odemkne |
|---|---|---|
| **Pravidelný export archivu** a jeho import (`pipeline/import_archiv.py`, `pipeline/normalize.py`) | redakce exportuje, import je hotový | aktuálnost celého dashboardu, Rozjíždí se, Ztichlé účty, historie sledujících, odstraní upozornění na stará data |
| **Sloupec „Dosah“ v listu Facebook** | export nebo doplňková tabulka | míra interakce Facebooku (Stanice a účty, Sítě, Analytika, radar), poměry na dosah v detailu, experimenty na Facebooku, zmizí postřeh o chybějícím dosahu |
| **Sloupec „Placená podpora“ nebo „Distribuce“** | export nebo ruční doplnění | ověřená organika v měřítku obvyklého, Anatomii hitu a výkonu; organické a placené experimenty; zmizí upozornění „organika není ověřená“ |
| **Sloupce retence: Facebook „Délka (s)“, Instagram „Délka (s)“, „Průměrná doba sledování (s)“, „Míra přeskočení (%)“** | doplňková tabulka (`pipeline/doplnky.py`) z přehledu Reelu a Meta Business Suite | modelovaná retence videí Facebooku a Instagramu, zhlédnutá část v poměrech, doba sledování Reels, Attention Rate v experimentech, rozlišení reel / dlouhé video u Facebooku |
| **`YOUTUBE_API_KEY` a kanály v `youtube-napojeni/config.json`** | vlastník YouTube kanálu vytvoří klíč | průběžná data YouTube, texty komentářů → Sentiment a Nejhorší nálada, YouTube: objevování v TrendWatcheru, konkurence na YouTube |
| **Tabulka `trendwatcher/examples/sber_trendu.xlsx`** | redakce vyplňuje příspěvky, karty trendů a sledované autory | ostrá data v celém TrendWatcheru a v trendových částech ContentBrainu místo SYNTHETIC DEMO |
| **List „Dosah účtů“** | redakce opíše unikátní dosah za období z Meta Business Suite nebo YouTube Studia; doplňková tabulka ho předvyplní | Unikátní dosah a kolikrát člověk obsah průměrně viděl (Analytika), sloupec Unikátní dosah v tabulce účtů |
| **Sloupec „Náhled“ ve Facebooku a Instagramu** | export nebo doplňková tabulka, pak `pipeline/nahledy.py` | obrázky v kartách a detailu příspěvků Facebooku a Instagramu |
| **Sloupec „Cíl“** | redakce u příspěvků | filtr cíle, měřítko obvyklého podle cíle |
| **Rozpad reakcí podle druhu** | export Facebooku | karta Reakce v Listeningu |
| **Export Stories** | export Instagramu | Stories v Analytice a experimenty na Stories |
| **Registrace z webu přes UTM** | webová analytika | experimenty s cílem Registrace |
| **YouTube Analytics API s přihlášením vlastníka kanálu** | vlastník kanálu | měřená křivka retence YouTube místo modelu |
| **Nové kolo tagování** | Claude naslepo nad novějšími příspěvky | Témata a zabarvení a doporučení tagů i pro data po 3. 11. |

**Co dashboard nemá a zatím mít nebude:** cílové publikum stanic, dosah mimo sledující a vracející se diváky (archiv je neobsahuje), měřenou retenci Facebooku a Instagramu (sítě ji ukazují jen v aplikaci). Data se neodhadují; dokud nepřijdou, funkce ukazují N/A nebo „Čeká na data“.
