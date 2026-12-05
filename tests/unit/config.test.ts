import { describe, expect, it } from "vitest";

import {
  BaseConfigSchema,
  PortSchema,
  DatabaseConfigSchema,
  MessagingConfigSchema,
  RedisConfigSchema,
  AuthConfigSchema,
  validateConfig,
} from "../../packages/config/src/index.js";

describe("Environment validation", () => {
  it("provides default configuration", () => {
    const config = validateConfig(BaseConfigSchema, {});

    expect(config.NODE_ENV).toBe("development");
    expect(config.LOG_LEVEL).toBe("info");
    expect(config.CLOCK_MODE).toBe("real");
  });

  it("accepts valid ports", () => {
    expect(PortSchema.parse("3000")).toBe(3000);
  });

  it("rejects invalid ports", () => {
    expect(() => PortSchema.parse("70000")).toThrow();
  });

  it("rejects invalid environments", () => {
    expect(() =>
      validateConfig(BaseConfigSchema, {
        NODE_ENV: "invalid",
      }),
    ).toThrow();
  });

  it("validates PostgreSQL connections", () => {
    expect(() =>
      validateConfig(DatabaseConfigSchema, {
        DATABASE_URL: "postgresql://user:pass@localhost:5432/test",
      }),
    ).not.toThrow();
  });

  it("rejects missing database configuration", () => {
    expect(() => validateConfig(DatabaseConfigSchema, {})).toThrow();
  });

  it("validates RabbitMQ connections", () => {
    expect(() =>
      validateConfig(MessagingConfigSchema, {
        RABBITMQ_URL: "amqp://localhost:5672",
      }),
    ).not.toThrow();
  });

  it("validates Redis connections", () => {
    expect(() =>
      validateConfig(RedisConfigSchema, {
        REDIS_URL: "redis://localhost:6379",
      }),
    ).not.toThrow();
  });

  it("rejects weak JWT secrets", () => {
    expect(() =>
      validateConfig(AuthConfigSchema, {
        JWT_SECRET: "weak",
      }),
    ).toThrow();
  });

  it("accepts sufficiently long JWT secrets", () => {
    expect(() =>
      validateConfig(AuthConfigSchema, {
        JWT_SECRET: "a".repeat(64),
      }),
    ).not.toThrow();
  });

  it("rejects unsupported connection protocols", () => {
    expect(() =>
      validateConfig(DatabaseConfigSchema, {
        DATABASE_URL: "https://localhost",
      }),
    ).toThrow();
  });

  it("rejects placeholder JWT secrets", () => {
    expect(() =>
      validateConfig(AuthConfigSchema, {
        JWT_SECRET: "replace_with_secure_random_secret",
      }),
    ).toThrow();
  });
});
