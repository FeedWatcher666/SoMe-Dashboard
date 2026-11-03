"""Společné volání Meta Graph API pro ig_discovery.py a ad_library.py (jen standardní knihovna)."""
import json
import os
import socket
import time
import urllib.error
import urllib.parse
import urllib.request

VERSION = os.environ.get("META_API_VERSION", "v21.0")
GRAPH = f"https://graph.facebook.com/{VERSION}"
RETRIES = 3


def get_url(url, opener=urllib.request.urlopen, sleep=time.sleep):
    """Výpadek sítě, časový limit, 429 a 5xx zkusí znovu (nejvýš RETRIES pokusů), pak RuntimeError."""
    for attempt in range(1, RETRIES + 1):
        try:
            with opener(url, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            try:
                err = json.loads(body)["error"]
                msg = f"{err.get('message')} (kód {err.get('code')})"
            except (ValueError, KeyError, TypeError):
                msg = body[:300]
            if (e.code == 429 or e.code >= 500) and attempt < RETRIES:
                sleep(2 ** attempt)
                continue
            raise RuntimeError(f"Meta API {e.code}: {msg}") from None
        except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError) as e:
            if attempt < RETRIES:
                sleep(2 ** attempt)
                continue
            raise RuntimeError(f"Meta API nedostupné po {RETRIES} pokusech: {getattr(e, 'reason', e)}") from None
        except ValueError as e:
            raise RuntimeError(f"Meta API vrátilo neplatnou odpověď: {e}") from None


def write_json_atomic(path, data, **kw):
    """Zapíše JSON přes dočasný soubor a přejmenování, takže se nikdy nečte napůl zapsaný výstup."""
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, **kw)
    os.replace(tmp, path)


def is_placeholder(v):
    """Prázdná hodnota nebo zástupný text z config.json („DOPLNIT“, „@DOPLNIT“)."""
    return v is None or not str(v).strip() or "DOPLNIT" in str(v).upper()


def get(path, params, token):
    return get_url(f"{GRAPH}/{path}?" + urllib.parse.urlencode({**params, "access_token": token}))


def token_or_exit():
    token = os.environ.get("META_ACCESS_TOKEN")
    if not token:
        raise SystemExit("Chybí META_ACCESS_TOKEN. Postup je v README.md.")
    return token
