import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5001),
  MONGODB_URI: z.string().min(1).default('mongodb://localhost:27017/geq_academy'),
  FRONTEND_URL: z.string().min(1).default('http://localhost:3000'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('geq-dev-access-secret-key-change-in-production'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('geq-dev-refresh-secret-key-change-in-production'),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .min(16)
    .default('geq-dev-token-encryption-key-change-in-prod'),
  MASTER_ADMIN_NAME: z.string().min(2).default('GEQ Master Admin'),
  MASTER_ADMIN_WHATSAPP: z.string().min(8).default('+8801700000000'),
  MASTER_ADMIN_PASSWORD: z.string().min(8).default('MasterAdmin@123'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_REDIRECT_URI: z
    .string()
    .optional()
    .default('http://localhost:5001/api/meetings/google/callback'),
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().optional().default('mailto:admin@geqacademy.local'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment variables');
}

export const env = {
  ...parsed.data,
  allowedOrigins: parsed.data.FRONTEND_URL.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  isGoogleConfigured: Boolean(
    parsed.data.GOOGLE_CLIENT_ID && parsed.data.GOOGLE_CLIENT_SECRET
  ),
};
