import bcrypt
from app.database import Base, engine, SessionLocal
from app.models import User, Wallet, WalletTransaction, FoodItem


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def main():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        print("Seeding database...")

        # 1. Admin Account
        admin = db.query(User).filter(User.email == "admin@retail.com").first()
        if not admin:
            admin = User(
                name="Store Admin",
                email="admin@retail.com",
                passwordHash=hash_password("Admin@123"),
                role="ADMIN",
            )
            db.add(admin)
            db.flush()
            db.add(Wallet(userId=admin.id, balance=0))
            db.commit()

        # 2. Customer Accounts
        customers = [
            {"name": "Alice Sharma", "email": "alice@retail.com"},
            {"name": "Bob Verma", "email": "bob@retail.com"},
        ]
        for c in customers:
            existing = db.query(User).filter(User.email == c["email"]).first()
            if not existing:
                user = User(
                    name=c["name"],
                    email=c["email"],
                    passwordHash=hash_password("User@123"),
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

        # 3. 10 Realistic Indian Food / Cafe Items
        if db.query(FoodItem).count() == 0:
            items = [
                FoodItem(
                    name="Punjabi Samosa (2 pcs)",
                    description="Crispy golden pastry stuffed with spiced potatoes, green peas, and roasted cumin, served with mint & tamarind chutneys.",
                    category="SNACKS",
                    price=4500,
                    stockQuantity=25,
                    prepTimeMinutes=5,
                    imageUrl="https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="Mumbai Vada Pav",
                    description="Iconic street-style spiced potato fritter tucked inside a buttered ladi pav with dry garlic chutney.",
                    category="SNACKS",
                    price=4000,
                    stockQuantity=4,
                    prepTimeMinutes=6,
                    imageUrl="https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="Paneer Tikka Roll",
                    description="Char-grilled cottage cheese cubes marinated in tandoori spices, wrapped in a flaky paratha with pickled onions.",
                    category="SNACKS",
                    price=14000,
                    stockQuantity=15,
                    prepTimeMinutes=12,
                    imageUrl="https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="Butter Chicken & Garlic Naan",
                    description="Rich, creamy tomato-fenugreek gravy with tender tandoori chicken, served alongside 2 buttered garlic naans.",
                    category="MEALS",
                    price=28000,
                    stockQuantity=12,
                    prepTimeMinutes=18,
                    imageUrl="https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="Hyderabadi Veg Dum Biryani",
                    description="Fragrant basmati rice slow-cooked with saffron, caramelized onions, and seasonal vegetables, served with mirchi ka salan & raita.",
                    category="MEALS",
                    price=22000,
                    stockQuantity=3,
                    prepTimeMinutes=15,
                    imageUrl="https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="Masala Dosa with Sambar",
                    description="Crisp fermented rice-lentil crepe filled with spiced potato masala, accompanied by coconut chutney and hot sambar.",
                    category="MEALS",
                    price=13000,
                    stockQuantity=0,
                    prepTimeMinutes=10,
                    imageUrl="https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="Adrak Elaichi Masala Chai",
                    description="Freshly brewed Assam tea infused with crushed ginger, green cardamom, and whole milk.",
                    category="BEVERAGES",
                    price=3500,
                    stockQuantity=40,
                    prepTimeMinutes=4,
                    imageUrl="https://images.unsplash.com/photo-1561336313-0bd5e0b27ec8?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="Mango Lassi",
                    description="Chilled, velvety Alphonso mango and yogurt smoothie topped with crushed pistachios.",
                    category="BEVERAGES",
                    price=9000,
                    stockQuantity=18,
                    prepTimeMinutes=5,
                    imageUrl="https://images.unsplash.com/photo-1527661591475-527312dd65f5?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="South Indian Filter Coffee",
                    description="Traditional brass-dabara decoction coffee frothed with steamed milk.",
                    category="BEVERAGES",
                    price=5000,
                    stockQuantity=2,
                    prepTimeMinutes=4,
                    imageUrl="https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
                FoodItem(
                    name="Warm Gulab Jamun (2 pcs)",
                    description="Melt-in-mouth khoya dumplings soaked in rose-cardamom sugar syrup, garnished with silver leaf.",
                    category="DESSERTS",
                    price=6500,
                    stockQuantity=20,
                    prepTimeMinutes=5,
                    imageUrl="https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=600&q=80",
                    isActive=True,
                ),
            ]
            db.add_all(items)
            db.commit()

        print("Seeded admin (admin@retail.com), customers (alice@retail.com, bob@retail.com), and 10 food items.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
