"""Smlouva datových sad dashboardu: pole, typy, povolené hodnoty a co smí chybět.

Stejné schéma používá normalize.py při převodu, kontrola dat i testy. Tvar odpovídá
ukázkám v dashboard/ukazkova-data/ a tomu, co čtou výpočty stránky.

Pole: (typ, povinné, povolené hodnoty nebo None). Typy: str, int, num, bool, date, datetime, list.
Povinné pole musí být v řádku a nesmí být null. Nepovinné pole může chybět nebo být null
(N/A), nikdy se nenahrazuje nulou.
"""
import re
from datetime import date, datetime

PLATFORMS = ("Facebook", "Instagram", "TikTok", "YouTube", "X", "Threads")
MEDIA_TYPES = ("photo", "carousel", "reel", "short", "long", "link", "text")
GOALS = ("discovery", "attention", "traffic", "registration", "community", "loyalty")
ACCOUNT_STATUS = ("connected", "expired", "missing", "none")
ER_BASIS = ("reach", "views", "followers")

N = lambda t="num": (t, False, None)  # nepovinné číslo

SCHEMAS = {
    "content": {
        "key": ("id",),
        "fields": {
            "id": ("str", True, None), "radio": ("str", True, None), "account": ("str", False, None), "platform": ("str", True, PLATFORMS),
            "mediaType": ("str", True, MEDIA_TYPES), "goal": ("str", False, GOALS), "format": ("str", False, None),
            "show": ("str", False, None), "moderator": ("str", False, None),
            "published": ("date", True, None), "publishedAt": ("datetime", False, None),  # místní čas publikace
            "title": ("str", False, None), "url": ("str", False, None),
            "followersAtPub": N("int"), "reach": N("int"), "views": N("int"), "nonfollowerReach": N("int"),
            "likes": N("int"), "comments": N("int"), "shares": N("int"), "saves": N("int"),
            "profileVisits": N("int"), "follows": N("int"), "linkClicks": N("int"), "nonfollowerViews": N("int"),
            "durationS": N(), "avgWatchS": N(), "stayedToWatch": N(), "returningShare": N(), "completion": N(),
            "skipRate": N(), "thumbUrl": ("str", False, None),  # míra přeskočení do 3 s (podíl), odkaz na náhled pro nahledy.py
            "cPos": N("int"), "cNeu": N("int"), "cNeg": N("int"), "quotes": ("list", False, None),  # nálada komentářů (historie známek)
            "rLove": N("int"), "rCare": N("int"), "rHaha": N("int"), "rWow": N("int"), "rSad": N("int"), "rAngry": N("int"),  # druhy reakcí, jen Facebook
            "ret3": N(), "ret30": N(), "reactionMin": N(), "prodMinutes": N(), "corrections": N("int"),
            "ai": ("bool", False, None), "paid": ("bool", False, None), "spend": N(),
            "ageHours": N(), "ageDays": N("int"), "fetchedAt": ("datetime", False, None), "source": ("str", False, None),
        },
        # Dosah i zhlédnutí smí chybět (Facebook v archivu nemá dosah); stránka takový příspěvek počítá
        # do počtu a interakcí, ne do měr. Kolik takových je, hlásí kontrola.json → bezJmenovatele.
    },
    "accounts": {
        "key": ("radio", "platform"),
        "fields": {
            "radio": ("str", True, None), "platform": ("str", True, PLATFORMS), "status": ("str", True, ACCOUNT_STATUS),
            "followers": N("int"), "growth30": N(), "growth30Baseline": ("date", False, None), "growth30Days": N("int"),
            "er": N(), "erBasis": ("str", False, ER_BASIS), "posts30": N("int"),
            "uniqueReach": ("list", False, None),  # [{account, from, to, value, source}] z listu „Dosah účtů“
            "fetchedAt": ("datetime", False, None), "stale": ("bool", False, None), "complete": ("bool", False, None), "source": ("str", False, None),
        },
    },
    "competitors": {
        "key": ("brand", "platform"),
        "fields": {
            "brand": ("str", True, None), "platform": ("str", True, PLATFORMS), "followers": N("int"),
            "growth30": N(), "growth30Baseline": ("date", False, None), "growth30Days": N("int"),
            "er": N(), "erBasis": ("str", False, ER_BASIS), "postsWeek": N(),
            "fetchedAt": ("datetime", False, None), "stale": ("bool", False, None), "complete": ("bool", False, None),
            "source": ("str", False, None),
        },
    },
    "weekly": {
        "key": ("radio", "week"),
        "fields": {"radio": ("str", True, None), "week": ("date", True, None), "followers": ("int", True, None)},
    },
    "sources": {
        "key": ("id",),
        "fields": {
            "id": ("str", True, None), "label": ("str", True, None), "phase": ("int", True, None),
            "status": ("str", True, ("connected", "partial", "planned", "error", "stale")),
            "lastComplete": ("date", False, None), "covers": ("str", False, None), "note": ("str", False, None),
            "real": ("bool", False, None),  # řádek z normalize.py; ukázková data pole nemají
        },
    },
    "runs": {
        "key": ("at",),
        "fields": {
            "at": ("datetime", True, None), "status": ("str", True, ("ok", "partial", "error")),
            "mode": ("str", True, None), "note": ("str", False, None), "sources": ("str", False, None),
        },
    },
}

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

