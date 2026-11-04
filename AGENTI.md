# Agenti pro „Rádia na sítích“

Práce kolem dashboardu je rozdělená na jednoho koordinátora a deset subagentů. Každý subagent dělá jednu věc, má jen nástroje, které k ní potřebuje, a předává výsledek v souborech. Díky tomu jde každý krok spustit zvlášť a výsledky jde zpětně dohledat.

Výzkumné schopnosti jsou inspirované repem ScrapeCreators/social-media-research-skills, ale data berou z oficiálních API a vašich účtů, ne ze scrapingu.

```
                         tydenni-beh  (koordinátor, skill v hlavní konverzaci)
                                │
   ┌──────────────┬─────────────┴───────┬─────────────────┐   souběžně
1  sber-dat     2 hlidac-konkurence   3 rozbor-reklam       │
   │                                                       │
4  kontrola-dat      brána: „připraveno k analýze“         │
   │                                                       │
5  analytik-vykonu  ║  6 rozbor-komentaru   (souběžně)      │
   │                                                       │
7  strateg-obsahu ──► 8 reporter            9 publikace-dashboardu
                                               brána: souhlas uživatele

   na vyžádání: recyklace-obsahu (nejlepší příspěvky → nové formáty)
```

| Agent | Úkol | Zdroj dat | Smí měnit něco mimo projekt? |
|---|---|---|---|
| **tydenni-beh** (koordinátor) | řídí pořadí, předává zadání, hlídá brány | — | ne |
| **sber-dat** | surová data vlastních účtů a YouTube | Ayrshare (jen čtení), YouTube API | ne |
| **hlidac-konkurence** | čísla konkurence, témata, rozbor účtu na vyžádání | YouTube API, Instagram Business Discovery | ne |
| **rozbor-reklam** | aktivní reklamy konkurence: sdělení, háky, výzvy, jak dlouho běží | Meta Ad Library API | ne |
| **kontrola-dat** | tvar dashboardu, pokrytí, čerstvost, N/A ≠ 0 | soubory | ne |
| **analytik-vykonu** | metriky podle cíle a typu média, srovnatelné příspěvky, trendy, signály | soubory | ne |
| **rozbor-nalady** | známka nálady u nových komentářů, historie pro sentiment v dashboardu | soubory (komentáře ze `sber-dat`) | ne |
| **rozbor-komentaru** | otázky, stížnosti, pochvaly, jazyk publika | Ayrshare komentáře, YouTube komentáře | ne, neodpovídá |
| **strateg-obsahu** | max. 5 obsahových testů s hypotézou a metrikou | soubory | ne |
| **reporter** | týdenní přehled pro vedení v češtině | soubory | ne, nic neodesílá |
| **recyklace-obsahu** | návrhy scénářů, carouselů, vláken a textů z toho, co fungovalo | soubory, přepisy | ne, nepublikuje |
| **publikace-dashboardu** | nahraje čistá data do dashboardu | Artifact | ano, jen po souhlasu |

## Co z repa ScrapeCreators máme a co ne

| Skill z repa | Tady |
|---|---|
| outlier-post-finder | `analytik-vykonu`: index proti mediánu srovnatelných příspěvků podle typu média |
| comment-mining | `rozbor-komentaru`: vlastní účty a YouTube; komentáře konkurence na Instagramu a TikToku ne |
| competitor-social-research, creator-profile-teardown | `hlidac-konkurence`: YouTube a Instagram (firemní a tvůrčí účty); TikTok ne |
| ad-library-teardown | `rozbor-reklam`: Meta ano; Google a LinkedIn bez oficiálního API |
| content-repurposing | `recyklace-obsahu` |
| transcript-intelligence | částečně v `recyklace-obsahu`: z přepisů, které dodáte |
| trend-discovery, social-listening | částečně: hashtagy a YouTube; plně až s nástrojem pro social listening (fáze 3) |
| influencer-prospecting, audience-research, product-demand-research | zatím ne |

## Proč takhle

- **Koordinátor je skill, ne subagent.** Subagenti v Claude Code nemohou spouštět další subagenty. Řídit proto musí hlavní konverzace a skill `tydenni-beh` jí dává postup.
- **Zvenku jen čteme.** Žádný agent nesmí publikovat příspěvky, odpovídat na komentáře, posílat zprávy ani spouštět reklamy. Do sdíleného dashboardu zapisuje jen `publikace-dashboardu`, a to po souhlasu.
- **Osobní údaje:** jména autorů komentářů se neukládají ani necitují.
- **Pravidla metrik jsou v jednom souboru** (`metriky-vyber.md`) a agenti na něj odkazují.
- **Silnější model pro úsudek, rychlejší pro rutinu.** Analýza, strategie, přehled a recyklace běží na stejném modelu jako hlavní konverzace. Sběr, kontrola, konkurence, komentáře, reklamy a nahrání běží na Sonnetu.

## Složky

```
youtube-napojeni/       youtube_fetch.py (kanály), youtube_comments.py (komentáře)
meta-napojeni/          ig_discovery.py (Instagram konkurence), ad_library.py (reklamy)
data/raw/<datum>/       surové exporty
data/clean/<datum>/     sady ve tvaru dashboardu + kontrola.json
data/analyza/<datum>/   peers, trendy, cile, signaly, konkurence, komentare, reklamy, doporuceni
reporty/                týdenní přehledy
navrhy/<datum>/         návrhy recyklovaného obsahu
```

## Jak spustit

- Celý týden: napiš „spusť týdenní běh“ nebo `/tydenni-beh`.
- Jen část, například:
  - „co lidi píšou v komentářích“,
  - „co konkurence propaguje“,
  - „proč roste Rádio Horizont na Instagramu“,
  - „zrecykluj nejlepší příspěvky týdne“.

## Co je potřeba předtím

| Klíč | Pro koho | Návod |
|---|---|---|
| Ayrshare | sber-dat, rozbor-komentaru | `/ayrshare:setup` |
| `YOUTUBE_API_KEY` + kanály v `youtube-napojeni/config.json` | sber-dat, hlidac-konkurence, rozbor-komentaru | `youtube-napojeni/README.md` |
| `META_ACCESS_TOKEN`, `IG_USER_ID` + účty a stránky v `meta-napojeni/config.json` | hlidac-konkurence, rozbor-reklam | `meta-napojeni/README.md` |

Krok bez klíče se přeskočí a v přehledu se objeví jako omezení.
