from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload
from ..database import get_db
from ..models import Wallet, WalletTransaction
from ..auth_utils import get_current_user
from ..currency import to_paise, to_rupees
from ..serializers import serialize_wallet_transaction
from ..socket_manager import sio

router = APIRouter(prefix="/api/wallet", tags=["wallet"])


class TopupRequest(BaseModel):
    amount: float = Field(ge=1, le=10000)


@router.get("")
def get_wallet(
    type: Optional[str] = Query(default=None),
    reason: Optional[str] = Query(default=None),
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    wallet = db.query(Wallet).filter(Wallet.userId == current_user["userId"]).first()
    if not wallet:
        raise HTTPException(status_code=404, detail="Wallet not found")

    q = (
        db.query(WalletTransaction)
        .options(joinedload(WalletTransaction.order))
        .filter(WalletTransaction.walletId == wallet.id)
    )
    if type and type != "ALL":
        q = q.filter(WalletTransaction.type == type)
    if reason and reason != "ALL":
        q = q.filter(WalletTransaction.reason == reason)

    txs = q.order_by(WalletTransaction.createdAt.desc()).all()

    return {
        "balance": to_rupees(wallet.balance),
        "updatedAt": wallet.updatedAt.isoformat() if wallet.updatedAt else None,
        "transactions": [serialize_wallet_transaction(tx) for tx in txs],
    }


@router.post("/topup")
async def topup_wallet(
    payload: TopupRequest,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    amount_paise = to_paise(payload.amount)

    try:
        wallet = db.query(Wallet).filter(Wallet.userId == current_user["userId"]).first()
        if not wallet:
            raise HTTPException(status_code=404, detail="Wallet not found")

        wallet.balance += amount_paise
        tx = WalletTransaction(
            walletId=wallet.id,
            type="CREDIT",
            reason="SELF_TOPUP",
            amount=amount_paise,
            balanceAfter=wallet.balance,
        )
        db.add(tx)
        db.commit()
        db.refresh(wallet)
        db.refresh(tx)
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to top up wallet")

    new_balance = to_rupees(wallet.balance)
    await sio.emit("wallet:updated", {"balance": new_balance}, room=f"user:{current_user['userId']}")

    return {
        "balance": new_balance,
        "transaction": serialize_wallet_transaction(tx),
    }
