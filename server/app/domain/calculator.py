from __future__ import annotations

from datetime import date

from app.domain.validators import get_days_in_month, validate_year_month
from app.schemas import (
    CalendarDayCellOut,
    CalendarMonthOut,
    MinorSummaryBreakdownItemOut,
    MonthlySummaryOut,
    SummaryBreakdownItemOut,
    TransactionOut,
)


def sort_transactions(transactions: list[TransactionOut]) -> list[TransactionOut]:
    return sorted(
        transactions,
        key=lambda tx: (tx.year, tx.month, tx.day, tx.created_at, tx.id),
    )


def filter_transactions_by_month(
    transactions: list[TransactionOut], year: int, month: int
) -> list[TransactionOut]:
    validate_year_month(year, month)
    return sort_transactions([tx for tx in transactions if tx.year == year and tx.month == month])


def _to_breakdown_list(
    stats: dict[str, tuple[int, int]], total: int
) -> list[SummaryBreakdownItemOut]:
    items = [
        SummaryBreakdownItemOut(
            label=label,
            amount=amount,
            count=count,
            ratio=(amount / total) if total > 0 else 0.0,
        )
        for label, (amount, count) in stats.items()
    ]
    items.sort(key=lambda item: (-item.amount, item.label))
    return items


def calculate_monthly_summary(
    transactions: list[TransactionOut], year: int, month: int
) -> MonthlySummaryOut:
    monthly = filter_transactions_by_month(transactions, year, month)

    income_total = 0
    expense_total = 0
    fixed_expense_total = 0
    variable_expense_total = 0
    income_count = 0
    expense_count = 0

    expense_major_map: dict[str, tuple[int, int]] = {}
    expense_minor_map: dict[str, tuple[str, str, int, int]] = {}
    payment_method_map: dict[str, tuple[int, int]] = {}
    income_major_map: dict[str, tuple[int, int]] = {}

    for tx in monthly:
        if tx.type == "income":
            income_total += tx.amount
            income_count += 1
            prev_amt, prev_cnt = income_major_map.get(tx.major_category, (0, 0))
            income_major_map[tx.major_category] = (prev_amt + tx.amount, prev_cnt + 1)
            continue

        expense_total += tx.amount
        expense_count += 1
        if tx.expense_kind == "fixed":
            fixed_expense_total += tx.amount
        else:
            variable_expense_total += tx.amount

        prev_amt, prev_cnt = expense_major_map.get(tx.major_category, (0, 0))
        expense_major_map[tx.major_category] = (prev_amt + tx.amount, prev_cnt + 1)

        minor_label = f"{tx.major_category} > {tx.minor_category}"
        if minor_label in expense_minor_map:
            maj, min_, m_amt, m_cnt = expense_minor_map[minor_label]
            expense_minor_map[minor_label] = (maj, min_, m_amt + tx.amount, m_cnt + 1)
        else:
            expense_minor_map[minor_label] = (tx.major_category, tx.minor_category, tx.amount, 1)

        method_name = tx.payment_method or "미지정"
        pm_amt, pm_cnt = payment_method_map.get(method_name, (0, 0))
        payment_method_map[method_name] = (pm_amt + tx.amount, pm_cnt + 1)

    expense_by_minor = [
        MinorSummaryBreakdownItemOut(
            label=label,
            major_category=maj,
            minor_category=min_,
            amount=amount,
            count=count,
            ratio=(amount / expense_total) if expense_total > 0 else 0.0,
        )
        for label, (maj, min_, amount, count) in expense_minor_map.items()
    ]
    expense_by_minor.sort(key=lambda item: (-item.amount, item.label))

    return MonthlySummaryOut(
        year=year,
        month=month,
        income_total=income_total,
        expense_total=expense_total,
        net_balance=income_total - expense_total,
        fixed_expense_total=fixed_expense_total,
        variable_expense_total=variable_expense_total,
        transaction_count=len(monthly),
        income_count=income_count,
        expense_count=expense_count,
        expense_by_major=_to_breakdown_list(expense_major_map, expense_total),
        expense_by_minor=expense_by_minor,
        expense_by_payment_method=_to_breakdown_list(payment_method_map, expense_total),
        income_by_major=_to_breakdown_list(income_major_map, income_total),
    )


def build_calendar_month(
    transactions: list[TransactionOut], year: int, month: int
) -> CalendarMonthOut:
    validate_year_month(year, month)
    days_in_month = get_days_in_month(year, month)
    # Python date.weekday(): Mon=0..Sun=6 -> Sunday=0..Saturday=6
    first_weekday = (date(year, month, 1).weekday() + 1) % 7
    monthly = filter_transactions_by_month(transactions, year, month)

    by_day: dict[int, list[TransactionOut]] = {}
    for tx in monthly:
        by_day.setdefault(tx.day, []).append(tx)

    cells: list[CalendarDayCellOut] = []
    for idx in range(first_weekday):
        cells.append(CalendarDayCellOut(is_current_month=False, weekday=idx))

    for day in range(1, days_in_month + 1):
        day_txs = by_day.get(day, [])
        fixed_expense = 0
        variable_expense = 0
        income_total = 0
        for tx in day_txs:
            if tx.type == "income":
                income_total += tx.amount
            elif tx.expense_kind == "fixed":
                fixed_expense += tx.amount
            else:
                variable_expense += tx.amount

        cells.append(
            CalendarDayCellOut(
                is_current_month=True,
                day=day,
                date_key=f"{year}-{month:02d}-{day:02d}",
                weekday=(first_weekday + day - 1) % 7,
                fixed_expense=fixed_expense,
                variable_expense=variable_expense,
                expense_total=fixed_expense + variable_expense,
                income_total=income_total,
                transactions=day_txs,
            )
        )

    while len(cells) % 7 != 0:
        cells.append(CalendarDayCellOut(is_current_month=False, weekday=len(cells) % 7))

    weeks = [cells[i : i + 7] for i in range(0, len(cells), 7)]
    return CalendarMonthOut(
        year=year,
        month=month,
        days_in_month=days_in_month,
        first_weekday=first_weekday,
        weeks=weeks,
    )
