import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { serializeOrder } from '../utils/serializers';
import { createAtomicOrder, OrderError } from '../utils/orderService';

const router = Router();

const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        foodItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(99),
      })
    )
    .min(1, 'Cart cannot be empty'),
});

router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const orders = await prisma.order.findMany({
      where: { customerId: req.user!.userId },
      include: {
        customer: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            foodItem: { select: { id: true, name: true, imageUrl: true, category: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ orders: orders.map(serializeOrder) });
  } catch (err) {
    console.error('Get orders error:', err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

router.post('/', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }

  try {
    const result = await createAtomicOrder({
      customerId: req.user!.userId,
      items: parsed.data.items,
    });

    res.status(201).json(result);
  } catch (err) {
    if (err instanceof OrderError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Failed to place order' });
  }
});

export default router;
