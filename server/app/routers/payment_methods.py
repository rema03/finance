from __future__ import annotations

from fastapi import APIRouter, Body, Depends, Request

from app.repositories.ledger_repo import LedgerRepository
from app.schemas import (
    PaymentMethodCreateIn,
    PaymentMethodDeleteIn,
    PaymentMethodRenameIn,
)
from app.security import require_auth

router = APIRouter(
    prefix="/payment-methods",
    tags=["payment-methods"],
    dependencies=[Depends(require_auth)],
)


@router.get("")
def get_payment_methods(request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store = repo.get_full_store()
    return {"paymentMethods": store.payment_methods}


@router.post("")
def add_payment_method(body: PaymentMethodCreateIn, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.add_payment_method(body.name)
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}


@router.patch("")
def rename_payment_method(body: PaymentMethodRenameIn, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.rename_payment_method(body.old_name, body.new_name)
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}


@router.delete("")
def delete_payment_method(
    request: Request, body: PaymentMethodDeleteIn = Body(...)
) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.delete_payment_method(body.name, body.migrate_to)
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}
