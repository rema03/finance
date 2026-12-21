from __future__ import annotations

import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from app.seed import seed_defaults_if_empty

SCHEMA_VERSION = "1"

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS schema_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_config (
    id             INTEGER PRIMARY KEY CHECK (id = 1),
    password_hash  TEXT NOT NULL,
    session_secret TEXT NOT NULL,
    updated_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    type        TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    major       TEXT NOT NULL,
    minor       TEXT NOT NULL,
    major_order INTEGER NOT NULL DEFAULT 0,
    minor_order INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    UNIQUE (type, major, minor)
);

CREATE TABLE IF NOT EXISTS payment_methods (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    id                TEXT PRIMARY KEY,
    type              TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    year              INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2100),
    month             INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    day               INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
    category_id       INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    memo              TEXT NOT NULL DEFAULT '내용 없음',
    amount            INTEGER NOT NULL CHECK (amount >= 0),
    payment_method_id INTEGER REFERENCES payment_methods(id) ON DELETE RESTRICT,
    expense_kind      TEXT CHECK (expense_kind IN ('fixed', 'variable')),
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    CHECK (
        (type = 'income' AND payment_method_id IS NULL AND expense_kind IS NULL)
        OR
        (type = 'expense' AND payment_method_id IS NOT NULL AND expense_kind IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_transactions_ym_day
    ON transactions (year, month, day, created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_category
    ON transactions (category_id);
CREATE INDEX IF NOT EXISTS idx_transactions_payment_method
    ON transactions (payment_method_id);
"""


def connect_db(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=5.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    return conn


@contextmanager
def transaction(conn: sqlite3.Connection) -> Iterator[sqlite3.Cursor]:
    cursor = conn.cursor()
    cursor.execute("BEGIN IMMEDIATE")
    try:
        yield cursor
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    else:
        if conn.in_transaction:
            conn.execute("COMMIT")
    finally:
        cursor.close()


def init_db(db_path: Path) -> None:
    conn = connect_db(db_path)
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
        with transaction(conn):
            for statement in [s.strip() for s in SCHEMA_SQL.split(";") if s.strip()]:
                conn.execute(statement)

            conn.execute(
                "INSERT OR IGNORE INTO schema_meta (key, value) VALUES ('schema_version', ?)",
                (SCHEMA_VERSION,),
            )
            conn.execute(
                "INSERT OR IGNORE INTO schema_meta (key, value) VALUES ('session_secret', ?)",
                (secrets.token_hex(32),),
            )
            seed_defaults_if_empty(conn)
    finally:
        conn.close()


def get_or_create_db_session_secret(conn: sqlite3.Connection) -> str:
    row = conn.execute(
        "SELECT value FROM schema_meta WHERE key = 'session_secret'"
    ).fetchone()
    if row and len(row["value"]) >= 32:
        return str(row["value"])

    auth_row = conn.execute(
        "SELECT session_secret FROM auth_config WHERE id = 1"
    ).fetchone()
    if auth_row and len(auth_row["session_secret"]) >= 32:
        secret = str(auth_row["session_secret"])
    else:
        secret = secrets.token_hex(32)

    with transaction(conn):
        conn.execute(
            "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('session_secret', ?)",
            (secret,),
        )
    return secret


def backup_sqlite_file(conn: sqlite3.Connection, backup_dir: Path, reason: str = "import") -> Path:
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
    safe_reason = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in reason)
    backup_path = backup_dir / f"finance-backup-{stamp}-{safe_reason}.db"

    dest_conn = sqlite3.connect(str(backup_path))
    try:
        conn.backup(dest_conn)
    finally:
        dest_conn.close()
    return backup_path
