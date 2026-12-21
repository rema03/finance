from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request

from app.domain.calculator import build_calendar_month, calculate_monthly_summary
from app.repositories.ledger_repo import LedgerRepository
from app.schemas import CalendarMonthOut, MonthlySummaryOut
from app.security import require_auth

router = APIRouter(tags=["ledger"], dependencies=[Depends(require_auth)])


@router.get("/ledger")
def get_ledger(request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    return {"store": repo.get_full_store().model_dump(by_alias=True)}


@router.get("/summary", response_model=MonthlySummaryOut)
def get_summary(
    request: Request,
    year: int = Query(..., ge=1900, le=2100),
    month: int = Query(..., ge=1, le=12),
) -> MonthlySummaryOut:
    repo: LedgerRepository = request.app.state.ledger_repo
    txs = repo.list_transactions(year=year, month=month)
    return calculate_monthly_summary(txs, year, month)


@router.get("/calendar", response_model=CalendarMonthOut)
def get_calendar(
    request: Request,
    year: int = Query(..., ge=1900, le=2100),
    month: int = Query(..., ge=1, le=12),
) -> CalendarMonthOut:
    repo: LedgerRepository = request.app.state.ledger_repo
    txs = repo.list_transactions(year=year, month=month)
    return build_calendar_month(txs, year, month)
