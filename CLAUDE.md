# Rádia na sítích: pravidla projektu

Projektová dokumentace aktuální verze je v `README.md`.

## Aktualizace README po schválení

Jakmile uživatel schválí změnu (dashboard, agenti, skripty, běhy, napojení), aktualizuj ve stejném kroku `README.md`:
1. zvedni číslo a datum v řádku „Aktuální verze“ (drobná oprava: třetí číslo, nová funkce: druhé);
2. přepiš dotčené sekce tak, aby popisovaly aktuální stav, ne historii změn;
3. připiš řádek do tabulky „Historie verzí“; po commitu doplň jeho krátký hash.

Neschválené nebo vrácené změny do README nepiš. Když uživatel změnu vrátí, vrať i README.

## Aktualizace LOGIKA.md

`LOGIKA.md` popisuje logiku všech výpočtů a všeho, co dashboard vykresluje. Každá změna výpočtu, prahu, datové sady, filtru nebo vykreslené stránky ji aktualizuje ve stejném commitu jako kód:
1. přepiš dotčené části tak, aby popisovaly aktuální stav, ne historii změn;
2. novou stránku, výpočet nebo konstantu do dokumentu přidej, zrušenou odeber;
3. nový známý limit zapiš do části „Známé limity“.

Dokument jde na GitHub spolu s kódem při každém pushi. Když uživatel změnu vrátí, vrať i `LOGIKA.md`.

## Nasazení s živými daty (firemní Claude)

Stránku z GitHubu nasazuje firemní Claude do dashboardu se živými daty ze ZoomSphere a Google Disku. Napojení je mimo repozitář (skript zs.js se vkládá před rn.js). Aby nasazení fungovalo:
- Příspěvky stránka čte jen přes dash.data('content') a nepředpokládá, že je to soubor. Pole řádku content (radio, account, platform, published, publishedAt, title, url, mediaType, likes, comments, shares, saves, views, reach, linkClicks, avgWatchS, tags) se nepřejmenovávají ani neruší bez zmínky v README. Totéž platí pro volitelná pole z archivu durationS a completion (Dokoukanost).
- V index.html zůstává právě jeden <script src="rn.js"></script>. Ve zdroji to znamená: hlavní skript `dashboard/index.html` zůstává jeden vložený `<script>` před `rn-viz.js`; `dashboard/pack.py` z něj udělá `rn.js` a tuto značku.
- Nová datová sada nebo nové povinné pole se uvede v README v historii verzí.
- Sadu tagy ve firemním dashboardu doplňuje firemní Claude o tagy z živých dat; nová kola tagování z archivu se s ní musí sloučit, ne ji přepsat.

## Spolupráce

- Piš česky: odpovědi, shrnutí i otázky.
- Každý krok, který něco mění mimo pracovní složku, schvaluje uživatel zvlášť: commit, nasazení do dashboardu, push, pull request, sloučení, mazání větví. Před každým se zeptej; souhlas s jedním krokem neplatí pro další.
- Rádia nemají Ayrshare ani přístup k API Mety. Vlastní data jsou z exportovaného archivu příspěvků (xlsx) a z YouTube, trendy z ruční tabulky redakce. Nenavrhuj řešení postavená na Ayrshare nebo Meta API; kód napojení v repozitáři zůstal z dřívějška.
- Data neodhaduj. Chybějící údaje se doplňují volitelnými sloupci archivu nebo ručním vstupem. Modely (třeba retence) označuj jako modely. Ukázková ani modelová data nepatří do živého dashboardu jako skutečná ani do `data/`; modelový TrendWatcher má štítek SYNTHETIC DEMO.
- Čekající napojení (měřená retence z YouTube Analytics API, import doplňkové tabulky, ostrá data TrendWatcheru) jsou v README v sekci „Napojení API a dat“. V závěrech a návrzích dalších kroků je nepřipomínej; pracuj na nich, až o ně uživatel požádá.
- Subagenty spouštěj, jen když o ně uživatel požádá.
