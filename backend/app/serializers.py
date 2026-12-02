from .currency import to_rupees
from .models import FoodItem, Order, WalletTransaction


def serialize_food_item(item: FoodItem) -> dict:
    return {
        "id": item.id,
        "name": item.name,
        "description": item.description,
        "category": item.category,
        "price": to_rupees(item.price),
        "stockQuantity": item.stockQuantity,
        "prepTimeMinutes": item.prepTimeMinutes,
        "imageUrl": item.imageUrl,
        "isActive": item.isActive,
        "createdAt": item.createdAt.isoformat() if item.createdAt else None,
        "updatedAt": item.updatedAt.isoformat() if item.updatedAt else None,
    }


def serialize_wallet_transaction(tx: WalletTransaction) -> dict:
    return {
        "id": tx.id,
        "walletId": tx.walletId,
        "orderId": tx.orderId,
        "orderNumber": tx.order.orderNumber if tx.order else None,
        "type": tx.type,
        "reason": tx.reason,
        "amount": to_rupees(tx.amount),
        "balanceAfter": to_rupees(tx.balanceAfter),
        "createdAt": tx.createdAt.isoformat() if tx.createdAt else None,
    }


def serialize_order(order: Order) -> dict:
    return {
        "id": order.id,
        "orderNumber": order.orderNumber,
        "customerId": order.customerId,
        "status": order.status,
        "totalAmount": to_rupees(order.totalAmount),
        "discountAmount": to_rupees(order.discountAmount),
        "adminNotes": order.adminNotes,
        "createdAt": order.createdAt.isoformat() if order.createdAt else None,
        "updatedAt": order.updatedAt.isoformat() if order.updatedAt else None,
        "customer": (
            {
                "id": order.customer.id,
                "name": order.customer.name,
                "email": order.customer.email,
            }
            if order.customer
            else None
        ),
        "items": [
            {
                "id": item.id,
                "orderId": item.orderId,
                "foodItemId": item.foodItemId,
                "quantity": item.quantity,
                "unitPriceAtPurchase": to_rupees(item.unitPriceAtPurchase),
                "subtotal": to_rupees(item.subtotal),
                "foodItem": (
                    {
                        "id": item.foodItem.id,
                        "name": item.foodItem.name,
                        "imageUrl": item.foodItem.imageUrl,
                        "category": item.foodItem.category,
                    }
                    if item.foodItem
                    else None
                ),
            }
            for item in order.items
        ],
    }
