import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Integer,
    Boolean,
    DateTime,
    ForeignKey,
    CheckConstraint,
)
from sqlalchemy.orm import relationship
from .database import Base


def gen_id() -> str:
    return uuid.uuid4().hex[:24]


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "User"

    id = Column(String, primary_key=True, default=gen_id)
    name = Column(String, nullable=False)
    email = Column(String, unique=True, nullable=False, index=True)
    passwordHash = Column(String, nullable=False)
    role = Column(String, nullable=False, default="CUSTOMER")  # CUSTOMER | ADMIN
    createdAt = Column(DateTime, nullable=False, default=utcnow)

    wallet = relationship("Wallet", back_populates="user", uselist=False, cascade="all, delete-orphan")
    orders = relationship("Order", back_populates="customer", cascade="all, delete-orphan")


class Wallet(Base):
    __tablename__ = "Wallet"
    __table_args__ = (CheckConstraint("balance >= 0", name="ck_wallet_balance_non_negative"),)

    id = Column(String, primary_key=True, default=gen_id)
    userId = Column(String, ForeignKey("User.id", ondelete="CASCADE"), unique=True, nullable=False)
    balance = Column(Integer, nullable=False, default=50000)  # paise
    updatedAt = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="wallet")
    transactions = relationship("WalletTransaction", back_populates="wallet", cascade="all, delete-orphan")


class WalletTransaction(Base):
    __tablename__ = "WalletTransaction"

    id = Column(String, primary_key=True, default=gen_id)
    walletId = Column(String, ForeignKey("Wallet.id", ondelete="CASCADE"), nullable=False, index=True)
    orderId = Column(String, ForeignKey("Order.id", ondelete="SET NULL"), nullable=True)
    type = Column(String, nullable=False)  # CREDIT | DEBIT
    reason = Column(String, nullable=False)  # INITIAL_SEED | SELF_TOPUP | ORDER_PAYMENT | ORDER_REFUND | ADMIN_ADJUSTMENT
    amount = Column(Integer, nullable=False)  # paise
    balanceAfter = Column(Integer, nullable=False)  # paise
    createdAt = Column(DateTime, nullable=False, default=utcnow, index=True)

    wallet = relationship("Wallet", back_populates="transactions")
    order = relationship("Order", back_populates="walletTransactions")


class FoodItem(Base):
    __tablename__ = "FoodItem"
    __table_args__ = (CheckConstraint('"stockQuantity" >= 0', name="ck_food_stock_non_negative"),)

    id = Column(String, primary_key=True, default=gen_id)
    name = Column(String, nullable=False)
    description = Column(String, nullable=False)
    category = Column(String, nullable=False)  # SNACKS | MEALS | BEVERAGES | DESSERTS
    price = Column(Integer, nullable=False)  # paise
    stockQuantity = Column(Integer, nullable=False, default=0)
    prepTimeMinutes = Column(Integer, nullable=False, default=10)
    imageUrl = Column(String, nullable=False)
    isActive = Column(Boolean, nullable=False, default=True)
    createdAt = Column(DateTime, nullable=False, default=utcnow)
    updatedAt = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    orderItems = relationship("OrderItem", back_populates="foodItem")


class Order(Base):
    __tablename__ = "Order"

    id = Column(String, primary_key=True, default=gen_id)
    orderNumber = Column(String, unique=True, nullable=False)
    customerId = Column(String, ForeignKey("User.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String, nullable=False, default="PLACED", index=True)  # PLACED | PREPARING | READY | COMPLETED | CANCELLED
    totalAmount = Column(Integer, nullable=False)  # paise
    discountAmount = Column(Integer, nullable=False, default=0)  # paise
    adminNotes = Column(String, nullable=True)
    createdAt = Column(DateTime, nullable=False, default=utcnow, index=True)
    updatedAt = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    customer = relationship("User", back_populates="orders")
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")
    walletTransactions = relationship("WalletTransaction", back_populates="order")


class OrderItem(Base):
    __tablename__ = "OrderItem"

    id = Column(String, primary_key=True, default=gen_id)
    orderId = Column(String, ForeignKey("Order.id", ondelete="CASCADE"), nullable=False, index=True)
    foodItemId = Column(String, ForeignKey("FoodItem.id", ondelete="RESTRICT"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unitPriceAtPurchase = Column(Integer, nullable=False)  # paise
    subtotal = Column(Integer, nullable=False)  # paise

    order = relationship("Order", back_populates="items")
    foodItem = relationship("FoodItem", back_populates="orderItems")
