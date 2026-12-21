from __future__ import annotations

import sqlite3
import uuid
from pathlib import Path
from typing import Any

from app.db import backup_sqlite_file, connect_db, transaction
from app.domain.validators import (
    normalize_label,
    normalize_memo,
    parse_amount,
    validate_date,
    validate_year_month,
)
from app.errors import (
    CategoryInUseError,
    DomainValidationError,
    DuplicateNameError,
    NotFoundError,
    PaymentMethodInUseError,
)
from app.schemas import (
    CategoryGroupOut,
    CategoryTreeOut,
    LedgerStoreOut,
    MigrateCategoryTarget,
    TransactionInput,
    TransactionOut,
    TransactionType,
)
from app.seed import DEFAULT_CATEGORIES, DEFAULT_PAYMENT_METHODS, utc_now_iso


def _row_to_transaction(row: sqlite3.Row) -> TransactionOut:
    return TransactionOut(
        id=str(row["id"]),
        type=row["type"],
        year=int(row["year"]),
        month=int(row["month"]),
        day=int(row["day"]),
        major_category=str(row["major_category"]),
        minor_category=str(row["minor_category"]),
        memo=str(row["memo"]),
        amount=int(row["amount"]),
        payment_method=str(row["payment_method"]) if row["payment_method"] is not None else None,
        expense_kind=row["expense_kind"],
        created_at=str(row["created_at"]),
        updated_at=str(row["updated_at"]),
    )


