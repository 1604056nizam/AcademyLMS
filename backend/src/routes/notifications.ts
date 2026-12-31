import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { PushSubscription } from '../models/PushSubscription';
import { getVapidPublicKey, sendPushToUser } from '../services/pushService';

const router = Router();
router.use(authenticate);

const subscribeSchema = z.object({
  endpoint: z.string().url('Valid push endpoint URL is required'),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

router.get('/vapid-public-key', async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const publicKey = await getVapidPublicKey();
    res.json({ publicKey });
  } catch (err) {
    next(err);
  }
});

router.post('/subscribe', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const data = subscribeSchema.parse(req.body);
    const userAgent = req.headers['user-agent']?.slice(0, 300);

    await PushSubscription.findOneAndUpdate(
      { endpoint: data.endpoint },
      {
        userId: req.user!._id,
        endpoint: data.endpoint,
        keys: data.keys,
        userAgent,
      },
      { upsert: true, new: true }
    );

    res.status(201).json({ message: 'Browser notifications enabled.' });
  } catch (err) {
    next(err);
  }
});

router.post('/unsubscribe', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const data = unsubscribeSchema.parse(req.body);
    await PushSubscription.deleteOne({
      userId: req.user!._id,
      endpoint: data.endpoint,
    });
    res.json({ message: 'Browser notifications disabled.' });
  } catch (err) {
    next(err);
  }
});

router.post('/test', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await sendPushToUser(req.user!._id.toString(), {
      title: 'জিইকিউ একাডেমি অ্যালার্ট চালু হয়েছে',
      body: 'এখন থেকে ক্লাসের সময় ও নতুন বার্তার অ্যালার্ট এই ব্রাউজারে পাবেন!',
      url: '/chat',
      tag: 'geq-test',
    });
    res.json({ message: 'Test notification dispatched.' });
  } catch (err) {
    next(err);
  }
});

export default router;
