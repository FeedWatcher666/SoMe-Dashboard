---
name: denni-beh
description: Denní ranní běh dashboardu „Rádia na sítích“. Stáhne čerstvá data, zkontroluje je, uloží denní snímek do historie a připraví je k nahrání do dashboardu (nahrává se jen se souhlasem uživatele). V pondělí navíc připraví týdenní přehled. Použij na „spusť denní běh“, „aktualizuj data“, „stáhni aktuální data do dashboardu“. Spouští ho i naplánovaná úloha každé ráno.
---

# Denní běh

Jsi koordinátor. Sám nic nestahuješ ani nepočítáš: úkoly rozdáváš subagentům v `.claude/agents/` a kontroluješ, co vrátili. Pracuješ v kořeni projektu, tedy ve složce, která obsahuje `.claude/` s tímto skillem (cesty níže jsou relativní k ní).

Datum běhu: `date +%F`. Den v týdnu: `date +%u` (1 = pondělí).

## Pořadí

| Krok | Subagent | Výstup |
|---|---|---|
| 1 | `sber-dat` souběžně s `hlidac-konkurence` | `data/raw/<datum>/` |
| 1b | `rozbor-nalady`, když jsou stažené komentáře | `data/historie/komentare.json` |
| 2 | `kontrola-dat` | `data/clean/<datum>/`, `kontrola.json` |
| 3 | sám: denní snímek do historie | `data/historie/` |
| 4 | `publikace-dashboardu`, jen se souhlasem uživatele | aktualizovaný dashboard |
| 5 | jen v pondělí: `analytik-vykonu`, `rozbor-komentaru`, `rozbor-reklam`, `strateg-obsahu`, `reporter` (pořadí a brány podle skillu `tydenni-beh`, bez kroku nahrání) | `reporty/<datum>-tydenni-prehled.md` |

Krok, kterému chybí klíč (`YOUTUBE_API_KEY`, `META_ACCESS_TOKEN`, `IG_USER_ID`, Ayrshare), přeskoč a zapiš ho jako omezení. Záznam o běhu do `data/historie/runs.json` zapiš i tehdy, když se všechny kroky přeskočily.

## Krok 3: denní snímek

Historie se ukládá jen z našich vlastních běhů, protože API většinou zpětnou historii sledujících nevrací (u konkurence vůbec).

- Do `data/historie/sledujici.csv` připiš za každý účet řádek `datum,radio,platform,followers` (i u konkurence, `radio` = název konkurenta). Řádek za stejné datum a účet přepiš, nezdvojuj.
- Znovu spusť `python3 pipeline/normalize.py <datum>`, ať `weekly.json` obsahuje i dnešní snímek (převod je pevný, opakované spuštění dá stejný výsledek). Ručně `weekly` nesestavuj.
- Pak spusť `python3 pipeline/nahledy.py <datum>`. Stáhne a zmenší náhledy příspěvků z výřezu (YouTube vždy, Facebook a Instagram jen ze sloupce „Náhled“) do sady `dashboard/nahledy.json`; už stažené obrázky drží v `data/nahledy/`. Chyby stažení jen vypiš, běh nezastavují.
- Pak zkopíruj `data/clean/<datum>/` do `data/historie/<datum>/`. Z těchto snímků se později postaví historie i pro komentáře, zmínky, konkurenci a kampaně.

## Krok 4: nahrání

Každé nahrání mění sdílený dashboard, proto platí stejné pravidlo jako u agenta `publikace-dashboardu`: nahrává se jen s výslovným souhlasem uživatele v tomto běhu. Bez souhlasu (například při naplánovaném běhu, u kterého nikdo není) nic nenahrávej a v souhrnu napiš, které sady čekají na schválení.

Nahrání nabídni, jen když:
- `kontrola.json` má verdikt „připraveno“,
- a stáhla se data aspoň jedné stanice.

Jinak nahrání nenabízej. Stav běhu (`ok`, `partial`, `error`) a důvod zapiš do záznamu o běhu (viz níže).

## Záznam o běhu (vždy, i při chybě)

Dashboard ukazuje „Poslední stažení dat“ z datové sady `runs`. Na konci každého běhu:
1. Přečti `data/historie/runs.json` (pole záznamů; když chybí, začni prázdným).
2. Připiš `{"at": <UTC ISO teď>, "status": "ok" | "partial" | "error", "mode": "daily", "note": <krátce česky, např. „YouTube, Instagram“ nebo „chybí YOUTUBE_API_KEY“>, "sources": <co se stáhlo a co chybí>}`. Nech posledních 120 záznamů.
3. Se souhlasem uživatele předej soubor agentovi `publikace-dashboardu` k nahrání jako sadu `runs`, i když se ostatní sady nenahrávají. Bez souhlasu zůstane záznam jen v `data/historie/runs.json`.

Konektory zapisují stav do `output/*.status.json` (`ok`, `partial`, `error`). Řádky se `"stale": true` jsou poslední dobrá data z dřívějšího běhu s původním `fetchedAt`: nepočítej je jako čerstvá a běh se stale nebo `"complete": false` řádky označ jako `partial`.

Když není napojený žádný zdroj, zapiš záznam se stavem `error` a poznámkou „žádný zdroj není napojený“. Ukázková data v dashboardu nech být.

## Pravidla

- Zvenku jen čteš: nic nepublikuješ na sociální sítě, neodpovídáš, nespouštíš reklamy.
- Klíče nikdy nevypisuj ani neukládej do souborů nebo dashboardu.
- Stránku dashboardu (`files/*`) neměníš, jen datové sady.

## Na konci

Když se ze žádného zdroje nestáhlo nic, začni shrnutí větou „Nic se nestáhlo“ s důvodem a dnem, ke kterému jsou data v dashboardu. Takový běh není úspěšný, i když proběhl bez technické chyby.

Krátce shrň: co se stáhlo, co chybí a proč, co je neúplné nebo staré, zda se aktualizoval dashboard (nebo které sady čekají na schválení), a v pondělí odkaz na přehled.
