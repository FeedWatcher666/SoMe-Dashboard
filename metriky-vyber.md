# Výběr metrik pro dashboard „Rádia na sítích“

Vychází z: Projektové zadání Head of Social OS v7.0 (28. 9. 2026) a Metriky sociálních sítí 2026–2027, návrh v8.1 (25. 10. 2026). Čísla v závorkách jsou ID z katalogu v8.1.

Z 212 položek katalogu je vybráno **82 metrik**: 60 jako jádro pro všech šest cílů podle typu média a 22 v doplňujících oblastech Stories, Live, pořady a moderátoři, výroba a AI (sekce 7–10). Zbytek katalogu zůstává jako zásobník pro detail příspěvku.

Zdroj **T** = vlastní evidence (redakční workflow, časové záznamy, tagy).

Zdroj: **A** = Ayrshare (vlastní účty), **API** = oficiální API sítí (YouTube Data/Analytics, Meta Graph), **GA4** = webová analytika s UTM, **P** = vlastní player, **CRM** = registrace a uživatelé, **L** = social listening, **V** = výpočet z ostatních. Všechno označené A nebo API je potřeba ověřit ve Fázi 0, protože dostupnost se liší podle účtu, typu média a exportu.

---

## 1. Hlavní obrazovka: jeden primární výsledek na cíl

Podle v8.1: jeden primární výsledek, nejvýše dva vysvětlující ukazatele a dvě pojistky.

| Cíl | Primární výsledek | Vysvětlující | Pojistky | Fáze |
|---|---|---|---|---|
| **Objevování** | Dosah mimo sledující, počet i podíl (006). U videa views od nesledujících (199). | Míra sdílení (034), zdrojový mix For You / Search / Browse (013) | Regionální zásah (008), cena u placených (139) | 1 |
| **Pozornost: video** | Průměrná doba sledování, AVD (044) | Retence ve 3. a 30. s (046), u Shorts nativní Stayed to watch (054) | Délka videa (koš), dokončení podle nativního prahu (050) | 1 |
| **Pozornost: fotka a carousel** | Míra uložení (035), výslovně jako nepřímý signál | Míra návštěv profilu (080) | Dwell time = N/A, nesrovnávat s videem | 1 |
| **Návštěvnost** | Zapojené návštěvy webu ze sociálních sítí (089) | CTR podle dosahu (083), doručení po kliku (088) | Úplnost UTM (178), cena za klik (140) | 2 |
| **Registrace** | Aktivovaní noví uživatelé D7 (098) | Konverze kliku na registraci (093), cena registrace (146) | Retence D30 (099), ověřené kontakty (096) | 3 |
| **Komunita** | Vracející se přispěvatelé (117) | Míra odpovědí (119), čas první odpovědi (120) | Sentiment (125), míra komentování bez spamu (036) | 1–2 |
| **Věrnost pořadu** | Vracející se diváci (023, YT), v playeru návrat k další epizodě (112) | Kvalifikované přehrání (104), dokončení epizody (108) | Produkční čas na výstup (163) | 1 (YT), 2 (P) |

## 2. Základní vrstva pro všechny pohledy

| ID | Metrika | Definice | Typ média | Zdroj |
|---|---|---|---|---|
| 001 | Dosah | unikátní zasažené účty v okně; dosahy postů se nesčítají na dosah účtu | všechny kromě YT | A |
| 002 | Zobrazení / views | podle nativní definice, views a imprese odděleně, verze definice YT (31. 3. 2025 a 24. 8. 2026) | všechny | A, API |
| 015 | Sledující | stav k datu | účet | A, API |
| 018 | Čistý přírůstek | získaní − ztracení, jinak rozdíl snímků | účet | V |
| 019 | Tempo růstu | čistý přírůstek ÷ počáteční stav × 100 | účet | V |
| 025–028 | Reakce, komentáře, sdílení, uložení | samostatné počty | podle sítě | A |
| 029 | ER podle dosahu | definovaný součet interakcí ÷ dosah | fotka, carousel, IG/FB video | V |
| 031 | ER podle views | definovaný součet interakcí ÷ views | TikTok, YouTube | V |
| 043 | Celkový čas sledování | součet minut | video | A, API |
| 016 | Získaní sledující z postu | jen při postové atribuci | post | A |

**ER podle dosahu a podle views se nikdy nesčítají ani nesrovnávají v jedné řadě.** Dnešní dashboard je míchá v jednom čísle „Míra interakce“.

