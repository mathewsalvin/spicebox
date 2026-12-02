import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { serializeFoodItem } from '../utils/serializers';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const includeInactive = req.query.includeInactive === 'true';

    const items = await prisma.foodItem.findMany({
      where: {
        ...(includeInactive ? {} : { isActive: true }),
        ...(category && category !== 'ALL' ? { category } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { description: { contains: search } },
              ],
            }
          : {}),
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    res.json({ items: items.map(serializeFoodItem) });
  } catch (err) {
    console.error('Get menu error:', err);
    res.status(500).json({ error: 'Failed to fetch menu' });
  }
});

export default router;
