from typing import List, Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload
from ..database import get_db
from ..models import FoodItem, Order, OrderItem, User, Wallet, WalletTransaction
from ..auth_utils import require_admin
from ..currency import to_paise, to_rupees
from ..serializers import serialize_food_item, serialize_order
from ..order_service import create_atomic_order
from ..socket_manager import sio

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("/overview")
def get_overview(db: Session = Depends(get_db)):
    non_cancelled = db.query(Order).filter(Order.status != "CANCELLED").all()
    total_revenue_paise = sum(o.totalAmount for o in non_cancelled)

    active_orders_count = (
        db.query(Order)
        .filter(Order.status.in_(["PLACED", "PREPARING", "READY"]))
        .count()
    )

    low_stock_count = (
        db.query(FoodItem)
        .filter(FoodItem.stockQuantity <= 5, FoodItem.isActive.is_(True))
        .count()
    )

    order_items = (
        db.query(OrderItem)
        .join(Order)
        .options(joinedload(OrderItem.foodItem))
        .filter(Order.status != "CANCELLED")
        .all()
    )

    sales_map: dict[str, dict] = {}
    for oi in order_items:
        existing = sales_map.get(oi.foodItemId)
        if existing:
            existing["quantitySold"] += oi.quantity
            existing["revenuePaise"] += oi.subtotal
        else:
            sales_map[oi.foodItemId] = {
                "id": oi.foodItem.id,
                "name": oi.foodItem.name,
                "category": oi.foodItem.category,
                "quantitySold": oi.quantity,
                "revenuePaise": oi.subtotal,
            }

    top_selling = sorted(sales_map.values(), key=lambda x: x["quantitySold"], reverse=True)[:5]
    for item in top_selling:
        item["revenue"] = to_rupees(item.pop("revenuePaise"))

    return {
        "totalRevenue": to_rupees(total_revenue_paise),
        "activeOrdersCount": active_orders_count,
        "lowStockCount": low_stock_count,
        "topSelling": top_selling,
    }


@router.get("/customers")
def get_customers(db: Session = Depends(get_db)):
    customers = (
        db.query(User)
        .options(joinedload(User.wallet))
        .filter(User.role == "CUSTOMER")
        .order_by(User.name.asc())
        .all()
    )
    return {
        "customers": [
            {
                "id": c.id,
                "name": c.name,
                "email": c.email,
                "walletBalance": to_rupees(c.wallet.balance if c.wallet else 0),
            }
            for c in customers
        ]
    }


@router.get("/orders")
def get_all_orders(
    status: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Order).options(
        joinedload(Order.customer),
        joinedload(Order.items).joinedload(OrderItem.foodItem),
    )
    if status and status != "ALL":
        q = q.filter(Order.status == status)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.join(Order.customer).filter(
            or_(
                Order.orderNumber.ilike(term),
                User.name.ilike(term),
                User.email.ilike(term),
            )
        )
    orders = q.order_by(Order.createdAt.desc()).all()
    return {"orders": [serialize_order(o) for o in orders]}


class AdminOrderItemInput(BaseModel):
    foodItemId: str = Field(min_length=1)
    quantity: int = Field(ge=1, le=99)


class AdminCreateOrderRequest(BaseModel):
    customerId: str = Field(min_length=1)
    items: List[AdminOrderItemInput] = Field(min_length=1)
    discountAmount: float = Field(default=0.0, ge=0)
    adminNotes: Optional[str] = Field(default=None, max_length=500)


@router.post("/orders", status_code=201)
async def admin_create_order(
    payload: AdminCreateOrderRequest,
    db: Session = Depends(get_db),
):
    return await create_atomic_order(
        db=db,
        customer_id=payload.customerId,
        items=[i.model_dump() for i in payload.items],
        discount_rupees=payload.discountAmount,
        admin_notes=payload.adminNotes,
    )


class AdminEditOrderItemInput(BaseModel):
    foodItemId: str = Field(min_length=1)
    quantity: int = Field(ge=1, le=99)
    unitPriceAtPurchase: Optional[float] = Field(default=None, ge=0)


class AdminEditOrderRequest(BaseModel):
    items: List[AdminEditOrderItemInput] = Field(min_length=1)
    discountAmount: float = Field(default=0.0, ge=0)
    adminNotes: Optional[str] = Field(default=None, max_length=500)


