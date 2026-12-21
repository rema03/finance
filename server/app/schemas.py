from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field


def _to_camel(value: str) -> str:
    parts = value.split("_")
    return parts[0] + "".join(word.capitalize() for word in parts[1:])


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=_to_camel,
        populate_by_name=True,
        extra="ignore",
    )


TransactionType = Literal["income", "expense"]
ExpenseKind = Literal["fixed", "variable"]


class TransactionInput(CamelModel):
    type: TransactionType
    year: int
    month: int
    day: int
    major_category: str
    minor_category: str
    memo: str | None = None
    amount: int | str
    payment_method: str | None = None
    expense_kind: ExpenseKind | None = None


class TransactionOut(CamelModel):
    id: str
    type: TransactionType
    year: int
    month: int
    day: int
    major_category: str
    minor_category: str
    memo: str
    amount: int
    payment_method: str | None = None
    expense_kind: ExpenseKind | None = None
    created_at: str
    updated_at: str


class CategoryGroupOut(CamelModel):
    major: str
    minors: list[str]


class CategoryTreeOut(CamelModel):
    income: list[CategoryGroupOut]
    expense: list[CategoryGroupOut]


class LedgerStoreOut(CamelModel):
    schema_version: int = 1
    updated_at: str
    categories: CategoryTreeOut
    payment_methods: list[str]
    transactions: list[TransactionOut]


class SummaryBreakdownItemOut(CamelModel):
    label: str
    amount: int
    count: int
    ratio: float


class MinorSummaryBreakdownItemOut(SummaryBreakdownItemOut):
    major_category: str
    minor_category: str


class MonthlySummaryOut(CamelModel):
    year: int
    month: int
    income_total: int
    expense_total: int
    net_balance: int
    fixed_expense_total: int
    variable_expense_total: int
    transaction_count: int
    income_count: int
    expense_count: int
    expense_by_major: list[SummaryBreakdownItemOut]
    expense_by_minor: list[MinorSummaryBreakdownItemOut]
    expense_by_payment_method: list[SummaryBreakdownItemOut]
    income_by_major: list[SummaryBreakdownItemOut]


class CalendarDayCellOut(CamelModel):
    is_current_month: bool
    day: int | None = None
    date_key: str | None = None
    weekday: int
    fixed_expense: int = 0
    variable_expense: int = 0
    expense_total: int = 0
    income_total: int = 0
    transactions: list[TransactionOut] = Field(default_factory=list)


class CalendarMonthOut(CamelModel):
    year: int
    month: int
    days_in_month: int
    first_weekday: int
    weeks: list[list[CalendarDayCellOut]]


class AuthStatusOut(CamelModel):
    authenticated: bool
    mode: Literal["env", "file", "setup_required"]


class AuthTokenOut(CamelModel):
    authenticated: bool = True
    token: str
    expires_at: str


class PasswordIn(CamelModel):
    password: str


class PasswordChangeIn(CamelModel):
    current_password: str
    new_password: str


class MigrateCategoryTarget(CamelModel):
    major_category: str
    minor_category: str


class MajorCategoryCreateIn(CamelModel):
    type: TransactionType
    major: str
    initial_minor: str | None = None


class MinorCategoryCreateIn(CamelModel):
    type: TransactionType
    major: str
    minor: str


class MajorCategoryRenameIn(CamelModel):
    type: TransactionType
    old_major: str
    new_major: str


class MinorCategoryRenameIn(CamelModel):
    type: TransactionType
    major: str
    old_minor: str
    new_minor: str


class MajorCategoryDeleteIn(CamelModel):
    type: TransactionType
    major: str
    migrate_to: MigrateCategoryTarget | None = None


class MinorCategoryDeleteIn(CamelModel):
    type: TransactionType
    major: str
    minor: str
    migrate_to: MigrateCategoryTarget | None = None


class PaymentMethodCreateIn(CamelModel):
    name: str


class PaymentMethodRenameIn(CamelModel):
    old_name: str
    new_name: str


class PaymentMethodDeleteIn(CamelModel):
    name: str
    migrate_to: str | None = None


class BackupImportIn(CamelModel):
    data: dict[str, Any]
