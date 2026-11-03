"""Společné volání Meta Graph API pro ig_discovery.py a ad_library.py (jen standardní knihovna)."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request

VERSION = os.environ.get("META_API_VERSION", "v21.0")
GRAPH = f"https://graph.facebook.com/{VERSION}"


def get_url(url):
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        try:
            err = json.loads(body)["error"]
            msg = f"{err.get('message')} (kód {err.get('code')})"
        except (ValueError, KeyError):
            msg = body[:300]
        raise RuntimeError(f"Meta API {e.code}: {msg}") from None


def get(path, params, token):
    return get_url(f"{GRAPH}/{path}?" + urllib.parse.urlencode({**params, "access_token": token}))


def token_or_exit():
    token = os.environ.get("META_ACCESS_TOKEN")
    if not token:
        raise SystemExit("Chybí META_ACCESS_TOKEN. Postup je v README.md.")
    return token