@router.patch("/orders/{order_id}")
async def admin_edit_order(
    order_id: str,
    payload: AdminEditOrderRequest,
    db: Session = Depends(get_db),
):
    new_discount_paise = to_paise(payload.discountAmount)

    try:
        existing_order = (
            db.query(Order)
            .options(joinedload(Order.items))
            .filter(Order.id == order_id)
            .first()
        )
        if not existing_order:
            raise HTTPException(status_code=404, detail="Order not found")
        if existing_order.status in ("COMPLETED", "CANCELLED"):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot edit an order that is {existing_order.status}",
            )

        new_qty_map: dict[str, dict] = {}
        for item in payload.items:
            prev = new_qty_map.get(item.foodItemId)
            new_qty_map[item.foodItemId] = {
                "quantity": (prev["quantity"] if prev else 0) + item.quantity,
                "customPricePaise": (
                    to_paise(item.unitPriceAtPurchase)
                    if item.unitPriceAtPurchase is not None
                    else (prev["customPricePaise"] if prev else None)
                ),
            }

        old_qty_map = {
            item.foodItemId: {
                "quantity": item.quantity,
                "unitPriceAtPurchase": item.unitPriceAtPurchase,
            }
            for item in existing_order.items
        }

        all_food_ids = list(set(new_qty_map.keys()) | set(old_qty_map.keys()))
        db_foods = db.query(FoodItem).filter(FoodItem.id.in_(all_food_ids)).all()
        db_food_map = {f.id: f for f in db_foods}

        updated_food_items = []
        for fid in all_food_ids:
            old_qty = old_qty_map[fid]["quantity"] if fid in old_qty_map else 0
            new_qty = new_qty_map[fid]["quantity"] if fid in new_qty_map else 0
            delta = new_qty - old_qty

            if delta != 0:
                food = db_food_map.get(fid)
                if not food:
                    raise HTTPException(status_code=404, detail="Food item not found")
                if delta > 0 and food.stockQuantity < delta:
                    raise HTTPException(
                        status_code=400,
                        detail=f'Insufficient stock for "{food.name}" (available: {food.stockQuantity}, additional needed: {delta})',
                    )
                food.stockQuantity -= delta
                updated_food_items.append(food)

        subtotal_sum_paise = 0
        new_order_items = []
        for fid, info in new_qty_map.items():
            food = db_food_map.get(fid)
            if not food:
                raise HTTPException(status_code=404, detail="Food item not found")
            unit_price_paise = (
                info["customPricePaise"]
                if info["customPricePaise"] is not None
                else (
                    old_qty_map[fid]["unitPriceAtPurchase"]
                    if fid in old_qty_map
                    else food.price
                )
            )
            subtotal = unit_price_paise * info["quantity"]
            subtotal_sum_paise += subtotal
            new_order_items.append(
                OrderItem(
                    orderId=existing_order.id,
                    foodItemId=fid,
                    quantity=info["quantity"],
                    unitPriceAtPurchase=unit_price_paise,
                    subtotal=subtotal,
                )
            )

        new_total_paise = max(0, subtotal_sum_paise - new_discount_paise)
        old_total_paise = existing_order.totalAmount
        diff_paise = new_total_paise - old_total_paise

        updated_wallet_balance_paise = None
        if diff_paise != 0:
            wallet = db.query(Wallet).filter(Wallet.userId == existing_order.customerId).first()
            if not wallet:
                raise HTTPException(status_code=404, detail="Customer wallet not found")

            if diff_paise > 0:
                if wallet.balance < diff_paise:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Customer wallet has insufficient balance for extra charge of ₹{to_rupees(diff_paise):.2f} (available: ₹{to_rupees(wallet.balance):.2f})",
                    )
                wallet.balance -= diff_paise
                updated_wallet_balance_paise = wallet.balance
                db.add(
                    WalletTransaction(
                        walletId=wallet.id,
                        orderId=existing_order.id,
                        type="DEBIT",
                        reason="ADMIN_ADJUSTMENT",
                        amount=diff_paise,
                        balanceAfter=wallet.balance,
                    )
                )
            else:
                refund_paise = abs(diff_paise)
                wallet.balance += refund_paise
                updated_wallet_balance_paise = wallet.balance
                db.add(
                    WalletTransaction(
                        walletId=wallet.id,
                        orderId=existing_order.id,
                        type="CREDIT",
                        reason="ADMIN_ADJUSTMENT",
                        amount=refund_paise,
                        balanceAfter=wallet.balance,
                    )
                )

        db.query(OrderItem).filter(OrderItem.orderId == existing_order.id).delete()
        existing_order.totalAmount = new_total_paise
        existing_order.discountAmount = new_discount_paise
        if payload.adminNotes is not None:
            existing_order.adminNotes = payload.adminNotes
        db.add_all(new_order_items)

        db.commit()

        updated_order = (
            db.query(Order)
            .options(
                joinedload(Order.customer),
                joinedload(Order.items).joinedload(OrderItem.foodItem),
            )
            .filter(Order.id == existing_order.id)
            .first()
        )
        for f in updated_food_items:
            db.refresh(f)

        serialized_order = serialize_order(updated_order)
        serialized_inventory = [serialize_food_item(f) for f in updated_food_items]
        customer_id = updated_order.customerId

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update order: {str(e)}")

    await sio.emit("order:updated", serialized_order, room="admin")
    await sio.emit("order:updated", serialized_order, room=f"user:{customer_id}")
    if serialized_inventory:
        await sio.emit("inventory:updated", serialized_inventory)
    if updated_wallet_balance_paise is not None:
        await sio.emit(
            "wallet:updated",
            {"balance": to_rupees(updated_wallet_balance_paise)},
            room=f"user:{customer_id}",
        )

    return {"order": serialized_order}