class LedgerRepository:
    def __init__(self, db_path: Path, backup_dir: Path) -> None:
        self.db_path = db_path
        self.backup_dir = backup_dir

    def _connect(self) -> sqlite3.Connection:
        return connect_db(self.db_path)

    def _touch_updated_at(self, conn: sqlite3.Connection, timestamp: str) -> None:
        conn.execute(
            "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('updated_at', ?)",
            (timestamp,),
        )

    def _fetch_categories(self, conn: sqlite3.Connection) -> CategoryTreeOut:
        rows = conn.execute(
            """
            SELECT type, major, minor
            FROM categories
            ORDER BY type ASC, major_order ASC, minor_order ASC, id ASC
            """
        ).fetchall()

        grouped: dict[str, dict[str, list[str]]] = {"income": {}, "expense": {}}
        for row in rows:
            tx_type = str(row["type"])
            major = str(row["major"])
            minor = str(row["minor"])
            grouped[tx_type].setdefault(major, []).append(minor)

        return CategoryTreeOut(
            income=[CategoryGroupOut(major=m, minors=ms) for m, ms in grouped["income"].items()],
            expense=[CategoryGroupOut(major=m, minors=ms) for m, ms in grouped["expense"].items()],
        )

    def _fetch_payment_methods(self, conn: sqlite3.Connection) -> list[str]:
        rows = conn.execute(
            "SELECT name FROM payment_methods ORDER BY sort_order ASC, id ASC"
        ).fetchall()
        return [str(r["name"]) for r in rows]

    def _fetch_transactions(
        self, conn: sqlite3.Connection, year: int | None = None, month: int | None = None
    ) -> list[TransactionOut]:
        base_sql = """
            SELECT
                t.id,
                t.type,
                t.year,
                t.month,
                t.day,
                c.major AS major_category,
                c.minor AS minor_category,
                t.memo,
                t.amount,
                pm.name AS payment_method,
                t.expense_kind,
                t.created_at,
                t.updated_at
            FROM transactions t
            JOIN categories c ON t.category_id = c.id
            LEFT JOIN payment_methods pm ON t.payment_method_id = pm.id
        """
        params: list[Any] = []
        clauses: list[str] = []
        if year is not None and month is not None:
            validate_year_month(year, month)
            clauses.append("t.year = ? AND t.month = ?")
            params.extend([year, month])
        elif year is not None:
            validate_year_month(year, 1)
            clauses.append("t.year = ?")
            params.append(year)
        elif month is not None:
            validate_year_month(2026, month)
            clauses.append("t.month = ?")
            params.append(month)

        if clauses:
            base_sql += " WHERE " + " AND ".join(clauses)
        base_sql += " ORDER BY t.year ASC, t.month ASC, t.day ASC, t.created_at ASC, t.id ASC"

        rows = conn.execute(base_sql, params).fetchall()
        return [_row_to_transaction(r) for r in rows]

    def _get_transaction_by_id(self, conn: sqlite3.Connection, tx_id: str) -> TransactionOut | None:
        row = conn.execute(
            """
            SELECT
                t.id,
                t.type,
                t.year,
                t.month,
                t.day,
                c.major AS major_category,
                c.minor AS minor_category,
                t.memo,
                t.amount,
                pm.name AS payment_method,
                t.expense_kind,
                t.created_at,
                t.updated_at
            FROM transactions t
            JOIN categories c ON t.category_id = c.id
            LEFT JOIN payment_methods pm ON t.payment_method_id = pm.id
            WHERE t.id = ?
            """,
            (tx_id,),
        ).fetchone()
        return _row_to_transaction(row) if row else None

    def _build_full_store_in_conn(self, conn: sqlite3.Connection) -> LedgerStoreOut:
        meta_row = conn.execute(
            "SELECT value FROM schema_meta WHERE key = 'updated_at'"
        ).fetchone()
        updated_at = str(meta_row["value"]) if meta_row else utc_now_iso()
        return LedgerStoreOut(
            schema_version=1,
            updated_at=updated_at,
            categories=self._fetch_categories(conn),
            payment_methods=self._fetch_payment_methods(conn),
            transactions=self._fetch_transactions(conn),
        )

    def get_full_store(self) -> LedgerStoreOut:
        conn = self._connect()
        try:
            return self._build_full_store_in_conn(conn)
        finally:
            conn.close()

    def list_transactions(
        self, year: int | None = None, month: int | None = None
    ) -> list[TransactionOut]:
        conn = self._connect()
        try:
            return self._fetch_transactions(conn, year=year, month=month)
        finally:
            conn.close()

    def _resolve_transaction_fields(
        self, conn: sqlite3.Connection, data: TransactionInput
    ) -> tuple[str, int, int, int, int, str, int, int | None, str | None]:
        year, month, day = validate_date(data.year, data.month, data.day)
        amount = parse_amount(data.amount)
        major = normalize_label(data.major_category, "대분류")
        minor = normalize_label(data.minor_category, "소분류")
        memo = normalize_memo(data.memo)

        cat_row = conn.execute(
            "SELECT id FROM categories WHERE type = ? AND major = ? AND minor = ?",
            (data.type, major, minor),
        ).fetchone()
        if not cat_row:
            type_label = "수입" if data.type == "income" else "지출"
            raise DomainValidationError(
                f"선택한 범주({major} > {minor})가 현재 {type_label} 범주 목록에 존재하지 않습니다."
            )
        category_id = int(cat_row["id"])

        if data.type == "income":
            return (data.type, year, month, day, category_id, memo, amount, None, None)

        if not data.payment_method or not data.payment_method.strip():
            raise DomainValidationError("지출 거래에는 결제수단(지출구분)을 선택해 주세요.")
        pm_name = normalize_label(data.payment_method, "결제수단")
        pm_row = conn.execute(
            "SELECT id FROM payment_methods WHERE name = ?",
            (pm_name,),
        ).fetchone()
        if not pm_row:
            raise DomainValidationError(f"선택한 결제수단({pm_name})이 등록되어 있지 않습니다.")

        if data.expense_kind not in ("fixed", "variable"):
            raise DomainValidationError("지출 거래에는 고정지출 또는 변동지출 구분을 선택해 주세요.")

        return (
            data.type,
            year,
            month,
            day,
            category_id,
            memo,
            amount,
            int(pm_row["id"]),
            data.expense_kind,
        )

    def create_transaction(self, data: TransactionInput) -> tuple[TransactionOut, LedgerStoreOut]:
        conn = self._connect()
        try:
            with transaction(conn):
                tx_type, year, month, day, cat_id, memo, amount, pm_id, exp_kind = (
                    self._resolve_transaction_fields(conn, data)
                )
                tx_id = str(uuid.uuid4())
                now = utc_now_iso()
                conn.execute(
                    """
                    INSERT INTO transactions (
                        id, type, year, month, day, category_id, memo, amount,
                        payment_method_id, expense_kind, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (tx_id, tx_type, year, month, day, cat_id, memo, amount, pm_id, exp_kind, now, now),
                )
                self._touch_updated_at(conn, now)
                created = self._get_transaction_by_id(conn, tx_id)
                assert created is not None
                store = self._build_full_store_in_conn(conn)
                return created, store
        finally:
            conn.close()

    def update_transaction(
        self, tx_id: str, data: TransactionInput
    ) -> tuple[TransactionOut, LedgerStoreOut]:
        conn = self._connect()
        try:
            with transaction(conn):
                existing = conn.execute(
                    "SELECT id FROM transactions WHERE id = ?",
                    (tx_id,),
                ).fetchone()
                if not existing:
                    raise NotFoundError("수정하려는 거래 내역을 찾을 수 없습니다.")

                tx_type, year, month, day, cat_id, memo, amount, pm_id, exp_kind = (
                    self._resolve_transaction_fields(conn, data)
                )
                now = utc_now_iso()
                conn.execute(
                    """
                    UPDATE transactions
                    SET type = ?, year = ?, month = ?, day = ?, category_id = ?,
                        memo = ?, amount = ?, payment_method_id = ?, expense_kind = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (tx_type, year, month, day, cat_id, memo, amount, pm_id, exp_kind, now, tx_id),
                )
                self._touch_updated_at(conn, now)
                updated = self._get_transaction_by_id(conn, tx_id)
                assert updated is not None
                store = self._build_full_store_in_conn(conn)
                return updated, store
        finally:
            conn.close()

    def delete_transaction(self, tx_id: str) -> tuple[TransactionOut, LedgerStoreOut]:
        conn = self._connect()
        try:
            with transaction(conn):
                existing = self._get_transaction_by_id(conn, tx_id)
                if not existing:
                    raise NotFoundError("삭제하려는 거래 내역을 찾을 수 없습니다.")
                conn.execute("DELETE FROM transactions WHERE id = ?", (tx_id,))
                self._touch_updated_at(conn, utc_now_iso())
                store = self._build_full_store_in_conn(conn)
                return existing, store
        finally:
            conn.close()

    # -------------------- Category management --------------------

    def add_major_category(
        self, tx_type: TransactionType, major_raw: str, initial_minor_raw: str | None = None
    ) -> tuple[LedgerStoreOut, int]:
        major = normalize_label(major_raw, "대분류")
        minor = (
            normalize_label(initial_minor_raw, "소분류")
            if initial_minor_raw and initial_minor_raw.strip()
            else "기타"
        )
        conn = self._connect()
        try:
            with transaction(conn):
                exists = conn.execute(
                    "SELECT 1 FROM categories WHERE type = ? AND major = ? LIMIT 1",
                    (tx_type, major),
                ).fetchone()
                if exists:
                    raise DuplicateNameError(f"이미 존재하는 대분류({major})입니다.")

                max_order_row = conn.execute(
                    "SELECT COALESCE(MAX(major_order), -1) FROM categories WHERE type = ?",
                    (tx_type,),
                ).fetchone()
                next_major_order = int(max_order_row[0]) + 1
                now = utc_now_iso()
                conn.execute(
                    """
                    INSERT INTO categories (type, major, minor, major_order, minor_order, created_at)
                    VALUES (?, ?, ?, ?, 0, ?)
                    """,
                    (tx_type, major, minor, next_major_order, now),
                )
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), 0
        finally:
            conn.close()

    def add_minor_category(
        self, tx_type: TransactionType, major_raw: str, minor_raw: str
    ) -> tuple[LedgerStoreOut, int]:
        major = normalize_label(major_raw, "대분류")
        minor = normalize_label(minor_raw, "소분류")
        conn = self._connect()
        try:
            with transaction(conn):
                major_row = conn.execute(
                    """
                    SELECT major_order, COALESCE(MAX(minor_order), -1) AS max_minor
                    FROM categories
                    WHERE type = ? AND major = ?
                    GROUP BY major_order
                    """,
                    (tx_type, major),
                ).fetchone()
                if not major_row:
                    raise NotFoundError(f"대분류({major})를 찾을 수 없습니다.")

                dup = conn.execute(
                    "SELECT 1 FROM categories WHERE type = ? AND major = ? AND minor = ?",
                    (tx_type, major, minor),
                ).fetchone()
                if dup:
                    raise DuplicateNameError(f"{major} 안에 이미 존재하는 소분류({minor})입니다.")

                now = utc_now_iso()
                conn.execute(
                    """
                    INSERT INTO categories (type, major, minor, major_order, minor_order, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (tx_type, major, minor, int(major_row["major_order"]), int(major_row["max_minor"]) + 1, now),
                )
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), 0
        finally:
            conn.close()

    def rename_major_category(
        self, tx_type: TransactionType, old_major: str, new_major_raw: str
    ) -> tuple[LedgerStoreOut, int]:
        new_major = normalize_label(new_major_raw, "대분류")
        conn = self._connect()
        try:
            with transaction(conn):
                rows = conn.execute(
                    "SELECT id FROM categories WHERE type = ? AND major = ?",
                    (tx_type, old_major),
                ).fetchall()
                if not rows:
                    raise NotFoundError(f"대분류({old_major})를 찾을 수 없습니다.")

                if old_major == new_major:
                    return self._build_full_store_in_conn(conn), 0

                dup = conn.execute(
                    "SELECT 1 FROM categories WHERE type = ? AND major = ? LIMIT 1",
                    (tx_type, new_major),
                ).fetchone()
                if dup:
                    raise DuplicateNameError(f"이미 존재하는 대분류({new_major})입니다.")

                cat_ids = [int(r["id"]) for r in rows]
                placeholders = ",".join("?" for _ in cat_ids)
                now = utc_now_iso()

                conn.execute(
                    "UPDATE categories SET major = ? WHERE type = ? AND major = ?",
                    (new_major, tx_type, old_major),
                )
                cur = conn.execute(
                    f"UPDATE transactions SET updated_at = ? WHERE category_id IN ({placeholders})",
                    [now, *cat_ids],
                )
                affected = cur.rowcount
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), affected
        finally:
            conn.close()

    def rename_minor_category(
        self, tx_type: TransactionType, major: str, old_minor: str, new_minor_raw: str
    ) -> tuple[LedgerStoreOut, int]:
        new_minor = normalize_label(new_minor_raw, "소분류")
        conn = self._connect()
        try:
            with transaction(conn):
                row = conn.execute(
                    "SELECT id FROM categories WHERE type = ? AND major = ? AND minor = ?",
                    (tx_type, major, old_minor),
                ).fetchone()
                if not row:
                    raise NotFoundError(f"소분류({major} > {old_minor})를 찾을 수 없습니다.")

                if old_minor == new_minor:
                    return self._build_full_store_in_conn(conn), 0

                dup = conn.execute(
                    "SELECT 1 FROM categories WHERE type = ? AND major = ? AND minor = ?",
                    (tx_type, major, new_minor),
                ).fetchone()
                if dup:
                    raise DuplicateNameError(f"{major} 안에 이미 존재하는 소분류({new_minor})입니다.")

                cat_id = int(row["id"])
                now = utc_now_iso()
                conn.execute("UPDATE categories SET minor = ? WHERE id = ?", (new_minor, cat_id))
                cur = conn.execute(
                    "UPDATE transactions SET updated_at = ? WHERE category_id = ?",
                    (now, cat_id),
                )
                affected = cur.rowcount
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), affected
        finally:
            conn.close()

    def delete_major_category(
        self,
        tx_type: TransactionType,
        major: str,
        migrate_to: MigrateCategoryTarget | None = None,
    ) -> tuple[LedgerStoreOut, int]:
        conn = self._connect()
        try:
            with transaction(conn):
                rows = conn.execute(
                    "SELECT id FROM categories WHERE type = ? AND major = ?",
                    (tx_type, major),
                ).fetchall()
                if not rows:
                    raise NotFoundError(f"대분류({major})를 찾을 수 없습니다.")

                major_count = conn.execute(
                    "SELECT COUNT(DISTINCT major) FROM categories WHERE type = ?",
                    (tx_type,),
                ).fetchone()[0]
                if major_count <= 1:
                    raise DomainValidationError("최소 1개 이상의 대분류는 유지되어야 합니다.")

                cat_ids = [int(r["id"]) for r in rows]
                placeholders = ",".join("?" for _ in cat_ids)
                in_use = int(
                    conn.execute(
                        f"SELECT COUNT(*) FROM transactions WHERE category_id IN ({placeholders})",
                        cat_ids,
                    ).fetchone()[0]
                )

                if in_use > 0 and migrate_to is None:
                    raise CategoryInUseError(
                        f"'{major}' 대분류는 현재 {in_use}건의 거래에서 사용 중이어서 바로 삭제할 수 없습니다. "
                        "다른 범주로 이관한 뒤 삭제해 주세요."
                    )

                migrated = 0
                now = utc_now_iso()
                if migrate_to is not None:
                    if migrate_to.major_category == major:
                        raise DomainValidationError(
                            "삭제할 대분류와 다른 대분류를 이관 대상으로 선택해 주세요."
                        )
                    target = conn.execute(
                        "SELECT id FROM categories WHERE type = ? AND major = ? AND minor = ?",
                        (tx_type, migrate_to.major_category, migrate_to.minor_category),
                    ).fetchone()
                    if not target:
                        raise DomainValidationError("이관 대상 범주가 올바르지 않습니다.")
                    target_id = int(target["id"])
                    cur = conn.execute(
                        f"UPDATE transactions SET category_id = ?, updated_at = ? WHERE category_id IN ({placeholders})",
                        [target_id, now, *cat_ids],
                    )
                    migrated = cur.rowcount

                conn.execute(
                    "DELETE FROM categories WHERE type = ? AND major = ?",
                    (tx_type, major),
                )
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), migrated
        finally:
            conn.close()

    def delete_minor_category(
        self,
        tx_type: TransactionType,
        major: str,
        minor: str,
        migrate_to: MigrateCategoryTarget | None = None,
    ) -> tuple[LedgerStoreOut, int]:
        conn = self._connect()
        try:
            with transaction(conn):
                row = conn.execute(
                    "SELECT id FROM categories WHERE type = ? AND major = ? AND minor = ?",
                    (tx_type, major, minor),
                ).fetchone()
                if not row:
                    raise NotFoundError(f"소분류({major} > {minor})를 찾을 수 없습니다.")

                minor_count = conn.execute(
                    "SELECT COUNT(*) FROM categories WHERE type = ? AND major = ?",
                    (tx_type, major),
                ).fetchone()[0]
                if minor_count <= 1:
                    raise DomainValidationError(
                        f"'{major}' 대분류에는 최소 1개의 소분류가 필요합니다. 대분류 삭제를 이용해 주세요."
                    )

                cat_id = int(row["id"])
                in_use = int(
                    conn.execute(
                        "SELECT COUNT(*) FROM transactions WHERE category_id = ?",
                        (cat_id,),
                    ).fetchone()[0]
                )
                if in_use > 0 and migrate_to is None:
                    raise CategoryInUseError(
                        f"'{major} > {minor}' 소분류는 현재 {in_use}건의 거래에서 사용 중이어서 바로 삭제할 수 없습니다. "
                        "다른 범주로 이관한 뒤 삭제해 주세요."
                    )

                migrated = 0
                now = utc_now_iso()
                if migrate_to is not None:
                    if migrate_to.major_category == major and migrate_to.minor_category == minor:
                        raise DomainValidationError(
                            "삭제할 소분류와 다른 범주를 이관 대상으로 선택해 주세요."
                        )
                    target = conn.execute(
                        "SELECT id FROM categories WHERE type = ? AND major = ? AND minor = ?",
                        (tx_type, migrate_to.major_category, migrate_to.minor_category),
                    ).fetchone()
                    if not target:
                        raise DomainValidationError("이관 대상 범주가 올바르지 않습니다.")
                    target_id = int(target["id"])
                    cur = conn.execute(
                        "UPDATE transactions SET category_id = ?, updated_at = ? WHERE category_id = ?",
                        (target_id, now, cat_id),
                    )
                    migrated = cur.rowcount

                conn.execute("DELETE FROM categories WHERE id = ?", (cat_id,))
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), migrated
        finally:
            conn.close()

    # -------------------- Payment method management --------------------

    def add_payment_method(self, name_raw: str) -> tuple[LedgerStoreOut, int]:
        name = normalize_label(name_raw, "결제수단")
        conn = self._connect()
        try:
            with transaction(conn):
                dup = conn.execute(
                    "SELECT 1 FROM payment_methods WHERE name = ?", (name,)
                ).fetchone()
                if dup:
                    raise DuplicateNameError(f"이미 존재하는 결제수단({name})입니다.")

                max_order = conn.execute(
                    "SELECT COALESCE(MAX(sort_order), -1) FROM payment_methods"
                ).fetchone()[0]
                now = utc_now_iso()
                conn.execute(
                    "INSERT INTO payment_methods (name, sort_order, created_at) VALUES (?, ?, ?)",
                    (name, int(max_order) + 1, now),
                )
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), 0
        finally:
            conn.close()

    def rename_payment_method(
        self, old_name: str, new_name_raw: str
    ) -> tuple[LedgerStoreOut, int]:
        new_name = normalize_label(new_name_raw, "결제수단")
        conn = self._connect()
        try:
            with transaction(conn):
                row = conn.execute(
                    "SELECT id FROM payment_methods WHERE name = ?", (old_name,)
                ).fetchone()
                if not row:
                    raise NotFoundError(f"결제수단({old_name})을 찾을 수 없습니다.")

                if old_name == new_name:
                    return self._build_full_store_in_conn(conn), 0

                dup = conn.execute(
                    "SELECT 1 FROM payment_methods WHERE name = ?", (new_name,)
                ).fetchone()
                if dup:
                    raise DuplicateNameError(f"이미 존재하는 결제수단({new_name})입니다.")

                pm_id = int(row["id"])
                now = utc_now_iso()
                conn.execute("UPDATE payment_methods SET name = ? WHERE id = ?", (new_name, pm_id))
                cur = conn.execute(
                    "UPDATE transactions SET updated_at = ? WHERE payment_method_id = ?",
                    (now, pm_id),
                )
                affected = cur.rowcount
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), affected
        finally:
            conn.close()

    def delete_payment_method(
        self, name: str, migrate_to: str | None = None
    ) -> tuple[LedgerStoreOut, int]:
        conn = self._connect()
        try:
            with transaction(conn):
                row = conn.execute(
                    "SELECT id FROM payment_methods WHERE name = ?", (name,)
                ).fetchone()
                if not row:
                    raise NotFoundError(f"결제수단({name})을 찾을 수 없습니다.")

                total_pm = conn.execute("SELECT COUNT(*) FROM payment_methods").fetchone()[0]
                if total_pm <= 1:
                    raise DomainValidationError("최소 1개 이상의 결제수단은 유지되어야 합니다.")

                pm_id = int(row["id"])
                in_use = int(
                    conn.execute(
                        "SELECT COUNT(*) FROM transactions WHERE payment_method_id = ?",
                        (pm_id,),
                    ).fetchone()[0]
                )
                if in_use > 0 and not migrate_to:
                    raise PaymentMethodInUseError(
                        f"'{name}' 결제수단은 현재 {in_use}건의 지출 내역에서 사용 중이어서 바로 삭제할 수 없습니다. "
                        "다른 결제수단으로 이관한 뒤 삭제해 주세요."
                    )

                migrated = 0
                now = utc_now_iso()
                if migrate_to:
                    if migrate_to == name:
                        raise DomainValidationError(
                            "삭제할 결제수단과 다른 결제수단을 선택해 주세요."
                        )
                    target = conn.execute(
                        "SELECT id FROM payment_methods WHERE name = ?", (migrate_to,)
                    ).fetchone()
                    if not target:
                        raise DomainValidationError(
                            f"이관 대상 결제수단({migrate_to})을 찾을 수 없습니다."
                        )
                    cur = conn.execute(
                        "UPDATE transactions SET payment_method_id = ?, updated_at = ? WHERE payment_method_id = ?",
                        (int(target["id"]), now, pm_id),
                    )
                    migrated = cur.rowcount

                conn.execute("DELETE FROM payment_methods WHERE id = ?", (pm_id,))
                self._touch_updated_at(conn, now)
                return self._build_full_store_in_conn(conn), migrated
        finally:
            conn.close()

    # -------------------- Backup Import --------------------

    def import_store_json(self, raw_data: dict[str, Any]) -> tuple[LedgerStoreOut, Path]:
        if not isinstance(raw_data, dict):
            raise DomainValidationError("올바른 가계부 JSON 객체가 아닙니다.")

        now = utc_now_iso()
        categories_map: dict[str, list[tuple[str, list[str]]]] = {"income": [], "expense": []}
        raw_categories = raw_data.get("categories") if isinstance(raw_data.get("categories"), dict) else {}

        for tx_type in ("income", "expense"):
            raw_groups = raw_categories.get(tx_type)
            seen_majors: set[str] = set()
            groups: list[tuple[str, list[str]]] = []
            if isinstance(raw_groups, list):
                for item in raw_groups:
                    if not isinstance(item, dict) or not isinstance(item.get("major"), str):
                        continue
                    try:
                        major = normalize_label(item["major"], "대분류")
                    except DomainValidationError:
                        continue
                    if major in seen_majors:
                        continue
                    seen_majors.add(major)

                    minors: list[str] = []
                    seen_minors: set[str] = set()
                    if isinstance(item.get("minors"), list):
                        for m in item["minors"]:
                            if not isinstance(m, str):
                                continue
                            try:
                                m_clean = normalize_label(m, "소분류")
                            except DomainValidationError:
                                continue
                            if m_clean not in seen_minors:
                                seen_minors.add(m_clean)
                                minors.append(m_clean)
                    if not minors:
                        minors.append("기타")
                    groups.append((major, minors))
            if not groups:
                groups = [(m, list(ms)) for m, ms in DEFAULT_CATEGORIES[tx_type]]
            categories_map[tx_type] = groups

        payment_methods: list[str] = []
        seen_pm: set[str] = set()
        raw_pms = raw_data.get("paymentMethods") or raw_data.get("payment_methods")
        if isinstance(raw_pms, list):
            for pm in raw_pms:
                if isinstance(pm, str):
                    try:
                        pm_clean = normalize_label(pm, "결제수단")
                    except DomainValidationError:
                        continue
                    if pm_clean not in seen_pm:
                        seen_pm.add(pm_clean)
                        payment_methods.append(pm_clean)
        if not payment_methods:
            payment_methods = list(DEFAULT_PAYMENT_METHODS)

        raw_txs = raw_data.get("transactions")
        if raw_txs is not None and not isinstance(raw_txs, list):
            raise DomainValidationError("거래 목록(transactions)은 배열 형태여야 합니다.")

        def ensure_cat(tx_type: str, major: str, minor: str) -> None:
            for m, ms in categories_map[tx_type]:
                if m == major:
                    if minor not in ms:
                        ms.append(minor)
                    return
            categories_map[tx_type].append((major, [minor]))

        prepared_txs: list[dict[str, Any]] = []
        seen_ids: set[str] = set()
        for idx, item in enumerate(raw_txs or []):
            if not isinstance(item, dict):
                raise DomainValidationError(f"{idx + 1}번째 거래 항목이 올바른 객체가 아닙니다.")

            raw_type = item.get("type") or item.get("kind")
            if raw_type in ("income", "수입"):
                tx_type = "income"
            elif raw_type in ("expense", "지출"):
                tx_type = "expense"
            else:
                raise DomainValidationError(f"{idx + 1}번째 거래의 유형(수입/지출)이 올바르지 않습니다.")

            try:
                y = int(item["year"] if "year" in item else item["y"])
                m = int(item["month"] if "month" in item else item["m"])
                d = int(item["day"] if "day" in item else item["d"])
            except (KeyError, TypeError, ValueError):
                raise DomainValidationError(f"{idx + 1}번째 거래의 날짜 필드가 누락되었거나 올바르지 않습니다.")
            validate_date(y, m, d)

            amount = parse_amount(item.get("amount"))  # type: ignore[arg-type]

            raw_major = item.get("majorCategory") or item.get("major_category") or item.get("major")
            raw_minor = item.get("minorCategory") or item.get("minor_category") or item.get("minor")
            major = (
                normalize_label(str(raw_major), "대분류")
                if raw_major and str(raw_major).strip()
                else ("금융/기타수입" if tx_type == "income" else "기타지출")
            )
            minor = (
                normalize_label(str(raw_minor), "소분류")
                if raw_minor and str(raw_minor).strip()
                else ("기타수입" if tx_type == "income" else "기타")
            )
            ensure_cat(tx_type, major, minor)

            tx_id = str(item.get("id") or "").strip()
            if not tx_id or tx_id in seen_ids:
                tx_id = str(uuid.uuid4())
            seen_ids.add(tx_id)

            memo = normalize_memo(
                item.get("memo")
                if item.get("memo") is not None
                else (item.get("content") if item.get("content") is not None else item.get("description"))
            )
            created_at = str(item.get("createdAt") or item.get("created_at") or now)
            updated_at = str(item.get("updatedAt") or item.get("updated_at") or created_at)

            if tx_type == "income":
                pm_name = None
                exp_kind = None
            else:
                raw_pm = item.get("paymentMethod") or item.get("payment_method") or item.get("method")
                pm_name = (
                    normalize_label(str(raw_pm), "결제수단")
                    if raw_pm and str(raw_pm).strip()
                    else payment_methods[0]
                )
                if pm_name not in payment_methods:
                    payment_methods.append(pm_name)

                raw_kind = item.get("expenseKind") or item.get("expense_kind") or item.get("fixedVariable")
                exp_kind = "fixed" if raw_kind in ("fixed", "고정지출", "고정") else "variable"

            prepared_txs.append(
                {
                    "id": tx_id,
                    "type": tx_type,
                    "year": y,
                    "month": m,
                    "day": d,
                    "major": major,
                    "minor": minor,
                    "memo": memo,
                    "amount": amount,
                    "payment_method": pm_name,
                    "expense_kind": exp_kind,
                    "created_at": created_at,
                    "updated_at": updated_at,
                }
            )

        conn = self._connect()
        try:
            backup_path = backup_sqlite_file(conn, self.backup_dir, reason="import")
            with transaction(conn):
                conn.execute("DELETE FROM transactions")
                conn.execute("DELETE FROM categories")
                conn.execute("DELETE FROM payment_methods")

                cat_id_map: dict[tuple[str, str, str], int] = {}
                for tx_type in ("income", "expense"):
                    for major_order, (major, minors) in enumerate(categories_map[tx_type]):
                        for minor_order, minor in enumerate(minors):
                            cur = conn.execute(
                                """
                                INSERT INTO categories (type, major, minor, major_order, minor_order, created_at)
                                VALUES (?, ?, ?, ?, ?, ?)
                                """,
                                (tx_type, major, minor, major_order, minor_order, now),
                            )
                            cat_id_map[(tx_type, major, minor)] = int(cur.lastrowid)

                pm_id_map: dict[str, int] = {}
                for sort_order, pm_name in enumerate(payment_methods):
                    cur = conn.execute(
                        "INSERT INTO payment_methods (name, sort_order, created_at) VALUES (?, ?, ?)",
                        (pm_name, sort_order, now),
                    )
                    pm_id_map[pm_name] = int(cur.lastrowid)

                for tx in prepared_txs:
                    cat_id = cat_id_map[(tx["type"], tx["major"], tx["minor"])]
                    pm_id = pm_id_map[tx["payment_method"]] if tx["payment_method"] else None
                    conn.execute(
                        """
                        INSERT INTO transactions (
                            id, type, year, month, day, category_id, memo, amount,
                            payment_method_id, expense_kind, created_at, updated_at
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            tx["id"],
                            tx["type"],
                            tx["year"],
                            tx["month"],
                            tx["day"],
                            cat_id,
                            tx["memo"],
                            tx["amount"],
                            pm_id,
                            tx["expense_kind"],
                            tx["created_at"],
                            tx["updated_at"],
                        ),
                    )

                self._touch_updated_at(conn, now)
                store = self._build_full_store_in_conn(conn)
                return store, backup_path
        finally:
            conn.close()
