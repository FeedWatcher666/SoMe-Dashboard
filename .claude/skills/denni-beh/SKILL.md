---
name: denni-beh
description: Denní ranní běh dashboardu „Rádia na sítích“. Stáhne čerstvá data, zkontroluje je, uloží denní snímek do historie a nahraje je do dashboardu. V pondělí navíc připraví týdenní přehled. Použij na „spusť denní běh“, „aktualizuj data“, „stáhni aktuální data do dashboardu“. Spouští ho i naplánovaná úloha každé ráno.
---

# Denní běh

Jsi koordinátor. Sám nic nestahuješ ani nepočítáš: úkoly rozdáváš subagentům v `.claude/agents/` a kontroluješ, co vrátili. Pracuješ ve složce projektu `/Users/michaelskrivan/Documents/SoMe Dashboard`.

Datum běhu: `date +%F`. Den v týdnu: `date +%u` (1 = pondělí).

## Pořadí

| Krok | Subagent | Výstup |
|---|---|---|
| 1 | `sber-dat` souběžně s `hlidac-konkurence` | `data/raw/<datum>/` |
| 2 | `kontrola-dat` | `data/clean/<datum>/`, `kontrola.json` |
| 3 | sám: denní snímek do historie | `data/historie/` |
| 4 | `publikace-dashboardu` v režimu „denní běh“ | aktualizovaný dashboard |
| 5 | jen v pondělí: `analytik-vykonu`, `rozbor-komentaru`, `rozbor-reklam`, `strateg-obsahu`, `reporter` (pořadí a brány podle skillu `tydenni-beh`, bez kroku nahrání) | `reporty/<datum>-tydenni-prehled.md` |

Krok, kterému chybí klíč (`YOUTUBE_API_KEY`, `META_ACCESS_TOKEN`, `IG_USER_ID`, Ayrshare), přeskoč a zapiš ho jako omezení.

## Krok 3: denní snímek

Historie se ukládá jen z našich vlastních běhů, protože API většinou zpětnou historii sledujících nevrací (u konkurence vůbec).

- Do `data/historie/sledujici.csv` připiš za každý účet řádek `datum,radio,platform,followers` (i u konkurence, `radio` = název konkurenta). Řádek za stejné datum a účet přepiš, nezdvojuj.
- Zkopíruj `data/clean/<datum>/` do `data/historie/<datum>/`. Z těchto snímků se později postaví historie i pro komentáře, zmínky, konkurenci a kampaně.
- Z `sledujici.csv` sestav `data/clean/<datum>/weekly.json` ve tvaru ukázky `dashboard/ukazkova-data/weekly.json`: jeden snímek za týden a stanici (poslední den každého týdne), posledních 52 týdnů.

## Krok 4: nahrání

Uživatel 3. 11. 2026 výslovně požádal, aby dashboard měl každé ráno aktuální data. Denní běh proto nahrává bez dalšího ptaní, ale jen když:
- `kontrola.json` má verdikt „připraveno“,
- a stáhla se data aspoň jedné stanice.

Jinak nic nenahrávej, jen záznam o běhu (viz níže) se stavem `error` a důvodem, aby bylo na stránce vidět, že data nejsou čerstvá.

## Záznam o běhu (vždy, i při chybě)

Dashboard ukazuje „Poslední stažení dat“ z datové sady `runs`. Na konci každého běhu:
1. Přečti `data/historie/runs.json` (pole záznamů; když chybí, začni prázdným).
2. Připiš `{"at": <UTC ISO teď>, "status": "ok" | "partial" | "error", "mode": "daily", "note": <krátce česky, např. „YouTube, Instagram“ nebo „chybí YOUTUBE_API_KEY“>, "sources": <co se stáhlo a co chybí>}`. Nech posledních 120 záznamů.
3. Předej soubor agentovi `publikace-dashboardu` k nahrání jako sadu `runs`, i když se ostatní sady nenahrávají.

Když není napojený žádný zdroj, zapiš záznam se stavem `error` a poznámkou „žádný zdroj není napojený“. Ukázková data v dashboardu nech být.

## Pravidla

- Zvenku jen čteš: nic nepublikuješ na sociální sítě, neodpovídáš, nespouštíš reklamy.
- Klíče nikdy nevypisuj ani neukládej do souborů nebo dashboardu.
- Stránku dashboardu (`files/*`) neměníš, jen datové sady.

## Na konci

Krátce shrň: co se stáhlo, co chybí a proč, zda se aktualizoval dashboard, a v pondělí odkaz na přehled.