class StatusUpdateRequest(BaseModel):
    status: Literal["PLACED", "PREPARING", "READY", "COMPLETED", "CANCELLED"]


@router.patch("/orders/{order_id}/status")
async def update_order_status(
    order_id: str,
    payload: StatusUpdateRequest,
    db: Session = Depends(get_db),
):
    new_status = payload.status
    try:
        existing_order = (
            db.query(Order)
            .options(joinedload(Order.items))
            .filter(Order.id == order_id)
            .first()
        )
        if not existing_order:
            raise HTTPException(status_code=404, detail="Order not found")
        if existing_order.status == "CANCELLED":
            raise HTTPException(status_code=400, detail="Order is already cancelled")
        if existing_order.status == "COMPLETED" and new_status == "CANCELLED":
            raise HTTPException(status_code=400, detail="Completed orders cannot be cancelled")

        updated_food_items = []
        updated_wallet_balance_paise = None

        if new_status == "CANCELLED":
            for item in existing_order.items:
                food = db.query(FoodItem).filter(FoodItem.id == item.foodItemId).first()
                if food:
                    food.stockQuantity += item.quantity
                    updated_food_items.append(food)

            wallet = db.query(Wallet).filter(Wallet.userId == existing_order.customerId).first()
            if wallet and existing_order.totalAmount > 0:
                wallet.balance += existing_order.totalAmount
                updated_wallet_balance_paise = wallet.balance
                db.add(
                    WalletTransaction(
                        walletId=wallet.id,
                        orderId=existing_order.id,
                        type="CREDIT",
                        reason="ORDER_REFUND",
                        amount=existing_order.totalAmount,
                        balanceAfter=wallet.balance,
                    )
                )

        existing_order.status = new_status
        db.commit()

        updated_order = (
            db.query(Order)
            .options(
                joinedload(Order.customer),
                joinedload(Order.items).joinedload(OrderItem.foodItem),
            )
            .filter(Order.id == order_id)
            .first()
        )
        for f in updated_food_items:
            db.refresh(f)

        serialized_order = serialize_order(updated_order)
        serialized_inventory = [serialize_food_item(f) for f in updated_food_items]
        customer_id = updated_order.customerId

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update order status: {str(e)}")

    await sio.emit("order:updated", serialized_order, room="admin")
    await sio.emit("order:updated", serialized_order, room=f"user:{customer_id}")
    if serialized_inventory:
        await sio.emit("inventory:updated", serialized_inventory)
    if updated_wallet_balance_paise is not None:
        await sio.emit(
            "wallet:updated",
            {"balance": to_rupees(updated_wallet_balance_paise)},
            room=f"user:{customer_id}",
        )

    return {"order": serialized_order}


class FoodItemCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(min_length=2, max_length=500)
    category: Literal["SNACKS", "MEALS", "BEVERAGES", "DESSERTS"]
    price: float = Field(ge=1)
    stockQuantity: int = Field(ge=0)
    prepTimeMinutes: int = Field(ge=1, le=180)
    imageUrl: str = Field(min_length=5)
    isActive: bool = True


class FoodItemUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, min_length=2, max_length=500)
    category: Optional[Literal["SNACKS", "MEALS", "BEVERAGES", "DESSERTS"]] = None
    price: Optional[float] = Field(default=None, ge=1)
    stockQuantity: Optional[int] = Field(default=None, ge=0)
    prepTimeMinutes: Optional[int] = Field(default=None, ge=1, le=180)
    imageUrl: Optional[str] = Field(default=None, min_length=5)
    isActive: Optional[bool] = None


@router.post("/menu", status_code=201)
async def create_menu_item(payload: FoodItemCreateRequest, db: Session = Depends(get_db)):
    item = FoodItem(
        name=payload.name.strip(),
        description=payload.description.strip(),
        category=payload.category,
        price=to_paise(payload.price),
        stockQuantity=payload.stockQuantity,
        prepTimeMinutes=payload.prepTimeMinutes,
        imageUrl=payload.imageUrl,
        isActive=payload.isActive,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    serialized = serialize_food_item(item)
    await sio.emit("inventory:updated", [serialized])
    return {"item": serialized}


@router.patch("/menu/{item_id}")
async def update_menu_item(
    item_id: str,
    payload: FoodItemUpdateRequest,
    db: Session = Depends(get_db),
):
    item = db.query(FoodItem).filter(FoodItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Food item not found")

    updates = payload.model_dump(exclude_unset=True)
    if "price" in updates and updates["price"] is not None:
        updates["price"] = to_paise(updates["price"])

    for k, v in updates.items():
        setattr(item, k, v)

    db.commit()
    db.refresh(item)
    serialized = serialize_food_item(item)
    await sio.emit("inventory:updated", [serialized])
    return {"item": serialized}


@router.delete("/menu/{item_id}")
def delete_menu_item(item_id: str, db: Session = Depends(get_db)):
    item = db.query(FoodItem).filter(FoodItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Food item not found")
    try:
        db.delete(item)
        db.commit()
        return {"ok": True}
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Cannot delete item that is referenced by existing orders. Deactivate it instead.",
        )
