import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : v.toLowerCase() === 'true'));

const optionalStrictBool = (def?: boolean) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() || undefined : v),
    z.enum(['true', 'false']).optional().transform((v) => (v === undefined ? def : v === 'true')),
  );

const list = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),
  CORS_EXTRA_ORIGINS: list,

  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),

  GOOGLE_CLIENT_ID: z.string().default(''),
  GEMINI_API_KEY: z.string().default(''),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  COOKIE_NAME: z.string().default('chmsu_session'),
  COOKIE_SECURE: bool(false),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_DOMAIN: z.string().optional(),
  ALLOWED_EMAIL_DOMAINS: list,
  BOOTSTRAP_ADMIN_EMAILS: list,

  CLOUDINARY_CLOUD_NAME: z.string().default(''),
  CLOUDINARY_API_KEY: z.string().default(''),
  CLOUDINARY_API_SECRET: z.string().default(''),
  CLOUDINARY_FOLDER: z.string().default('chmsu-hazard-reports'),
  MAX_IMAGES_PER_REPORT: z.coerce.number().int().positive().default(5),
  MAX_IMAGE_SIZE_MB: z.coerce.number().positive().default(5),
  // Optional default for `npm run purge-images` (days after a report is closed before its photos are deleted)
  IMAGE_RETENTION_DAYS: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().positive().optional()),

  EMAIL_PROVIDER: z.enum(['resend', 'nodemailer', 'gmail-api', 'console']).default('console'),
  // Escape hatch for staging environments that deliberately do not send mail
  ALLOW_CONSOLE_EMAIL: bool(false),
  RESEND_API_KEY: z.string().default(''),
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: optionalStrictBool(),
  SMTP_REQUIRE_TLS: optionalStrictBool(true),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASS: z.string().default(''),
  GMAIL_CLIENT_ID: z.string().trim().default(''),
  GMAIL_CLIENT_SECRET: z.string().default(''),
  GMAIL_REFRESH_TOKEN: z.string().default(''),
  GMAIL_SENDER_EMAIL: z.string().trim().default(''),
  GMAIL_SENDER_NAME: z.string().trim().default('CHMSU DRRMO'),
  EMAIL_FROM: z.string().default('CHMSU DRRMO <noreply@example.com>'),
  EMAIL_REPLY_TO: z.string().optional(),
  // Absolute URL of the CHMSU logo used in emails (defaults to CLIENT_URL/assets/chmsu-logo.png)
  EMAIL_LOGO_URL: z.string().optional(),
  APP_TIMEZONE: z.string().default('Asia/Manila'),

  NOTIFICATION_BATCH_SIZE: z.coerce.number().int().positive().default(100),
  NOTIFICATION_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  NOTIFICATION_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  NOTIFICATION_RETRY_BASE_MS: z.coerce.number().int().positive().default(15000),
  EMAIL_RATE_PER_SECOND: z.coerce.number().positive().default(2),
  RUN_WORKER_IN_PROCESS: bool(true),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX: z.coerce.number().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().default(30),
  REPORT_RATE_LIMIT_MAX: z.coerce.number().default(20),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
   
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

if (parsed.data.COOKIE_SAMESITE === 'none' && !parsed.data.COOKIE_SECURE) {
  throw new Error('COOKIE_SAMESITE=none requires COOKIE_SECURE=true (browsers reject insecure cross-site cookies)');
}
if (parsed.data.NODE_ENV === 'production' && parsed.data.EMAIL_PROVIDER === 'console' && !parsed.data.ALLOW_CONSOLE_EMAIL) {
  throw new Error('EMAIL_PROVIDER=console would silently drop every email in production (campus alerts included). Set EMAIL_PROVIDER=resend, nodemailer, or gmail-api, or ALLOW_CONSOLE_EMAIL=true for a staging environment that should not send mail.');
}
if (parsed.data.NODE_ENV === 'production' && !parsed.data.GOOGLE_CLIENT_ID) {
  throw new Error('GOOGLE_CLIENT_ID is required in production');
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
