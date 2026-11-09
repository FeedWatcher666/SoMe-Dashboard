# Metodika

Startovní konfigurace, ne vědecky ověřený standard. Váhy a prahy jsou v `config/scoring.json`.

## Co se počítá

Skóre se počítá zvlášť pro každý trh a okno, jen z příspěvků se `scoring_allowed=1`.

| Složka | Váha | Výpočet |
|---|---|---|
| Momentum | 25 | Nové příspěvky za den; jediná jednotka společná všem trendům |
| Zrychlení | 20 | Změna počtu příspěvků proti předchozímu oknu, záporná se bere jako 0 |
| Pestrost autorů | 20 | Efektivní počet autorů: 1 ÷ součet čtverců podílů na zhlédnutích |
| Výjimečný výkon | 15 | Medián poměru ke stejně starým příspěvkům téhož autora, potřebuje aspoň 5 srovnání |
| Novost | 10 | Zatím se nepočítá, přijde s klastry |
| Napříč sítěmi | 10 | Počet sítí mínus jedna |

Složky se převádějí na 0 až 1: pořadím v kohortě, má-li aspoň 5 trendů, jinak křivkou `x / (x + k)`. Pestrost a sítě používají vždy křivku, aby nezávisely na tom, co dalšího je v kohortě. Chybějící složka do skóre nevstupuje a váhy se přepočítají. Bez momenta a pestrosti, nebo s méně než 3 příspěvky v okně, skóre nevznikne: stav `insufficient_data`, fáze `unverified`.

## Důvěra

Oddělená od skóre. Průměr šesti částí 0 až 1: počet autorů, počet pozorování na příspěvek, podíl příspěvků se známými zhlédnutími, jistota zařazení do trhu, čerstvost a podíl ručně ověřených. Do reportu jde trend s důvěrou aspoň 40. Slovně: pod 50 nízká, od 50 střední, od 75 vysoká.

## Fáze

| Fáze | Podmínka |
|---|---|
| unverified | Málo dat |
| seed | Pod 3 autory |
| emerging | Aspoň 3 autoři |
| breakout | Aspoň 10 autorů |
| mainstream | Aspoň 30 autorů na 2 a více sítích |
| saturated | Tempo pod polovinou předchozího okna, aspoň 10 autorů |
| declining | Tempo pod polovinou předchozího okna, méně autorů |

Autor se pozná podle názvu bez ohledu na síť, takže crossposting nepřidá nezávislého autora. Dva různí autoři se stejným názvem se tím slijí, což je opatrnější chyba než opačná.

Výpadek zdroje v okně přidá varování `pokles_pokryti` a pokles se pak nevyhlásí.

## Neobvyklá videa

Poměr zhlédnutí videa k mediánu stejně starých videí téhož autora (stáří 0,5 až 2× ve stejném čase), jen ze scorovatelných dat. Potřebuje aspoň 5 srovnání a výsledek aspoň 2×. Video bez této historie se nezobrazí, nedopočítává se. Do skóre jde stejný poměr se stropem 10×.

## Období a graf

Trendy se počítají pro okna 3, 7, 30 a 90 dní. Report používá 7 dní. Graf ukazuje nové příspěvky po dnech a začíná prvním doloženým příspěvkem. Období před ním se nekreslí, zpětná historie neexistuje.

## Přenos

Porovnává první pozorování téhož trendu ve vzorku, nejde o skutečný vznik. `potential_transfer` znamená „zatím nezachyceno v monitorovaném vzorku“, nikdy že trend v trhu není. `early_local_adoption` má méně než 3 místní autory, `confirmed_local_spread` aspoň 3. `local_origin` nemá předchůdce ve světovém vzorku.

U Česka a Slovenska se ukazuje i rozestup mezi nimi. Výchozí trh na kartě zadává redaktor, „nejdřív ve vzorku“ se počítá a může se lišit.

WORLD je známý vzorek zemí z `config/markets.json`, ne celý svět.

## Co metodika neumí

- Trendy nerozpozná sama, pojmenovává je redaktor. Creative DNA i nápady pro rádia také pocházejí od redaktora.
- Nevidí obraz ani nezná práva ke zvuku. Zvuk je jen metadata a `audio_rights` zůstává `unknown`.
- Sledovanost vzorku není sledovanost trhu.
- Shorts v žebříčku YouTube nerozliší.

## Opravy a časová konzistence

Přírůstek zhlédnutí za den zůstává samostatnou diagnostikou. Druhý snímek nepřepíná jednotku momenta, ani se views/den nemíchají s posts/den v jedné percentilové kohortě.

Ruční reimport stejného URL opraví výslovně vyplněného autora, síť, datum publikace, placený stav, ověření, text a jistotu trhu. Prázdná pole známé hodnoty nemažou. Změny mají předchozí a novou hodnotu v `post_corrections`; metriky jsou stále samostatné časované snímky. Dílčí oprava snímku zachová jeho nedodané metriky.

Historický report omezuje pokrytí, běhy zdrojů, příspěvky watchlistu a discovery metriky datem reportu. Budoucí pozorování neobnoví historickou čerstvost. Report ale používá aktuální opravená metadata a aktuální konfiguraci zdrojů; nejde o úplnou rekonstrukci někdejší redakční evidence.
