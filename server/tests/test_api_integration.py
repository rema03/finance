from __future__ import annotations

from pathlib import Path
from typing import Callable

from fastapi.testclient import TestClient

from app.db import connect_db


def test_health_static_spa_and_api_404(make_client: Callable[..., TestClient]) -> None:
    client = make_client(with_web_dist=True)

    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["ok"] is True

    # Unknown API route must return JSON 404, NOT SPA index.html
    api_404 = client.get("/api/v1/does-not-exist")
    assert api_404.status_code == 404
    assert api_404.json()["code"] == "NOT_FOUND"

    # Static web dist serving
    root_res = client.get("/")
    assert root_res.status_code == 200
    assert "지민 가계부" in root_res.text

    manifest_res = client.get("/manifest.webmanifest")
    assert manifest_res.status_code == 200
    assert "지민 가계부" in manifest_res.text


def test_sqlite_pragmas_and_full_ledger_crud_and_migrations(
    authed_client: tuple[TestClient, str], tmp_path: Path
) -> None:
    client, _token = authed_client

    # Verify WAL & foreign_keys pragma
    conn = connect_db(tmp_path / "finance.db")
    try:
        assert conn.execute("PRAGMA foreign_keys;").fetchone()[0] == 1
        assert str(conn.execute("PRAGMA journal_mode;").fetchone()[0]).lower() == "wal"
    finally:
        conn.close()

    # 1. Create expense with blank memo & comma amount
    create_res = client.post(
        "/api/v1/transactions",
        json={
            "type": "expense",
            "year": 2026,
            "month": 12,
            "day": 5,
            "majorCategory": "식비",
            "minorCategory": "외식",
            "memo": "   ",
            "amount": "24,500",
            "paymentMethod": "신용카드",
            "expenseKind": "variable",
        },
    )
    assert create_res.status_code == 201
    tx = create_res.json()["transaction"]
    assert tx["memo"] == "내용 없음"
    assert tx["amount"] == 24500
    assert tx["expenseKind"] == "variable"
    tx_id = tx["id"]

    # 2. Query /transactions, /summary, /calendar
    list_res = client.get("/api/v1/transactions", params={"year": 2026, "month": 12})
    assert list_res.status_code == 200
    assert len(list_res.json()["transactions"]) == 1

    summary_res = client.get("/api/v1/summary", params={"year": 2026, "month": 12})
    assert summary_res.status_code == 200
    assert summary_res.json()["expenseTotal"] == 24500
    assert summary_res.json()["variableExpenseTotal"] == 24500

    cal_res = client.get("/api/v1/calendar", params={"year": 2026, "month": 12})
    assert cal_res.status_code == 200
    assert cal_res.json()["daysInMonth"] == 31

    # 3. Category management: add -> use -> block delete (409) -> rename -> migrate delete
    assert (
        client.post(
            "/api/v1/categories/major",
            json={"type": "expense", "major": "반려동물", "initialMinor": "사료"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/categories/minor",
            json={"type": "expense", "major": "반려동물", "minor": "병원비"},
        ).status_code
        == 200
    )

    # Update transaction to fixed expense in 반려동물 > 사료
    patch_fixed = client.patch(
        f"/api/v1/transactions/{tx_id}",
        json={
            "type": "expense",
            "year": 2026,
            "month": 12,
            "day": 5,
            "majorCategory": "반려동물",
            "minorCategory": "사료",
            "memo": "고양이 사료",
            "amount": "45,000",
            "paymentMethod": "신용카드",
            "expenseKind": "fixed",
        },
    )
    assert patch_fixed.status_code == 200
    assert patch_fixed.json()["transaction"]["expenseKind"] == "fixed"

    # Deleting in-use minor/major without migrateTo must fail with 409
    blocked_minor = client.request(
        "DELETE",
        "/api/v1/categories/minor",
        json={"type": "expense", "major": "반려동물", "minor": "사료"},
    )
    assert blocked_minor.status_code == 409
    assert blocked_minor.json()["code"] == "CATEGORY_IN_USE"

    blocked_major = client.request(
        "DELETE",
        "/api/v1/categories/major",
        json={"type": "expense", "major": "반려동물"},
    )
    assert blocked_major.status_code == 409

    # Rename minor & major updates linked transaction automatically
    rename_minor = client.patch(
        "/api/v1/categories/minor",
        json={"type": "expense", "major": "반려동물", "oldMinor": "사료", "newMinor": "간식/사료"},
    )
    assert rename_minor.status_code == 200
    assert rename_minor.json()["affectedTransactions"] == 1

    rename_major = client.patch(
        "/api/v1/categories/major",
        json={"type": "expense", "oldMajor": "반려동물", "newMajor": "펫케어"},
    )
    assert rename_major.status_code == 200
    assert rename_major.json()["affectedTransactions"] == 1
    assert rename_major.json()["store"]["transactions"][0]["majorCategory"] == "펫케어"
    assert rename_major.json()["store"]["transactions"][0]["minorCategory"] == "간식/사료"

    # Migrate and delete major category
    migrated_del = client.request(
        "DELETE",
        "/api/v1/categories/major",
        json={
            "type": "expense",
            "major": "펫케어",
            "migrateTo": {"majorCategory": "기타지출", "minorCategory": "기타"},
        },
    )
    assert migrated_del.status_code == 200
    assert migrated_del.json()["affectedTransactions"] == 1
    assert migrated_del.json()["store"]["transactions"][0]["majorCategory"] == "기타지출"

    # 4. Payment method add -> rename -> blocked delete -> migrate delete
    assert client.post("/api/v1/payment-methods", json={"name": "지역화폐"}).status_code == 200
    assert (
        client.patch(
            f"/api/v1/transactions/{tx_id}",
            json={
                "type": "expense",
                "year": 2026,
                "month": 12,
                "day": 5,
                "majorCategory": "기타지출",
                "minorCategory": "기타",
                "memo": "고양이 사료",
                "amount": 45000,
                "paymentMethod": "지역화폐",
                "expenseKind": "fixed",
            },
        ).status_code
        == 200
    )

    pm_blocked = client.request("DELETE", "/api/v1/payment-methods", json={"name": "지역화폐"})
    assert pm_blocked.status_code == 409
    assert pm_blocked.json()["code"] == "PAYMENT_METHOD_IN_USE"

    pm_renamed = client.patch(
        "/api/v1/payment-methods", json={"oldName": "지역화폐", "newName": "서울페이"}
    )
    assert pm_renamed.status_code == 200
    assert pm_renamed.json()["affectedTransactions"] == 1

    pm_migrated = client.request(
        "DELETE",
        "/api/v1/payment-methods",
        json={"name": "서울페이", "migrateTo": "현금"},
    )
    assert pm_migrated.status_code == 200
    assert pm_migrated.json()["affectedTransactions"] == 1
    assert pm_migrated.json()["store"]["transactions"][0]["paymentMethod"] == "현금"

    # 5. Switch expense -> income clears paymentMethod & expenseKind
    to_income = client.patch(
        f"/api/v1/transactions/{tx_id}",
        json={
            "type": "income",
            "year": 2026,
            "month": 12,
            "day": 10,
            "majorCategory": "근로소득",
            "minorCategory": "급여",
            "memo": "12월 급여",
            "amount": "3,500,000",
            "paymentMethod": "현금",
            "expenseKind": "fixed",
        },
    )
    assert to_income.status_code == 200
    inc_tx = to_income.json()["transaction"]
    assert inc_tx["type"] == "income"
    assert inc_tx["paymentMethod"] is None
    assert inc_tx["expenseKind"] is None

    # 6. Export & Import with auto SQLite backup
    export_res = client.get("/api/v1/backup/export")
    assert export_res.status_code == 200
    exported = export_res.json()
    assert len(exported["transactions"]) == 1

    # Import legacy-shaped JSON payload
    import_res = client.post(
        "/api/v1/backup/import",
        json={
            "data": {
                "transactions": [
                    {
                        "type": "expense",
                        "y": 2024,
                        "m": 2,
                        "d": 29,
                        "major": "신규범주",
                        "minor": "윤년지출",
                        "content": "",
                        "amount": "12,000",
                        "method": "애플페이",
                        "fixedVariable": "고정지출",
                    }
                ]
            }
        },
    )
    assert import_res.status_code == 200
    assert import_res.json()["backupCreated"] is True
    imported_store = import_res.json()["store"]
    assert len(imported_store["transactions"]) == 1
    assert imported_store["transactions"][0]["memo"] == "내용 없음"
    assert imported_store["transactions"][0]["paymentMethod"] == "애플페이"
    assert imported_store["transactions"][0]["expenseKind"] == "fixed"
    backup_files = list((tmp_path / "backups").glob("finance-backup-*.db"))
    assert len(backup_files) == 1

    # 7. Delete transaction
    del_tx_id = imported_store["transactions"][0]["id"]
    del_res = client.delete(f"/api/v1/transactions/{del_tx_id}")
    assert del_res.status_code == 200
    assert del_res.json()["store"]["transactions"] == []
