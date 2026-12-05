"""Short-lived local snapshots of public listing searches for provider outages."""
import hashlib
import json
from pathlib import Path
import sqlite3
from contextlib import closing
from time import time


DATABASE = Path(__file__).resolve().parent.parent / ".lifelens-cache" / "listings.sqlite3"
MAX_AGE = 24 * 60 * 60


def key(query):
    return hashlib.sha256(query.encode()).hexdigest()


def save(query, items):
    now = int(time())
    try:
        DATABASE.parent.mkdir(exist_ok=True)
        with closing(sqlite3.connect(DATABASE, timeout=1)) as conn, conn:
            conn.execute("CREATE TABLE IF NOT EXISTS searches (key TEXT PRIMARY KEY, saved INTEGER, items TEXT)")
            conn.execute("DELETE FROM searches WHERE saved <= ? OR key = ?", (now - MAX_AGE, key(query)))
            if items:
                conn.execute("INSERT INTO searches VALUES (?, ?, ?)",
                             (key(query), now, json.dumps(items, ensure_ascii=False)))
            conn.execute("DELETE FROM searches WHERE key IN "
                         "(SELECT key FROM searches ORDER BY saved DESC, rowid DESC LIMIT -1 OFFSET 40)")
    except (OSError, sqlite3.Error):
        pass  # A read-only installation can still serve live results.


def recent(query):
    if not DATABASE.is_file():
        return None
    try:
        with closing(sqlite3.connect(DATABASE, timeout=1)) as conn:
            row = conn.execute("SELECT saved, items FROM searches WHERE key = ? AND saved > ?",
                               (key(query), time() - MAX_AGE)).fetchone()
        if row:
            items = json.loads(row[1])
            if isinstance(items, list) and all(isinstance(i, dict) for i in items):
                return {"status": "cached", "saved_at": row[0], "items": items}
    except (OSError, sqlite3.Error, ValueError):
        pass
    return None
