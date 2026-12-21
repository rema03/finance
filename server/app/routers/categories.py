from __future__ import annotations

from fastapi import APIRouter, Body, Depends, Request

from app.repositories.ledger_repo import LedgerRepository
from app.schemas import (
    MajorCategoryCreateIn,
    MajorCategoryDeleteIn,
    MajorCategoryRenameIn,
    MinorCategoryCreateIn,
    MinorCategoryDeleteIn,
    MinorCategoryRenameIn,
)
from app.security import require_auth

router = APIRouter(
    prefix="/categories", tags=["categories"], dependencies=[Depends(require_auth)]
)


@router.get("")
def get_categories(request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store = repo.get_full_store()
    return {"categories": store.categories.model_dump(by_alias=True)}


@router.post("/major")
def add_major_category(body: MajorCategoryCreateIn, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.add_major_category(body.type, body.major, body.initial_minor)
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}


@router.post("/minor")
def add_minor_category(body: MinorCategoryCreateIn, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.add_minor_category(body.type, body.major, body.minor)
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}


@router.patch("/major")
def rename_major_category(body: MajorCategoryRenameIn, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.rename_major_category(body.type, body.old_major, body.new_major)
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}


@router.patch("/minor")
def rename_minor_category(body: MinorCategoryRenameIn, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.rename_minor_category(
        body.type, body.major, body.old_minor, body.new_minor
    )
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}


@router.delete("/major")
def delete_major_category(
    request: Request, body: MajorCategoryDeleteIn = Body(...)
) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.delete_major_category(body.type, body.major, body.migrate_to)
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}


@router.delete("/minor")
def delete_minor_category(
    request: Request, body: MinorCategoryDeleteIn = Body(...)
) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, affected = repo.delete_minor_category(
        body.type, body.major, body.minor, body.migrate_to
    )
    return {"store": store.model_dump(by_alias=True), "affectedTransactions": affected}