# Content carries cumulative counts, durations, costs and nonnegative rates;
# signed changes such as growth30 deliberately remain outside this constraint.
NONNEGATIVE = {
    "content": {field for field, (kind, _, _) in SCHEMAS["content"]["fields"].items() if kind in ("int", "num")},
    "accounts": {"followers", "posts30", "er", "growth30Days"},
    "competitors": {"followers", "postsWeek", "er", "growth30Days"},
    "weekly": {"followers"},
}


def _type_ok(t, v):
    if t == "str":
        return isinstance(v, str)
    if t == "list":
        return isinstance(v, list)
    if t == "bool":
        return isinstance(v, bool)
    if t == "int":
        return isinstance(v, int) and not isinstance(v, bool)
    if t == "num":
        return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and v not in (float("inf"), float("-inf"))
    if t == "date":
        if not (isinstance(v, str) and DATE_RE.match(v[:10])):
            return False
        try:
            date.fromisoformat(v[:10])
            return True
        except ValueError:
            return False
    if t == "datetime":
        try:
            datetime.fromisoformat(str(v).replace("Z", "+00:00"))
            return True
        except ValueError:
            return False
    raise ValueError(t)


def validate(name, rows):
    """Vrátí seznam problémů {sada, radek, pole, problem}. Prázdný seznam = sada odpovídá schématu."""
    spec, out = SCHEMAS[name], []
    if not isinstance(rows, list):
        return [{"sada": name, "radek": None, "pole": None, "problem": "sada není pole řádků"}]
    seen = {}
    for i, r in enumerate(rows):
        if not isinstance(r, dict):
            out.append({"sada": name, "radek": i, "pole": None, "problem": "řádek není objekt"})
            continue
        for f, (t, req, enum) in spec["fields"].items():
            v = r.get(f)
            if v is None:
                if req:
                    out.append({"sada": name, "radek": i, "pole": f, "problem": "povinné pole chybí"})
                continue
            if not _type_ok(t, v):
                out.append({"sada": name, "radek": i, "pole": f, "problem": f"čekán typ {t}, je {type(v).__name__} {str(v)[:30]!r}"})
            elif enum and v not in enum:
                out.append({"sada": name, "radek": i, "pole": f, "problem": f"hodnota {v!r} není povolená"})
            elif f in NONNEGATIVE.get(name, ()) and v < 0:
                out.append({"sada": name, "radek": i, "pole": f, "problem": "počet, doba, náklad nebo míra nesmí být záporné"})
        for group in spec.get("anyOf", []):
            if all(r.get(f) is None for f in group):
                out.append({"sada": name, "radek": i, "pole": "/".join(group), "problem": "chybí všechna pole: " + ", ".join(group)})
        k = tuple(r.get(f) for f in spec["key"])
        if k in seen:
            out.append({"sada": name, "radek": i, "pole": ",".join(spec["key"]), "problem": f"duplicitní klíč, poprvé v řádku {seen[k]}"})
        else:
            seen[k] = i
    return out
