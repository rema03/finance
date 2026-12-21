from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request, Response

from app.repositories.ledger_repo import LedgerRepository
from app.schemas import BackupImportIn
from app.security import require_auth

router = APIRouter(prefix="/backup", tags=["backup"], dependencies=[Depends(require_auth)])


@router.get("/export")
def export_backup(request: Request) -> Response:
    repo: LedgerRepository = request.app.state.ledger_repo
    store = repo.get_full_store()
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    payload = json.dumps(store.model_dump(by_alias=True), ensure_ascii=False, indent=2) + "\n"
    return Response(
        content=payload,
        media_type="application/json; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="jimin-finance-backup-{today}.json"'
        },
    )


@router.post("/import")
def import_backup(body: BackupImportIn, request: Request) -> dict[str, object]:
    repo: LedgerRepository = request.app.state.ledger_repo
    store, backup_path = repo.import_store_json(body.data)
    return {
        "store": store.model_dump(by_alias=True),
        "backupCreated": backup_path.exists(),
    }
