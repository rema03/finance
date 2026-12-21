from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, status

from app.repositories.ledger_repo import LedgerRepository
from app.schemas import TransactionInput
from app.security import require_auth

router = APIRouter(
    prefix="/transactions", tags=["transactions"], dependencies=[Depends(require_auth)]
)


@router.get("")
def list_transactions(
    request: Request,
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    txs = repo.list_transactions(year=year, month=month)
    return {"transactions": [tx.model_dump(by_alias=True) for tx in txs]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_transaction(body: TransactionInput, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    created, store = repo.create_transaction(body)
    return {
        "transaction": created.model_dump(by_alias=True),
        "store": store.model_dump(by_alias=True),
    }


@router.patch("/{tx_id}")
def update_transaction(
    tx_id: str, body: TransactionInput, request: Request
) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    updated, store = repo.update_transaction(tx_id, body)
    return {
        "transaction": updated.model_dump(by_alias=True),
        "store": store.model_dump(by_alias=True),
    }


@router.delete("/{tx_id}")
def delete_transaction(tx_id: str, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    deleted, store = repo.delete_transaction(tx_id)
    return {
        "deleted": deleted.model_dump(by_alias=True),
        "store": store.model_dump(by_alias=True),
    }
