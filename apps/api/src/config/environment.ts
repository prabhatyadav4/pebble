import { z } from 'zod';

const environmentSchema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  ACCESS_TOKEN_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(3600)
    .default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  PUBLIC_APP_URL: z
    .string()
    .url()
    .default('http://localhost:5173')
    .refine(
      (value) => {
        const url = new URL(value);
        return (
          url.protocol === 'https:' ||
          ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        );
      },
      {
        message: 'PUBLIC_APP_URL must use HTTPS except on localhost.',
      },
    ),
  DAILY_SEND_LIMIT_PEBBLES: z.coerce
    .number()
    .int()
    .min(1)
    .max(Number.MAX_SAFE_INTEGER)
    .default(100_000),
  ESCROW_FEE_BPS: z.coerce.number().int().min(0).max(10_000).default(100),
  ESCROW_FEE_MIN_PEBBLES: z.coerce
    .number()
    .int()
    .min(1)
    .max(Number.MAX_SAFE_INTEGER)
    .default(1),
  ESCROW_CANCELLATION_CUTOFF_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(525_600)
    .default(1_440),
  ESCROW_INSPECTION_WINDOW_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(525_600)
    .default(2_880),
  ESCROW_SWEEP_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(86_400_000)
    .default(60_000),
  HANDOVER_TOKEN_TTL_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(10_080)
    .default(60),
  MINIO_ENDPOINT: z.string().url(),
  MINIO_ACCESS_KEY: z.string().min(1),
  MINIO_SECRET_KEY: z.string().min(1),
  MINIO_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/),
});

export function validateEnvironment(environment: Record<string, unknown>) {
  return environmentSchema.parse(environment);
}
