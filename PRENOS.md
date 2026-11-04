# Přenos do firemního Claude

Návod platí pro větev `radia-na-sitich`. TrendWatcher je ve větvi `trendwatcher` a přenáší se až potom.

Dashboard je typovaný artifact, takže se nepřesouvá. Ve firemním Claude vznikne nový a nahraje se do něj stránka a data. Starý dashboard na osobním účtu se tím nemění.

Přenos jsem ve firemním prostředí nezkoušel. Nevím, jaké tam jsou typy artifactů, konektory ani možnost spouštět příkazy. Kroky proto ověř na místě.

## Co je potřeba předem

| Co | Proč |
|---|---|
| Svolení firmy | Jestli smí do firemního Claude data stanic a jestli se smí napojit Ayrshare, YouTube a Meta |
| Typ artifactu Dashboard | Stránka běží na jeho rozhraní `dash`, jako obyčejná stránka fungovat nebude |
| Přístup ke kódu | Repozitář je na osobním účtu `FeedWatcher666`. Buď firemnímu Claude přístup dej, nebo projekt zkopíruj do firemního repozitáře |
| Pět datových souborů | V gitu nejsou, viz krok 2 |

## Varianta A: jen dashboard

Stačí, když má firemní Claude artifacty. Dashboard ukáže archiv z 3. 11. 2026 a dál se sám neaktualizuje.

### 1. Zabal stránku

Na počítači s tímto projektem, ve větvi `radia-na-sitich`:

```bash
mkdir -p /tmp/radia-balik && cp dashboard/index.html /tmp/radia-balik/
```

```bash
cd /tmp/radia-balik && python3 "$OLDPWD/dashboard/pack.py"
```

Vzniknou `index.json`, `rn.css.json` a `rn.js.json`. Každý musí mít pod 256 kB.

### 2. Připrav data

Stránka čte čtyři sady. Leží v `data/clean/2026-11-03/dashboard/`:

| Sada | Soubor | Velikost |
|---|---|---|
| `content` | `content.json` | 4,9 MB |
| `accounts` | `accounts.json` | 2 kB |
| `sources` | `sources.json` | 1 kB |
| `runs` | `runs.json` | 1 kB |

Soubory zkopíruj bezpečnou firemní cestou, do gitu nepatří. Kdo otevře dashboard, může si je stáhnout. Ostatní sady ze starého dashboardu stránka nečte a nepřenášejí se.

Když soubory nemáš, dají se znovu vytvořit z archivu `Socialni_site_prispevky_2026-11-03.xlsx`:

```bash
python3 pipeline/import_archiv.py ~/Downloads/Socialni_site_prispevky_2026-11-03.xlsx
```

```bash
python3 pipeline/normalize.py 2026-11-03
```

Stanice v `pipeline/config.json` jsou v gitu zástupné hodnoty `DOPLNIT`, předtím je doplň.

### 3. Založ dashboard

Do firemního Claude vlož zadání níž a přilož tři soubory z kroku 1 a čtyři z kroku 2.

> Vytvoř nový dashboard z typu Dashboard s názvem „Rádia na sítích“. Text souborů neměň ani nepřepisuj.
>
> 1. Každý ze čtyř datových souborů nahraj jako asset a zapiš dokumenty `datasets/content`, `datasets/accounts`, `datasets/sources`, `datasets/runs` se `source: {kind: "file", name, url}`, `fixed: true` a `updated: {at, by}`.
> 2. Pole `text` ze souborů `index.json`, `rn.css.json` a `rn.js.json` zapiš do dokumentů `files/index.html`, `files/rn.css` a `files/rn.js`.
> 3. Přečti `data/users/me` dokument `check` a napiš mi výsledek.
>
> Stránka začíná `<meta name="dash-one-writer">`, řiď se tedy pravidly typu pro takovou stránku.

### 4. Ověř

- Otevři dashboard. Přehled má ukázat 4 stanice: Hitrádio, Rádio Blaník, Fajn rádio a Rock radio.
- Projdi Přehled, Analytiku, Listening, Obsah a Reporty, na počítači i na telefonu.
- Nech Claude přečíst dokument `data/users/me/runs`. Všechny čtyři sady mají mít stav `ok`.
- Na starém dashboardu hlásí tento záznam 43 zápisů `stray_write`. Příčinu jsem nerozebíral. Pokud se objeví i tady a stránka funguje, nejde o chybu přenosu.

## Varianta B: celý provoz

Potřebuje Claude Code ve firmě, tedy spouštění příkazů, agenty a skilly. Nejdřív udělej variantu A.

1. Otevři projekt ve větvi `radia-na-sitich`.
2. Přepiš adresu dashboardu na novou v `README.md` a `.claude/agents/publikace-dashboardu.md`.
3. Nainstaluj plugin Ayrshare. Agenti `sber-dat` a `rozbor-komentaru` na něm stojí.
4. Nastav klíče jako proměnné prostředí, nikdy do souborů projektu:

| Proměnná | K čemu |
|---|---|
| `AYRSHARE_API_KEY` | Vlastní účty stanic |
| `YOUTUBE_API_KEY` | Kanály YouTube |
| `META_ACCESS_TOKEN`, `IG_USER_ID` | Instagram a reklamy Meta |

5. Doplň `pipeline/config.json`, `youtube-napojeni/config.json` a `meta-napojeni/config.json`, teď jsou v nich zástupné hodnoty.
6. Znovu založ plánovanou úlohu „Rádia na sítích: denní běh“ na 6:00 se skillem `denni-beh`. Běží jen při otevřené aplikaci.
7. Spusť první běh a ověř mapování polí Ayrshare v `pipeline/ayrshare_mapa.json`. Hodnotu `verified` nastavuje člověk po kontrole.
8. Spusť testy:

```bash
python3 dashboard/tests/run_calc_tests.py
```

```bash
python3 tests/test_pipeline.py
```

```bash
python3 tests/test_archiv.py
```

```bash
python3 tests/test_connectors.py
```

Historie z `data/historie/` se v gitu nepřenese. Pokud má navazovat, zkopíruj složku ručně.

## Pravidla, která musí platit i ve firmě

- Každé nahrání dat do dashboardu potřebuje výslovný souhlas člověka v daném běhu.
- Klíče nepatří do projektu a složka `data/` do gitu.
- Do profilů rádií se nic nepublikuje.
- Neúplné údaje zůstávají prázdné, N/A není nula.

## K rozhodnutí před spuštěním

- **Pravidla YouTube:** `youtube-napojeni/youtube_fetch.py` a agent `hlidac-konkurence` počítají metriky i pro cizí kanály. Pravidla API (III.E.4.h a III.E.2) zakazují tvořit z dat API odvozené metriky a slučovat je napříč vlastníky obsahu. Ve firemním provozu to nech posoudit dřív, než se klíč zapne.
- **Přístup k dashboardu:** starý je sdílený komukoli s odkazem. U nového rozhodni, kdo ho má vidět.
- **Ayrshare:** účet a platba jsou věc firmy, staré přihlášení se nepřenáší.
