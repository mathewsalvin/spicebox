import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { toPaise, toRupees } from '../utils/currency';
import { serializeWalletTransaction } from '../utils/serializers';
import { getIO } from '../socket';

const router = Router();

const topupSchema = z.object({
  amount: z
    .number({ invalid_type_error: 'Amount must be a number' })
    .min(1, 'Minimum top-up is ₹1')
    .max(10000, 'Maximum top-up is ₹10,000'),
});

router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const typeFilter = typeof req.query.type === 'string' ? req.query.type : undefined;
    const reasonFilter = typeof req.query.reason === 'string' ? req.query.reason : undefined;

    const wallet = await prisma.wallet.findUnique({
      where: { userId: req.user!.userId },
    });

    if (!wallet) {
      res.status(404).json({ error: 'Wallet not found' });
      return;
    }

    const transactions = await prisma.walletTransaction.findMany({
      where: {
        walletId: wallet.id,
        ...(typeFilter && typeFilter !== 'ALL' ? { type: typeFilter } : {}),
        ...(reasonFilter && reasonFilter !== 'ALL' ? { reason: reasonFilter } : {}),
      },
      include: {
        order: {
          select: { orderNumber: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      balance: toRupees(wallet.balance),
      updatedAt: wallet.updatedAt,
      transactions: transactions.map(serializeWalletTransaction),
    });
  } catch (err) {
    console.error('Get wallet error:', err);
    res.status(500).json({ error: 'Failed to fetch wallet' });
  }
});

router.post('/topup', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = topupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }

  const amountPaise = toPaise(parsed.data.amount);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({
        where: { userId: req.user!.userId },
      });

      if (!wallet) {
        throw new Error('WALLET_NOT_FOUND');
      }

      const updatedWallet = await tx.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: amountPaise } },
      });

      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          type: 'CREDIT',
          reason: 'SELF_TOPUP',
          amount: amountPaise,
          balanceAfter: updatedWallet.balance,
        },
        include: {
          order: { select: { orderNumber: true } },
        },
      });

      return { wallet: updatedWallet, transaction };
    });

    const newBalance = toRupees(result.wallet.balance);

    try {
      getIO().to(`user:${req.user!.userId}`).emit('wallet:updated', {
        balance: newBalance,
      });
    } catch {
      // Socket not initialized in tests
    }

    res.json({
      balance: newBalance,
      transaction: serializeWalletTransaction(result.transaction),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'WALLET_NOT_FOUND') {
      res.status(404).json({ error: 'Wallet not found' });
      return;
    }
    console.error('Top-up error:', err);
    res.status(500).json({ error: 'Failed to top up wallet' });
  }
});

export default router;
