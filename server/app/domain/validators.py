from __future__ import annotations

import re

from app.errors import DomainValidationError

DEFAULT_EMPTY_MEMO = "내용 없음"
MIN_YEAR = 1900
MAX_YEAR = 2100
MAX_SAFE_AMOUNT = 9_007_199_254_740_991  # JS MAX_SAFE_INTEGER compatibility


def is_leap_year(year: int) -> bool:
    return (year % 4 == 0 and year % 100 != 0) or (year % 400 == 0)


def get_days_in_month(year: int, month: int) -> int:
    if isinstance(year, bool) or isinstance(month, bool):
        return 0
    if not isinstance(year, int) or not isinstance(month, int) or month < 1 or month > 12:
        return 0
    if month == 2:
        return 29 if is_leap_year(year) else 28
    if month in (4, 6, 9, 11):
        return 30
    return 31


def validate_year_month(year: int, month: int) -> tuple[int, int]:
    if isinstance(year, bool) or not isinstance(year, int) or year < MIN_YEAR or year > MAX_YEAR:
        raise DomainValidationError(
            f"연도는 {MIN_YEAR}년부터 {MAX_YEAR}년 사이의 정수여야 합니다."
        )
    if isinstance(month, bool) or not isinstance(month, int) or month < 1 or month > 12:
        raise DomainValidationError("월은 1월부터 12월 사이의 정수여야 합니다.")
    return year, month


def validate_date(year: int, month: int, day: int) -> tuple[int, int, int]:
    validate_year_month(year, month)
    max_day = get_days_in_month(year, month)
    if isinstance(day, bool) or not isinstance(day, int) or day < 1 or day > max_day:
        raise DomainValidationError(
            f"{year}년 {month}월의 날짜는 1일부터 {max_day}일 사이여야 합니다."
        )
    return year, month, day


def parse_amount(raw: int | str) -> int:
    if isinstance(raw, bool):
        raise DomainValidationError("금액은 0 이상의 정수만 입력할 수 있습니다.")

    if isinstance(raw, int):
        if raw < 0 or raw > MAX_SAFE_AMOUNT:
            raise DomainValidationError("금액은 0 이상의 유효한 정수여야 합니다.")
        return raw

    if not isinstance(raw, str):
        raise DomainValidationError("금액 형식이 올바르지 않습니다.")

    trimmed = raw.strip()
    if not trimmed:
        raise DomainValidationError("금액을 입력해 주세요.")
    if trimmed.startswith("-"):
        raise DomainValidationError("금액은 0 이상의 정수여야 합니다.")

    without_commas = trimmed.replace(",", "")
    if not re.fullmatch(r"\d+", without_commas):
        raise DomainValidationError("금액은 0 이상의 정수(쉼표 포함 가능)만 입력할 수 있습니다.")

    parsed = int(without_commas)
    if parsed < 0 or parsed > MAX_SAFE_AMOUNT:
        raise DomainValidationError("입력 가능한 금액 범위를 초과했습니다.")
    return parsed


def normalize_memo(raw: str | None) -> str:
    if raw is None:
        return DEFAULT_EMPTY_MEMO
    trimmed = raw.strip()
    return trimmed if trimmed else DEFAULT_EMPTY_MEMO


def normalize_label(raw: str, field_label: str) -> str:
    normalized = re.sub(r"\s+", " ", (raw or "").strip())
    if not normalized:
        raise DomainValidationError(f"{field_label} 이름을 입력해 주세요.")
    if len(normalized) > 40:
        raise DomainValidationError(f"{field_label} 이름은 40자 이하로 입력해 주세요.")
    return normalized
