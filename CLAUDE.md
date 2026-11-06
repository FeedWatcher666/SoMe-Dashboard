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
