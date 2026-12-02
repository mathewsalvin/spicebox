import bcrypt
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session, joinedload
from ..database import get_db
from ..models import User, Wallet, WalletTransaction
from ..auth_utils import get_current_user, sign_token
from ..currency import to_rupees

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=6, max_length=100)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


def set_auth_cookie(response: Response, token: str):
    response.set_cookie(
        key="token",
        value=token,
        httponly=True,
        samesite="lax",
        max_age=7 * 24 * 60 * 60,
    )


@router.post("/register", status_code=201)
def register(payload: RegisterRequest, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    pw_hash = bcrypt.hashpw(payload.password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

    try:
        user = User(
            name=payload.name.strip(),
            email=email,
            passwordHash=pw_hash,
            role="CUSTOMER",
        )
        db.add(user)
        db.flush()

        wallet = Wallet(userId=user.id, balance=50000)
        db.add(wallet)
        db.flush()

        db.add(
            WalletTransaction(
                walletId=wallet.id,
                type="CREDIT",
                reason="INITIAL_SEED",
                amount=50000,
                balanceAfter=50000,
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to register user")

    token = sign_token(user.id, user.email, "CUSTOMER")
    set_auth_cookie(response, token)
    return {
        "token": token,
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": user.role,
            "walletBalance": to_rupees(wallet.balance),
        },
    }


@router.post("/login")
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(User).options(joinedload(User.wallet)).filter(User.email == email).first()

    if not user or not bcrypt.checkpw(
        payload.password.encode("utf-8"), user.passwordHash.encode("utf-8")
    ):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = sign_token(user.id, user.email, user.role)
    set_auth_cookie(response, token)
    return {
        "token": token,
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": user.role,
            "walletBalance": to_rupees(user.wallet.balance if user.wallet else 0),
        },
    }


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie("token")
    return {"ok": True}


@router.get("/me")
def me(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .options(joinedload(User.wallet))
        .filter(User.id == current_user["userId"])
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return {
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": user.role,
            "walletBalance": to_rupees(user.wallet.balance if user.wallet else 0),
        }
    }
