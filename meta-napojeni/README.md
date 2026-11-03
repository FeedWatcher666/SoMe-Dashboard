# Napojení Instagramu a Meta reklam

V téhle složce jsou dva skripty přes oficiální Meta Graph API. Oba potřebují jen Python 3, který je na Macu předinstalovaný.

| Skript | Co stáhne | Výstup |
|---|---|---|
| `ig_discovery.py` | veřejná čísla instagramových účtů konkurence (i vašich): sledující, posledních 50 příspěvků s lajky a komentáři | `output/instagram.json` |
| `ad_library.py` | aktivní reklamy konkurence na Facebooku a Instagramu doručované v ČR: texty, od kdy běží, platformy, dosah v EU | `output/ads.json` |

Výpočty jde ověřit i bez klíčů: `python3 ig_discovery.py --selftest` a `python3 ad_library.py --selftest`.

## 1. Aplikace a token (jednou)

1. Na [developers.facebook.com](https://developers.facebook.com/) vytvořte aplikaci typu **Business**.
2. **Pro Instagram:**
   - Váš instagramový účet musí být profesionální (firemní nebo tvůrčí) a propojený s facebookovou stránkou.
   - V Graph API Exploreru vygenerujte token s oprávněními `instagram_basic`, `pages_show_list` a `pages_read_engagement`.
   - ID instagramového účtu zjistíte dotazem `me/accounts?fields=instagram_business_account`. To je `IG_USER_ID`.
3. **Pro Ad Library:**
   - Ověřte identitu na [facebook.com/ID](https://www.facebook.com/ID).
   - Potvrďte přístup k Ad Library API na [facebook.com/ads/library/api](https://www.facebook.com/ads/library/api).
   - Pak stačí stejný uživatelský token.
4. Krátkodobý token platí hodiny. Pro pravidelné spouštění si ho vyměňte za dlouhodobý (60 dní), nebo použijte token systémového uživatele v Business Manageru.

Oprávnění a postup se u Meta občas mění. Kdyby se nějaký krok lišil, řiďte se aktuální dokumentací Graph API.

## 2. Seznam účtů

Do `config.json` místo `DOPLNIT` napište:

- u `instagram` jméno účtu, například `@radiokometa`. Funguje jen pro firemní a tvůrčí účty, u osobních API nic nevrátí.
- u `ads` ID facebookové stránky (`pageId`). Najdete ho v Ad Library u stránky v části „Informace o stránce“, nebo v URL `view_all_page_id=`. Místo ID můžete zadat `searchTerms`, tedy hledaný text.

## 3. Spuštění

```bash
cd meta-napojeni
export META_ACCESS_TOKEN=váš_token
export IG_USER_ID=id_vašeho_ig_účtu
python3 ig_discovery.py
python3 ad_library.py
```

Tokeny nikam neukládejte do souborů v projektu.

## Omezení

- **Míra interakce u cizích účtů** se počítá z počtu sledujících, ne z dosahu, protože dosah API nedává. Nesrovnávejte ji proto přímo s vlastní mírou interakce z dosahu.
- **Skryté lajky:** účty, které je skrývají, mají míru interakce prázdnou (N/A), ne nulovou.
- **Růst za 30 dní** se objeví až po 30 dnech spouštění. Skript si ukládá snímky do `snapshots/`, tu složku nemažte.
- **Ad Library** u běžných (nepolitických) reklam ukazuje jen reklamy doručené v EU. Útratu u nich neukazuje.
- **TikTok konkurence** tudy nejde. Jeho výzkumné API je jen pro akademický výzkum.
