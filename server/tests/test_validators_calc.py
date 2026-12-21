from __future__ import annotations

import pytest

from app.domain.calculator import build_calendar_month, calculate_monthly_summary
from app.domain.validators import (
    DEFAULT_EMPTY_MEMO,
    get_days_in_month,
    is_leap_year,
    normalize_memo,
    parse_amount,
    validate_date,
)
from app.errors import DomainValidationError
from app.schemas import TransactionOut


def test_leap_year_and_date_validation() -> None:
    assert is_leap_year(2024) is True
    assert is_leap_year(2000) is True
    assert is_leap_year(1900) is False
    assert is_leap_year(2026) is False

    assert get_days_in_month(2024, 2) == 29
    assert get_days_in_month(2026, 2) == 28
    assert get_days_in_month(2026, 4) == 30
    assert get_days_in_month(2026, 12) == 31

    assert validate_date(2024, 2, 29) == (2024, 2, 29)
    with pytest.raises(DomainValidationError):
        validate_date(2026, 2, 29)
    with pytest.raises(DomainValidationError):
        validate_date(2026, 4, 31)
    with pytest.raises(DomainValidationError):
        validate_date(2026, 13, 1)


def test_amount_and_memo_normalization() -> None:
    assert parse_amount(0) == 0
    assert parse_amount("0") == 0
    assert parse_amount("1,250,000") == 1_250_000
    assert parse_amount(" 45,000 ") == 45_000

    for invalid in (-1, "-100", "12.5", "abc", "  ", True, False):
        with pytest.raises(DomainValidationError):
            parse_amount(invalid)  # type: ignore[arg-type]

    assert normalize_memo(None) == DEFAULT_EMPTY_MEMO
    assert normalize_memo("   ") == DEFAULT_EMPTY_MEMO
    assert normalize_memo(" 점심 식사 ") == "점심 식사"


def test_calendar_and_summary_calculation() -> None:
    txs = [
        TransactionOut(
            id="1",
            type="income",
            year=2026,
            month=10,
            day=25,
            major_category="근로소득",
            minor_category="급여",
            memo="월급",
            amount=3_000_000,
            created_at="2026-10-25T09:00:00Z",
            updated_at="2026-10-25T09:00:00Z",
        ),
        TransactionOut(
            id="2",
            type="expense",
            year=2026,
            month=10,
            day=1,
            major_category="주거/통신",
            minor_category="월세/관리비",
            memo="월세",
            amount=650_000,
            payment_method="계좌이체",
            expense_kind="fixed",
            created_at="2026-10-01T09:00:00Z",
            updated_at="2026-10-01T09:00:00Z",
        ),
        TransactionOut(
            id="3",
            type="expense",
            year=2026,
            month=10,
            day=1,
            major_category="식비",
            minor_category="카페/간식",
            memo="커피",
            amount=4_500,
            payment_method="신용카드",
            expense_kind="variable",
            created_at="2026-10-01T10:00:00Z",
            updated_at="2026-10-01T10:00:00Z",
        ),
        TransactionOut(
            id="4",
            type="expense",
            year=2026,
            month=10,
            day=14,
            major_category="식비",
            minor_category="외식",
            memo="저녁",
            amount=35_000,
            payment_method="신용카드",
            expense_kind="variable",
            created_at="2026-10-14T19:00:00Z",
            updated_at="2026-10-14T19:00:00Z",
        ),
    ]

    # 2026-10-01 is Thursday -> Sunday=0..Saturday=6 => weekday=4
    cal = build_calendar_month(txs, 2026, 10)
    assert cal.first_weekday == 4
    assert cal.days_in_month == 31
    assert all(not c.is_current_month for c in cal.weeks[0][:4])
    oct1 = cal.weeks[0][4]
    assert oct1.day == 1
    assert oct1.fixed_expense == 650_000
    assert oct1.variable_expense == 4_500
    assert oct1.expense_total == 654_500
    assert len(oct1.transactions) == 2

    summary = calculate_monthly_summary(txs, 2026, 10)
    assert summary.income_total == 3_000_000
    assert summary.expense_total == 689_500
    assert summary.net_balance == 2_310_500
    assert summary.fixed_expense_total == 650_000
    assert summary.variable_expense_total == 39_500
    assert summary.expense_by_major[0].label == "주거/통신"
    assert summary.expense_by_major[1].label == "식비"
    assert summary.expense_by_minor[0].label == "주거/통신 > 월세/관리비"
    assert summary.expense_by_payment_method[0].label == "계좌이체"
    assert summary.expense_by_payment_method[1].label == "신용카드"
