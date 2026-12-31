import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { User, FULL_ADMIN_PERMISSIONS } from '../models/User';
import { normalizeWhatsAppNumber, isValidWhatsAppNumber } from '../utils/whatsapp';

export async function ensureMasterAdminSeeded(): Promise<void> {
  const existing = await User.findOne({ role: 'master_admin' });
  if (existing) return;

  const whatsappNumber = normalizeWhatsAppNumber(env.MASTER_ADMIN_WHATSAPP);
  if (!isValidWhatsAppNumber(whatsappNumber)) {
    throw new Error(`Invalid MASTER_ADMIN_WHATSAPP format: ${env.MASTER_ADMIN_WHATSAPP}`);
  }

  const passwordHash = await bcrypt.hash(env.MASTER_ADMIN_PASSWORD, 12);
  await User.create({
    fullName: env.MASTER_ADMIN_NAME,
    whatsappNumber,
    passwordHash,
    role: 'master_admin',
    status: 'active',
    permissions: { ...FULL_ADMIN_PERMISSIONS },
    mustChangePassword: false,
  });

  if (env.NODE_ENV !== 'test') {
    console.log(`[Seed] Singleton Master Admin initialized (${whatsappNumber})`);
  }
}
