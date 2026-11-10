# TrendWatcher

Radar vznikajících kreativních trendů, odděleně pro WORLD, CZ a SK. Běží lokálně bez instalace (Python 3.9+, jen standardní knihovna). V dashboardu je na záložce TrendWatcher v horním menu.

## Spuštění

```bash
python3 trendwatcher/cli.py doctor                    # stav databáze a zdrojů
python3 trendwatcher/cli.py sablona tabulka.xlsx      # prázdná vyplňovací tabulka pro redaktory
python3 trendwatcher/cli.py import tabulka.xlsx       # ruční import .xlsx, CSV nebo JSON
python3 trendwatcher/cli.py watchlist autori.csv      # autoři sledovaní v trhu
python3 trendwatcher/cli.py cards karty.csv           # kreativní rozbor a nápady pro rádia
python3 trendwatcher/cli.py collect --market WORLD    # YouTube, jen objevování, potřebuje YOUTUBE_API_KEY
python3 trendwatcher/cli.py detect --market CZ        # skóre a fáze trendů
python3 trendwatcher/cli.py transfers                 # přenos mezi trhy
python3 trendwatcher/cli.py report --week 2026-W45    # týdenní report (bez --week poslední uzavřený týden)
python3 trendwatcher/cli.py export                    # data pro dashboard
python3 trendwatcher/cli.py demo                      # SYNTHETIC DEMO v oddělené databázi, s --demo fungují i ostatní příkazy
```

Výstupy jsou v `data/trendwatcher/` a necommitují se: databáze `radar.sqlite`, reporty `reports/`, export `dashboard/trendwatcher.json`. Demo data žijí zvlášť v `demo.sqlite` a `reports-demo/`, takže se s ostrými nemůžou smíchat.

## Ruční import

Redaktoři vyplňují tabulku `examples/sber_trendu.xlsx` (znovu ji vyrobí `cli.py sablona`). Má list Návod, popis sloupců a tři vyplňovací listy: Příspěvky, Karty trendů a Sledovaní autoři. Hlavičky jsou česky, povinné mají hvězdičku. Trh, síť, typ trendu, placenost, ověření, původ a náročnost se vybírají z nabídky. Příkazy `import`, `cards` a `watchlist` čtou z tabulky každý svůj list a české hodnoty převedou na kódy importu. Datum a čas z tabulky se berou jako pražský čas. Chyby hlásí se skutečným číslem řádku v Excelu. Popis sloupců je v `radar/sablona.py` a sdílí ho generátor i import.

Pro CSV je šablona `examples/import_template.csv`. Povinné sloupce: `trend`, `url`, `platform`, `market`, `creator`. Sloupec `trend` je pojmenování od redaktora; ve fázi 1 se příspěvky do trendů neshlukují samy. Prázdné metriky znamenají „neznámé“, ne nulu. Vadné řádky se vypíší a přeskočí, opakovaný import nic nezdvojí. Výslovně vyplněná metadata opravuje, prázdnými nemaže známá data; původní a nové hodnoty ukládá do SQLite `post_corrections`. Stejný snímek může opravit jen dodané metriky bez smazání ostatních.

Volitelný sloupec `origin_type` říká, jestli je příspěvek `original`, `adaptation` nebo `copy`.

## Watchlisty a karty trendů

- **Watchlist** (`examples/watchlist_template.csv`) se vede zvlášť pro každý trh. Povinné jsou `creator`, `market` a `platform`. Název autora musí odpovídat sloupci `creator` v importu příspěvků. Datum zařazení se při opakovaném importu nemění a historie začíná tímto dnem. Watchlist je zatím seznam, čísla do něj přicházejí z ručního importu, ne automatický refresh.
- **Karta trendu** (`examples/trend_card_template.csv`) doplňuje k existujícímu trendu Creative DNA a nápad pro rádia. Vyplňuje je redaktor. Bez přístupu k videím systém nic z toho neodvozuje a prázdné pole zůstává „Nevyplněno“. Kontrola práv je povinná u každého nápadu a nejde vypnout.

## Zdroje

Stav a pravidla každého zdroje jsou v `config/sources.json`, trhy v `config/markets.json`, váhy a prahy v `config/scoring.json`.

| Zdroj | Stav | Do skóre |
|---|---|---|
| Ruční import | Aktivní | Ano |
| YouTube Data API | Omezeno pravidly: jen objevování, mazání po 30 dnech | Ne |
| TikTok Research API | Nedostupné bez schválení | Ne |
| TikTok Creative Center, Instagram, Facebook | Ručně, přes import | Ano, přes import |
| Google Trends | Ručně, doplňkový signál zájmu | Ne |
| Placení poskytovatelé | Čeká na přístup a licenci | Ne |

YouTube se do skóre nedostane záměrně. Pravidla API (Developer Policies III.E.4.h a III.E.2) zakazují z dat API tvořit odvozené metriky a slučovat je napříč vlastníky obsahu, III.E.4.b/d omezuje uložení na 30 dní. Výjimku může přinést audit a povolení podle III.L.

## Odchylky od zadání

| Zadání | Tady | Proč |
|---|---|---|
| PostgreSQL | SQLite | V prostředí není server ani Docker |
| FastAPI a React | CLI a stránka v dashboardu | Bez instalace závislostí, schváleno volbou „V tomto projektu“ |
| YAML | JSON | Standardní knihovna |
| GitHub Actions | Zatím ruční spouštění | Stav v SQLite a nahrávání do dashboardu vyžaduje souhlas |

## Fáze

- **1 (hotovo):** oddělené trhy, import, YouTube objevování, skóre, fáze, přenos, týdenní report, stránky v dashboardu.
- **2 (rozpracováno):** hotové jsou watchlisty, neobvyklá videa, okna 3/7/30/90 dní, graf růstu, karta trendu s Creative DNA a nápady pro rádia, vše s ručním vstupem. Zbývá automatické shlukování, novost a knihovna mechanik.
- **3:** automatické běhy, fronta ke kontrole, zpětná vazba redakcí, změny proti minulému týdnu, alerty.
- **4:** placení poskytovatelé, verzování feedů.

Testy: `python3 tests/test_trendwatcher.py`. Scénář 5 (fáze 2) a 15 (fáze 4) jsou přeskočené, protože funkce ještě neexistují.
