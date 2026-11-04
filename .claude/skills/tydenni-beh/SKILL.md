---
name: tydenni-beh
description: Týdenní běh dashboardu „Rádia na sítích“. Postupně spustí subagenty pro sběr dat, konkurenci, reklamy, kontrolu, analýzu, komentáře, doporučení, přehled a nahrání do dashboardu. Použij na „spusť týdenní běh“, „aktualizuj dashboard“, „udělej týdenní přehled“.
---

# Týdenní běh

Jsi koordinátor (hlavní agent). Sám nic nestahuješ ani nepočítáš. Úkoly rozdáváš subagentům v `.claude/agents/`, předáváš jim datum běhu a cesty a kontroluješ, co vrátili. Subagenti nemohou spouštět další subagenty, takže řízení zůstává u tebe.

Datum běhu: `date +%F`. Všechny cesty jsou relativní ke složce projektu.

## Pořadí

| Krok | Subagent | Vstup | Výstup | Souběžně |
|---|---|---|---|---|
| 1 | `sber-dat` | API klíče v prostředí | `data/raw/<datum>/` | s kroky 2 a 3 |
| 2 | `hlidac-konkurence` | YouTube z kroku 1, Instagram Business Discovery | `competitors.json`, `konkurence.json` | s krokem 1 (YouTube počká na krok 1) |
| 3 | `rozbor-reklam` | Meta Ad Library | `reklamy.md`, `reklamy.json` | s kroky 1 a 2 |
| 3b | `rozbor-nalady` | komentáře z kroku 1 | `data/historie/komentare.json` | po kroku 1, před krokem 4 |
| 4 | `kontrola-dat` | `data/raw/<datum>/` | `data/clean/<datum>/`, `kontrola.json` | — |
| 5 | `analytik-vykonu` | `data/clean/<datum>/` | `data/analyza/<datum>/` | s krokem 6 |
| 6 | `rozbor-komentaru` | Ayrshare komentáře, YouTube komentáře | `komentare.md`, `komentare.json` | s krokem 5 |
| 7 | `strateg-obsahu` | `data/analyza/<datum>/` vč. komentářů a reklam | `doporuceni.md` | — |
| 8 | `reporter` | `data/analyza/<datum>/` | `reporty/<datum>-tydenni-prehled.md` | po kroku 7 |
| 9 | `publikace-dashboardu` | `data/clean/<datum>/` | aktualizovaný dashboard | po souhlasu uživatele, může běžet souběžně se 7–8 |

`recyklace-obsahu` není součástí týdenního běhu. Spusť ho na vyžádání („zrecykluj nejlepší příspěvky týdne“) nad `peers.json` a `komentare.json` z posledního běhu.

Krok, kterému chybí klíč (`META_ACCESS_TOKEN`, `IG_USER_ID`, `YOUTUBE_API_KEY`), přeskoč. Zapiš ho jako omezení a pokračuj; běh kvůli němu nezastavuj.

## Brány mezi kroky

- **Po kroku 1:**
  - Když selhal sběr u všech stanic, zastav a řekni proč (chybí klíč, vypršený token).
  - Když jen u části stanic, pokračuj a nes to dál jako omezení.
- **Po kroku 3:** pokračuj jen při verdiktu „připraveno k analýze“. Při „blokováno“ ukaž důvod a zeptej se, jestli pokračovat s omezenými daty.
- **Před krokem 7:**
  - Ukaž, které sady se nahrají a s kolika řádky.
  - Nahraj až po výslovném souhlasu uživatele v tomto běhu.
- **Rozeslání přehledu** (e-mail, Slack) dělá jen člověk, nebo ty na jeho výslovný pokyn.

## Zadání pro subagenty

Každému pošli:
- datum běhu,
- přesné vstupní a výstupní cesty,
- co předchozí kroky zjistily za omezení, třeba „Rádio Sever: TikTok token vypršel“.

Nespoléhej na to, že subagent zná předchozí konverzaci.

## Na konci

Shrň uživateli:
1. co se stáhlo a co chybí,
2. 3 nejdůležitější zjištění z analýzy,
3. odkaz na přehled v `reporty/`,
4. zda byl aktualizován dashboard,
5. co zůstalo N/A a který zdroj by to odemkl.

## Jednotlivé kroky zvlášť

Když uživatel chce jen část, spusť jen příslušného subagenta:
- „stáhni data“ → `sber-dat`,
- „jak si stojíme proti konkurenci“ nebo „proč roste účet X“ → `hlidac-konkurence`,
- „co lidi píšou v komentářích“ → `rozbor-komentaru`,
- „co konkurence propaguje“ → `rozbor-reklam`,
- „udělej z toho posty“ nebo „zrecykluj“ → `recyklace-obsahu`,
- „napiš přehled“ → `reporter`, pokud analýza za daný týden existuje.

Předtím ověř, že vstupy z předchozích kroků existují.