## 3. Placená podpora

| ID | Metrika | Poznámka |
|---|---|---|
| 012 | Organická vs. placená distribuce | povinně odděleně, růst po boostu není organický |
| 137 | Výdaje | |
| 138 | CPM | |
| 144 | CPE | uvést, které interakce obsahuje |
| 140 | CPC | |

## 4. Konkurence a reputace

| ID | Metrika | Poznámka |
|---|---|---|
| 015 | Sledující konkurence | veřejný počet (YouTube API, IG Business Discovery) |
| 032 | Engagement vůči sledujícím | jediné férové ER pro konkurenci, označit jako hrubý veřejný benchmark |
| 123 | Zmínky o značce | listening, Fáze 3 |
| 124 | Share of voice | listening, Fáze 3 |

## 5. Důvěryhodnost dat: povinné u každé karty

| ID | Metrika | Jak zobrazit |
|---|---|---|
| 175 | Pokrytí katalogu postů | „importováno 1 240 z 1 252 postů“ |
| 176 | Pokrytí metriky | „retence k dispozici u 64 % videí“ |
| 177 | Čerstvost dat | „poslední úplný den: 30. 10.“ (YT Analytics má zpoždění 48–72 h) |
| 180 | Duplicity a chyby importu | v sekci Napojení |
| 183 | Jistota rozhodnutí | N srovnatelných postů, medián, P25–P75; při N < 3 bez verdiktu |

## 6. Provoz redakce (máme data už dnes)

| ID | Metrika | Poznámka |
|---|---|---|
| 168 | Dodržení publikačního plánu | z kalendáře a plánu |
| 014 | Koncentrace výkonu | views top 5 postů ÷ všechny; závislost na hitech |
| 011 | Dlouhý dosah | přírůstek mezi dnem 7 a 30, evergreen obsah |

## 7. Stories

Navigace ve Stories není carousel. Všechny sazby se počítají na úrovni snímku a série a srovnávají se jen podobné série.

| ID | Metrika | Definice | Jak číst | Zdroj | Fáze |
|---|---|---|---|---|---|
| 061 | Průchod sérií | dosah posledního snímku ÷ dosah prvního snímku × 100 | přiznaná proxy, ne skutečné dokončení; lidé můžou vstoupit uprostřed | A | 1 |
| 062 | Míra odchodů ze snímku | exits ÷ zobrazení snímku × 100 | hledá slabý snímek; odchod může být i proklik, číst s kliky | A | 1 |
| 063 | Přechod na další snímek | forward taps ÷ zobrazení snímku × 100 | sám nerozliší zájem od nudy | A | 1 |
| 064 | Návrat na předchozí snímek | back taps ÷ zobrazení snímku × 100 | zájem, nebo nečitelnost a málo času | A | 1 |
| 065 | Odpovědi a reakce | replies a reakce zvlášť ÷ dosah snímku × 100 | porovnat s otázkou ve Story | A | 1 |
| 066 | Účast v anketě a stickeru | odpovědi ÷ dosah snímku × 100 | sledovat i použitelnost odpovědí pro vysílání | A, ověřit | 1 |

U Story s odkazem se navíc použije CTR podle dosahu (083) ze sekce Návštěvnost.

## 8. Live

| ID | Metrika | Definice | Jak číst | Zdroj | Fáze |
|---|---|---|---|---|---|
| 069a | Průměr souběžných diváků | časově vážený průměr concurrent viewers | stabilita vysílání | A, API | 1 |
| 069b | Maximum souběžných diváků | špička concurrent viewers | nesrovnávat s celkovými views | A, API | 1 |
| 070 | Živé zapojení | chat zprávy ÷ viewer minutes, unikátní chatující, dary a členství zvlášť | jeden dárce může výsledek táhnout | A, API, T | 1–2 |

Celkový čas sledování (043) platí i pro Live a vede se zvlášť od záznamu.

## 9. Pořady a moderátoři

Zadání v7 požaduje archiv a filtry podle pořadu a moderátora. Moderátory nehodnotit žebříčkem bez kontroly témat.

| ID | Metrika | Definice | Jak číst | Zdroj | Fáze |
|---|---|---|---|---|---|
| 136 | Efekt pořadu nebo moderátora | primární metrika cíle v kohortě stejného typu média, formátu a tématu, s tagem pořadu nebo moderátora proti bez něj | observační rozdíl, ne důkaz příčiny | V, T (tagy) | 1 |
| 113 | Podíl přivedeného poslechu | poslech s atribucí ze sociálních sítí ÷ celkový poslech × 100 | propojuje sítě s vysíláním a podcasty | P, GA4 | 2 |

