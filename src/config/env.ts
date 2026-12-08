import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  API_PREFIX: z.string().min(1).default('/api/v1'),
  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required')
    .transform((value) => value.replace(/^["']|["']$/g, '')),
  JWT_ACCESS_SECRET: z.string().min(1, 'JWT_ACCESS_SECRET is required'),
  JWT_REFRESH_SECRET: z.string().min(1, 'JWT_REFRESH_SECRET is required'),
  CORS_ORIGIN: z.string().min(1).default('*'),
  /** Optional SMTP — without it, reset codes are logged (and returned in development). */
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  EMAIL_FROM: z.string().optional().default('Offility <noreply@offility.app>'),
  APP_NAME: z.string().optional().default('Offility'),
  /** Razorpay test/live keys. Leave empty to use local mock checkout. */
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  /**
   * Force mock payments even when keys are present.
   * Accepts true/false/1/0 (case-insensitive).
   */
  RAZORPAY_MOCK: z
    .string()
    .optional()
    .default('false')
    .transform((value) => ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase())),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  throw new Error(`Invalid environment configuration:\n${details}`);
}

export const env = {
  ...parsed.data,
  SMTP_HOST: parsed.data.SMTP_HOST.trim(),
  SMTP_USER: parsed.data.SMTP_USER.trim(),
  // Gmail app passwords are often copied with spaces — strip them.
  SMTP_PASS: parsed.data.SMTP_PASS.replace(/\s+/g, ''),
  EMAIL_FROM: parsed.data.EMAIL_FROM.trim(),
  APP_NAME: parsed.data.APP_NAME.trim(),
  RAZORPAY_KEY_ID: parsed.data.RAZORPAY_KEY_ID.trim(),
  RAZORPAY_KEY_SECRET: parsed.data.RAZORPAY_KEY_SECRET.trim(),
};

export type Env = typeof env;
