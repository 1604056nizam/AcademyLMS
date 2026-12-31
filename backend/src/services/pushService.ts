import * as webPushImport from 'web-push';
import { env } from '../config/env';
import { AppSetting } from '../models/AppSetting';
import { PushSubscription } from '../models/PushSubscription';

const webPush =
  (webPushImport as unknown as { default?: typeof webPushImport }).default || webPushImport;

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let cachedKeys: VapidKeys | null = null;
let initPromise: Promise<VapidKeys> | null = null;

async function ensureVapidKeys(): Promise<VapidKeys> {
  if (cachedKeys) return cachedKeys;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
      cachedKeys = {
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
      };
    } else {
      const existing = await AppSetting.findOne({ key: 'web_push_vapid' });
      if (existing?.value?.publicKey && existing?.value?.privateKey) {
        cachedKeys = {
          publicKey: existing.value.publicKey,
          privateKey: existing.value.privateKey,
        };
      } else {
        const generated = webPush.generateVAPIDKeys();
        try {
          await AppSetting.create({
            key: 'web_push_vapid',
            value: {
              publicKey: generated.publicKey,
              privateKey: generated.privateKey,
            },
          });
          cachedKeys = generated;
        } catch {
          const raced = await AppSetting.findOne({ key: 'web_push_vapid' });
          cachedKeys = raced?.value?.publicKey
            ? { publicKey: raced.value.publicKey, privateKey: raced.value.privateKey }
            : generated;
        }
      }
    }

    webPush.setVapidDetails(env.VAPID_SUBJECT, cachedKeys.publicKey, cachedKeys.privateKey);
    return cachedKeys;
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

export async function getVapidPublicKey(): Promise<string> {
  const keys = await ensureVapidKeys();
  return keys.publicKey;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (env.NODE_ENV === 'test') return;

  try {
    await ensureVapidKeys();
    const subscriptions = await PushSubscription.find({ userId });
    if (subscriptions.length === 0) return;

    const jsonPayload = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/chat',
      tag: payload.tag || 'geq-academy-alert',
    });

    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webPush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.keys.p256dh,
                auth: sub.keys.auth,
              },
            },
            jsonPayload
          );
        } catch (err) {
          const statusCode = (err as { statusCode?: number }).statusCode;
          // Clean up expired or revoked browser push endpoints
          if (statusCode === 404 || statusCode === 410) {
            await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
          }
        }
      })
    );
  } catch (err) {
    console.error('[WebPush Error]', err);
  }
}
