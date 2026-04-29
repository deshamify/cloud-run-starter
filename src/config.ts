import { z } from 'zod';

const NodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');
const LogLevelSchema = z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info');

const ConfigSchema = z.object({
  NODE_ENV: NodeEnvSchema,
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: LogLevelSchema,
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  GOOGLE_CLOUD_PROJECT: z.string().optional(),
  K_SERVICE: z.string().optional(),
  API_KEYS: z
    .string()
    .default('')
    .transform((s) =>
      s
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
    )
    .refine((keys) => process.env.NODE_ENV !== 'production' || keys.length > 0, {
      message: 'API_KEYS must be set in production',
    }),
  OPENAI_API_KEY: z
    .string()
    .default('')
    .refine((v) => process.env.NODE_ENV !== 'production' || v.length > 0, {
      message: 'OPENAI_API_KEY must be set in production',
    }),
  OPENAI_VECTOR_STORE_ID: z
    .string()
    .default('')
    .refine((v) => process.env.NODE_ENV !== 'production' || v.length > 0, {
      message: 'OPENAI_VECTOR_STORE_ID must be set in production',
    }),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const config: Config = loadConfig();

export function isRunningOnCloudRun(c: Config = config): boolean {
  return Boolean(c.K_SERVICE);
}