## 10. Výroba a AI

Pro rozhodnutí, kam dávat lidi a čas, a jak AI v redakci pomáhá.

| ID | Metrika | Definice | Jak číst | Zdroj | Fáze |
|---|---|---|---|---|---|
| 163 | Produkční čas na výstup | odpracovaný čas od přípravy po publikaci | srovnávat stejný typ média a formát | T | 2 |
| 164 | Úplný náklad výstupu | práce, honoráře, licence, placená podpora | základ pro výsledek na korunu | T | 2 |
| 165 | Výsledek na výrobní hodinu | primární metrika cíle ÷ produkční hodiny | levnější formát může být efektivnější i při menším dosahu | V, T | 2 |
| 166 | Využití základního materiálu | výstupy odvozené z jednoho zdroje (rozhovor, odvysílaný segment) | kolik obsahu vytěžíme z vysílání | T | 2 |
| 167 | Čas reakce na událost | od události nebo odvysílání po publikaci | rychlost redakce u aktuálních témat | T | 1 |
| 169 | Podíl výstupů s AI asistencí | výstupy s AI ÷ všechny výstupy × 100 | podle typu AI zásahu (text, střih, titulky) | T | 2 |
| 170 | Čistá časová úspora AI | ušetřený čas − čas na kontrolu a opravy | měřit kontrolovaně, ne odhadem | T, R | 3 |
| 171 | Přijetí AI návrhů | přijaté ÷ navržené × 100 | nízké přijetí = špatné návrhy nebo zadání | T | 2 |
| 172 | Opravy a faktické chyby | počet oprav po publikaci, s AI i bez | pojistka kvality, rozdělit podle původu | T | 2 |
| 173 | Úplnost označení původu | výstupy s vyplněným původem (člověk / AI) ÷ všechny × 100 | podmínka pro všechny AI metriky | T | 2 |
| 174 | Výkon AI a lidské tvorby | primární metrika cíle v kohortě stejného typu média | jen jako experiment, ne observačně | R, T | 3 |

Dodržení publikačního plánu (168) už je v sekci 6.

---

## Pravidla, která se musí promítnout do dashboardu

1. **Typ média je primární dimenze.** Každý post nese `media_type` (fotka / carousel / video / Short / long / Story / live / odkaz), `goal`, `duration_s`, organic/paid. Fotka se nesrovnává s videem, carousel s Reels, Shorts s long-form.
2. **Žádné univerzální skóre.** Současné „Skóre stanic“ 0–100 je v rozporu se zadáním. Nahradit ho pohledem podle cíle, případně ho přejmenovat na provozní zdraví (napojení, pravidelnost) bez výkonu.
3. **Benchmark = medián a P25–P75** srovnatelných postů (stejný účet, platforma, typ média, formát, cíl, délkový koš, organic/paid) za 90 dní. Při N < 3 bez verdiktu. Ani N ≥ 3 neznamená prokázané vítězství.
4. **N/A není 0.** Chybějící, nezralá nebo nesrovnatelná hodnota se ukáže jako N/A s důvodem a nevstupuje do mediánu.
5. **U poměrů vždy čitatel a jmenovatel.** Změnu sazby hlásit v procentních bodech i relativně (2 → 3 % = +1 p. b., +50 %).
6. **Žádné pevné univerzální prahy.** Například „negativní komentáře nad 25 %“ v Signálech nahradit odchylkou od běžného rozptylu dané stanice. Výjimkou jsou interně schválené SLA, třeba doba odpovědi.
7. **Snapshoty 24 h, 7 a 30 dní** a srovnání vždy ve stejném čase od publikace.

## Co z toho jde měřit kdy

| Fáze | Zdroje | Pokryté cíle |
|---|---|---|
| 1, hned | Ayrshare, YouTube API, IG Business Discovery, tagy pořadů | Objevování, Pozornost, Komunita (částečně), Věrnost (YT), placená podpora, konkurence, důvěryhodnost dat, Stories, Live, pořady a moderátoři, čas reakce |
| 2 | GA4 s UTM, vlastní player, redakční evidence | Návštěvnost, Věrnost v playeru, přivedený poslech, výroba a AI |
| 3 | CRM, listening, experimenty | Registrace a aktivace, share of voice, sentiment, přírůstkový efekt, úspora a výkon AI |
