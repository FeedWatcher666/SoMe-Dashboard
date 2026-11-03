# Napojení YouTube do dashboardu

Skript stáhne veřejná čísla YouTube kanálů (vašich i konkurence) přes oficiální YouTube Data API a připraví je pro záložku Konkurence v dashboardu „Rádia na sítích“. Nepotřebuje žádné knihovny, stačí Python 3, který je na Macu předinstalovaný.

## 1. Klíč k YouTube Data API (jednou, asi 5 minut)

1. Otevřete [Google Cloud Console](https://console.cloud.google.com/) a vytvořte projekt, například „radia-dashboard“.
2. V menu **APIs & Services → Library** vyhledejte **YouTube Data API v3** a klikněte na **Enable**.
3. V **APIs & Services → Credentials** zvolte **Create credentials → API key**.
4. U klíče doporučuji v **Edit API key → API restrictions** povolit jen YouTube Data API v3.

Klíč je zdarma. Denní limit 10 000 jednotek bohatě stačí, jeden kanál spotřebuje asi 3.

## 2. Seznam kanálů

Do `config.json` místo `@DOPLNIT` napište kanály. Funguje:

- @handle, například `@radiokometa`,
- ID kanálu začínající `UC…`,
- celý odkaz, například `https://www.youtube.com/@radiokometa`.

U vašich stanic nastavte `"own": true`. `brand` je název, který se zobrazí v dashboardu.

## 3. Spuštění

```bash
cd youtube-napojeni
export YOUTUBE_API_KEY=váš_klíč
python3 youtube_fetch.py
```

Výsledek je v `output/youtube.json`. Pošlete Claudovi „nahraj YouTube do dashboardu“ a nahradí jím ukázková YouTube data.

Výpočty jde ověřit i bez klíče: `python3 youtube_fetch.py --selftest`.

## Co se počítá

| Ukazatel | Výpočet |
|---|---|
| Sledující | počet odběratelů kanálu. Pokud ho kanál skrývá, zůstane prázdný. |
| Míra interakce | (lajky + komentáře) ÷ zhlédnutí u videí za posledních 30 dní |
| Příspěvky / týden | počet videí za 30 dní ÷ 30 × 7 |
| Růst 30 dní | změna odběratelů proti snímku starému aspoň 30 dní |

**Růst se objeví až po 30 dnech.** YouTube historii odběratelů neposkytuje, proto si skript při každém spuštění ukládá snímek do složky `snapshots/`. Tu nemažte. Nejlépe ho spouštět pravidelně, například každé pondělí.

## Omezení

- YouTube zaokrouhluje počet odběratelů na 3 platné číslice, například 15 200.
- Zhlédnutí a lajky jsou veřejné, ale dosah ani zobrazení u cizích kanálů API nedává. Míra interakce se tu proto počítá ze zhlédnutí, ne z dosahu jako u vašich účtů z Ayrshare.
