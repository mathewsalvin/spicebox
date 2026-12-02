from typing import List, Optional
from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload
from .models import FoodItem, Order, OrderItem, Wallet, WalletTransaction
from .currency import to_paise, to_rupees
from .serializers import serialize_food_item, serialize_order
from .socket_manager import sio


def generate_order_number(db: Session) -> str:
    count = db.query(Order).count()
    num = 1001 + count
    candidate = f"ORD-{num}"
    while db.query(Order).filter(Order.orderNumber == candidate).first():
        num += 1
        candidate = f"ORD-{num}"
    return candidate


async def create_atomic_order(
    db: Session,
    customer_id: str,
    items: List[dict],
    discount_rupees: float = 0.0,
    admin_notes: Optional[str] = None,
) -> dict:
    if not items:
        raise HTTPException(status_code=400, detail="Order must contain at least one item")

    merged: dict[str, int] = {}
    for item in items:
        fid = item["foodItemId"]
        qty = item["quantity"]
        if qty <= 0:
            raise HTTPException(status_code=400, detail="Item quantity must be a positive integer")
        merged[fid] = merged.get(fid, 0) + qty

    discount_paise = to_paise(discount_rupees)
    if discount_paise < 0:
        raise HTTPException(status_code=400, detail="Discount cannot be negative")

    try:
        db_items = db.query(FoodItem).filter(FoodItem.id.in_(list(merged.keys()))).all()
        db_item_map = {i.id: i for i in db_items}

        subtotal_sum_paise = 0
        order_items_data = []

        for fid, qty in merged.items():
            food = db_item_map.get(fid)
            if not food:
                raise HTTPException(status_code=404, detail="Food item not found")
            if not food.isActive:
                raise HTTPException(status_code=400, detail=f'"{food.name}" is currently unavailable')
            if food.stockQuantity < qty:
                raise HTTPException(
                    status_code=400,
                    detail=f'Insufficient stock for "{food.name}" (available: {food.stockQuantity}, requested: {qty})',
                )
            subtotal = food.price * qty
            subtotal_sum_paise += subtotal
            order_items_data.append(
                {
                    "food": food,
                    "foodItemId": fid,
                    "quantity": qty,
                    "unitPriceAtPurchase": food.price,
                    "subtotal": subtotal,
                }
            )

        total_amount_paise = max(0, subtotal_sum_paise - discount_paise)

        wallet = db.query(Wallet).filter(Wallet.userId == customer_id).first()
        if not wallet:
            raise HTTPException(status_code=404, detail="Customer wallet not found")

        if wallet.balance < total_amount_paise:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient Balance: need ₹{to_rupees(total_amount_paise):.2f}, available ₹{to_rupees(wallet.balance):.2f}",
            )

        # Deduct stock & wallet atomically
        updated_food_items = []
        for entry in order_items_data:
            food = entry["food"]
            food.stockQuantity -= entry["quantity"]
            updated_food_items.append(food)

        wallet.balance -= total_amount_paise
        order_number = generate_order_number(db)

        order = Order(
            orderNumber=order_number,
            customerId=customer_id,
            status="PLACED",
            totalAmount=total_amount_paise,
            discountAmount=discount_paise,
            adminNotes=admin_notes,
        )
        db.add(order)
        db.flush()

        for entry in order_items_data:
            db.add(
                OrderItem(
                    orderId=order.id,
                    foodItemId=entry["foodItemId"],
                    quantity=entry["quantity"],
                    unitPriceAtPurchase=entry["unitPriceAtPurchase"],
                    subtotal=entry["subtotal"],
                )
            )

        db.add(
            WalletTransaction(
                walletId=wallet.id,
                orderId=order.id,
                type="DEBIT",
                reason="ORDER_PAYMENT",
                amount=total_amount_paise,
                balanceAfter=wallet.balance,
            )
        )

        db.commit()

        # Reload with relationships
        order = (
            db.query(Order)
            .options(
                joinedload(Order.customer),
                joinedload(Order.items).joinedload(OrderItem.foodItem),
            )
            .filter(Order.id == order.id)
            .first()
        )
        for f in updated_food_items:
            db.refresh(f)

        serialized_order = serialize_order(order)
        serialized_inventory = [serialize_food_item(f) for f in updated_food_items]
        new_balance = to_rupees(wallet.balance)

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to place order: {str(e)}")

    await sio.emit("order:created", serialized_order, room="admin")
    await sio.emit("order:created", serialized_order, room=f"user:{customer_id}")
    await sio.emit("wallet:updated", {"balance": new_balance}, room=f"user:{customer_id}")
    await sio.emit("inventory:updated", serialized_inventory)

    return {"order": serialized_order, "walletBalance": new_balance}
