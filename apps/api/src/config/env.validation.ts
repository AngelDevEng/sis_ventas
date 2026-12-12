import { z } from 'zod';

const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
    DATABASE_URL: z.string().refine(
      (value) => {
        try {
          const protocol = new URL(value).protocol;
          return protocol === 'postgres:' || protocol === 'postgresql:';
        } catch {
          return false;
        }
      },
      { message: 'must be a valid PostgreSQL connection URL' },
    ),
    FISCAL_MODE: z.enum(['mock', 'sandbox', 'production']).default('mock'),
    WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
    JWT_SECRET: z.string().min(32),
    AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
    AUTH_LOCKOUT_DURATION_MINUTES: z.coerce
      .number()
      .int()
      .min(1)
      .max(1440)
      .default(15),
    AUTH_ACCESS_TOKEN_TTL_MINUTES: z.coerce
      .number()
      .int()
      .min(5)
      .max(60)
      .default(15),
    AUTH_REFRESH_TOKEN_TTL_DAYS: z.coerce
      .number()
      .int()
      .min(1)
      .max(90)
      .default(7),
    AUTH_THROTTLE_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(1)
      .max(3600)
      .default(60),
    AUTH_THROTTLE_LIMIT: z.coerce.number().int().min(1).max(1000).default(10),
    INITIAL_ADMIN_EMAIL: z.string().email().optional(),
    INITIAL_ADMIN_PASSWORD: z.string().min(8).optional(),
  })
  .superRefine((environment, context) => {
    if (
      environment.FISCAL_MODE === 'production' &&
      environment.NODE_ENV !== 'production'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['FISCAL_MODE'],
        message: 'production fiscal mode is not allowed outside production',
      });
    }
  });

export function validateEnvironment(
  environment: Record<string, unknown>,
): Record<string, unknown> {
  const result = environmentSchema.safeParse(environment);

  if (!result.success) {
    const errors = result.error.issues
      .map(
        (issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`,
      )
      .join('; ');
    throw new Error(`Invalid environment configuration: ${errors}`);
  }

  return result.data;
}
