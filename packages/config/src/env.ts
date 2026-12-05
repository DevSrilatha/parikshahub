import { z } from "zod";

export const PortSchema = z.coerce.number().int().min(1).max(65535);

export const BaseConfigSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"]).default("info"),

  CLOCK_MODE: z.enum(["real", "manual"]).default("real"),
});

function protocolUrl(protocols: string[]) {
  return z
    .url()
    .refine(
      (value) => protocols.includes(new URL(value).protocol),
      "Unsupported connection protocol",
    );
}

export const DatabaseConfigSchema = z.object({
  DATABASE_URL: protocolUrl(["postgresql:", "postgres:"]),
});

export const MessagingConfigSchema = z.object({
  RABBITMQ_URL: protocolUrl(["amqp:", "amqps:"]),
});

export const RedisConfigSchema = z.object({
  REDIS_URL: protocolUrl(["redis:", "rediss:"]),
});

export const AuthConfigSchema = z.object({
  JWT_SECRET: z
    .string()
    .min(32)
    .refine(
      (value) => value !== "replace_with_secure_random_secret",
      "Replace the placeholder JWT secret",
    ),
  JWT_EXPIRY: z.string().min(1).default("1h"),
});

export function validateConfig<T extends z.ZodType>(
  schema: T,
  input: unknown = process.env,
): z.infer<T> {
  const result = schema.safeParse(input);

  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join(".") || "configuration");

    throw new Error("Invalid environment configuration: " + fields.join(", "));
  }

  return result.data;
}
