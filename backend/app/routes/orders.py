from typing import List
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload
from ..database import get_db
from ..models import Order, OrderItem
from ..auth_utils import get_current_user
from ..serializers import serialize_order
from ..order_service import create_atomic_order

router = APIRouter(prefix="/api/orders", tags=["orders"])


class OrderItemPayload(BaseModel):
    foodItemId: str = Field(min_length=1)
    quantity: int = Field(ge=1, le=99)


class CreateOrderRequest(BaseModel):
    items: List[OrderItemPayload] = Field(min_length=1)


@router.get("")
def get_my_orders(
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    orders = (
        db.query(Order)
        .options(
            joinedload(Order.customer),
            joinedload(Order.items).joinedload(OrderItem.foodItem),
        )
        .filter(Order.customerId == current_user["userId"])
        .order_by(Order.createdAt.desc())
        .all()
    )
    return {"orders": [serialize_order(o) for o in orders]}


@router.post("", status_code=201)
async def place_order(
    payload: CreateOrderRequest,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await create_atomic_order(
        db=db,
        customer_id=current_user["userId"],
        items=[i.model_dump() for i in payload.items],
    )
