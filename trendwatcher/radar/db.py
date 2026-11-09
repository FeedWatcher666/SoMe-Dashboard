"""SQLite úložiště. Chybějící hodnota je NULL, nikdy nula. Čas se ukládá v UTC (ISO 8601)."""
import json
import os
import sqlite3
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
TW = os.path.dirname(HERE)
ROOT = os.path.dirname(TW)
MARKETS = ("WORLD", "CZ", "SK")

SCHEMA = """
CREATE TABLE IF NOT EXISTS source_runs (
  id INTEGER PRIMARY KEY, source_id TEXT NOT NULL, market TEXT, country TEXT, started_at TEXT NOT NULL, finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('ok','degraded','error')), records INTEGER, note TEXT);
CREATE TABLE IF NOT EXISTS creators (key TEXT PRIMARY KEY, platform TEXT NOT NULL, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY, platform TEXT NOT NULL, canonical_url TEXT NOT NULL UNIQUE, creator_key TEXT NOT NULL REFERENCES creators(key),
  published_at TEXT, duration_seconds REAL, content_format TEXT NOT NULL DEFAULT 'unknown', title TEXT, hashtags TEXT, audio_id TEXT,
  audio_rights TEXT NOT NULL DEFAULT 'unknown', source_id TEXT NOT NULL, scoring_allowed INTEGER NOT NULL,
  sponsored_status TEXT NOT NULL DEFAULT 'unknown', verified INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS post_markets (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, market TEXT NOT NULL CHECK (market IN ('WORLD','CZ','SK','UNKNOWN')),
  country TEXT NOT NULL DEFAULT '', market_confidence REAL, first_observed_at TEXT NOT NULL, last_observed_at TEXT NOT NULL,
  PRIMARY KEY (post_id, market, country));
CREATE TABLE IF NOT EXISTS snapshots (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, observed_at TEXT NOT NULL, views INTEGER, likes INTEGER, comments INTEGER,
  shares INTEGER, saves INTEGER, source_id TEXT NOT NULL, PRIMARY KEY (post_id, observed_at));
CREATE TABLE IF NOT EXISTS trends (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, kind TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trend_posts (
  trend_id INTEGER NOT NULL REFERENCES trends(id) ON DELETE CASCADE, post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  PRIMARY KEY (trend_id, post_id));
CREATE TABLE IF NOT EXISTS stage_history (
  trend_id INTEGER NOT NULL REFERENCES trends(id) ON DELETE CASCADE, market TEXT NOT NULL, at TEXT NOT NULL, stage TEXT NOT NULL,
  PRIMARY KEY (trend_id, market, at));
CREATE TABLE IF NOT EXISTS watchlist (
  creator_key TEXT NOT NULL, market TEXT NOT NULL CHECK (market IN ('WORLD','CZ','SK')), name TEXT NOT NULL, platform TEXT NOT NULL, profile_url TEXT,
  language TEXT, topic TEXT, followers INTEGER, market_confidence REAL, note TEXT, added_at TEXT NOT NULL, PRIMARY KEY (creator_key, market));
CREATE TABLE IF NOT EXISTS trend_cards (
  trend_id INTEGER PRIMARY KEY REFERENCES trends(id) ON DELETE CASCADE, hook TEXT, structure TEXT, visual_pattern TEXT, audio_pattern TEXT, interaction_mechanic TEXT,
  origin_market TEXT, last_verified_at TEXT, coverage_notes TEXT, radio_concept TEXT, radio_why TEXT, radio_complexity TEXT);
CREATE INDEX IF NOT EXISTS ix_pm_market ON post_markets(market, first_observed_at);
CREATE INDEX IF NOT EXISTS ix_tp_post ON trend_posts(post_id);
CREATE TABLE IF NOT EXISTS post_corrections (
  id INTEGER PRIMARY KEY, post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  corrected_at TEXT NOT NULL, before_json TEXT NOT NULL, after_json TEXT NOT NULL);
"""


def utc(dt=None):
    return (dt or datetime.now(timezone.utc)).astimezone(timezone.utc).isoformat(timespec="seconds")


def parse(ts):
    """Čas nebo datum na UTC datetime; prázdný nebo nečitelný vstup vrací None."""
    if not ts:
        return None
    try:
        d = datetime.fromisoformat(str(ts).strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


def db_path(root, demo=False):
    return os.path.join(root, "data", "trendwatcher", "demo.sqlite" if demo else "radar.sqlite")


def connect(path):
    if path != ":memory:":
        os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.executescript(SCHEMA)
    if not any(c["name"] == "origin_type" for c in conn.execute("PRAGMA table_info(posts)")):  # databáze z verze 0.21
        conn.execute("ALTER TABLE posts ADD COLUMN origin_type TEXT NOT NULL DEFAULT 'unknown'")
    return conn


def config(name):
    with open(os.path.join(TW, "config", name + ".json"), encoding="utf-8") as f:
        return json.load(f)


def write_atomic(path, text):
    """Zápis přes dočasný soubor: při chybě zůstane poslední dobrý výstup."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)
