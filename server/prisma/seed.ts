import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  const adminPasswordHash = await bcrypt.hash('Admin@123', 10);
  const userPasswordHash = await bcrypt.hash('User@123', 10);

  // 1. Admin Account
  const admin = await prisma.user.upsert({
    where: { email: 'admin@retail.com' },
    update: {},
    create: {
      name: 'Store Admin',
      email: 'admin@retail.com',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      wallet: {
        create: {
          balance: 0,
        },
      },
    },
  });

  // 2. Customer Accounts (₹500.00 = 50000 paise)
  const customers = [
    { name: 'Alice Sharma', email: 'alice@retail.com' },
    { name: 'Bob Verma', email: 'bob@retail.com' },
  ];

  for (const c of customers) {
    const existing = await prisma.user.findUnique({ where: { email: c.email } });
    if (!existing) {
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: c.name,
            email: c.email,
            passwordHash: userPasswordHash,
            role: 'CUSTOMER',
          },
        });
        const wallet = await tx.wallet.create({
          data: {
            userId: user.id,
            balance: 50000,
          },
        });
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: 'CREDIT',
            reason: 'INITIAL_SEED',
            amount: 50000,
            balanceAfter: 50000,
          },
        });
      });
    }
  }

  // 3. 10 Realistic Indian Food / Cafe Items
  const existingItems = await prisma.foodItem.count();
  if (existingItems === 0) {
    await prisma.foodItem.createMany({
      data: [
        {
          name: 'Punjabi Samosa (2 pcs)',
          description: 'Crispy golden pastry stuffed with spiced potatoes, green peas, and roasted cumin, served with mint & tamarind chutneys.',
          category: 'SNACKS',
          price: 4500, // ₹45.00
          stockQuantity: 25,
          prepTimeMinutes: 5,
          imageUrl: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'Mumbai Vada Pav',
          description: 'Iconic street-style spiced potato fritter tucked inside a buttered ladi pav with dry garlic chutney.',
          category: 'SNACKS',
          price: 4000, // ₹40.00
          stockQuantity: 4, // Low stock
          prepTimeMinutes: 6,
          imageUrl: 'https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'Paneer Tikka Roll',
          description: 'Char-grilled cottage cheese cubes marinated in tandoori spices, wrapped in a flaky paratha with pickled onions.',
          category: 'SNACKS',
          price: 14000, // ₹140.00
          stockQuantity: 15,
          prepTimeMinutes: 12,
          imageUrl: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'Butter Chicken & Garlic Naan',
          description: 'Rich, creamy tomato-fenugreek gravy with tender tandoori chicken, served alongside 2 buttered garlic naans.',
          category: 'MEALS',
          price: 28000, // ₹280.00
          stockQuantity: 12,
          prepTimeMinutes: 18,
          imageUrl: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'Hyderabadi Veg Dum Biryani',
          description: 'Fragrant basmati rice slow-cooked with saffron, caramelized onions, and seasonal vegetables, served with mirchi ka salan & raita.',
          category: 'MEALS',
          price: 22000, // ₹220.00
          stockQuantity: 3, // Low stock
          prepTimeMinutes: 15,
          imageUrl: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'Masala Dosa with Sambar',
          description: 'Crisp fermented rice-lentil crepe filled with spiced potato masala, accompanied by coconut chutney and hot sambar.',
          category: 'MEALS',
          price: 13000, // ₹130.00
          stockQuantity: 0, // Sold out
          prepTimeMinutes: 10,
          imageUrl: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'Adrak Elaichi Masala Chai',
          description: 'Freshly brewed Assam tea infused with crushed ginger, green cardamom, and whole milk.',
          category: 'BEVERAGES',
          price: 3500, // ₹35.00
          stockQuantity: 40,
          prepTimeMinutes: 4,
          imageUrl: 'https://images.unsplash.com/photo-1561336313-0bd5e0b27ec8?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'Mango Lassi',
          description: 'Chilled, velvety Alphonso mango and yogurt smoothie topped with crushed pistachios.',
          category: 'BEVERAGES',
          price: 9000, // ₹90.00
          stockQuantity: 18,
          prepTimeMinutes: 5,
          imageUrl: 'https://images.unsplash.com/photo-1527661591475-527312dd65f5?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'South Indian Filter Coffee',
          description: 'Traditional brass-dabara decoction coffee frothed with steamed milk.',
          category: 'BEVERAGES',
          price: 5000, // ₹50.00
          stockQuantity: 2, // Low stock
          prepTimeMinutes: 4,
          imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
        {
          name: 'Warm Gulab Jamun (2 pcs)',
          description: 'Melt-in-mouth khoya dumplings soaked in rose-cardamom sugar syrup, garnished with silver leaf.',
          category: 'DESSERTS',
          price: 6500, // ₹65.00
          stockQuantity: 20,
          prepTimeMinutes: 5,
          imageUrl: 'https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=600&q=80',
          isActive: true,
        },
      ],
    });
  }

  console.log(`Seeded admin (${admin.email}), customers (alice@retail.com, bob@retail.com), and 10 food items.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
