import { randomUUID } from "node:crypto";

import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

import {
  issueToken,
  verifyToken,
  hasRole,
  canAccessCandidate,
} from "../../packages/contracts/src/auth.js";

describe("Authentication and RBAC", () => {
  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", "test-secret-only-12345678901234567890");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("issues and verifies signed tokens", () => {
    const claims = {
      sub: randomUUID(),
      role: "CANDIDATE" as const,
    };

    expect(verifyToken(issueToken(claims))).toEqual(claims);
  });

  it("rejects invalid tokens", () => {
    expect(() => verifyToken("invalid")).toThrow();
  });

  it("rejects tokens signed with another secret", () => {
    const token = issueToken({
      sub: randomUUID(),
      role: "ADMIN",
    });

    vi.stubEnv("JWT_SECRET", "another-secret-only-12345678901234567890");

    expect(() => verifyToken(token)).toThrow();
  });

  it("allows authorised administrators", () => {
    expect(
      hasRole(
        {
          sub: randomUUID(),
          role: "ADMIN",
        },
        ["ADMIN"],
      ),
    ).toBe(true);
  });

  it("rejects candidate access to admin operations", () => {
    expect(
      hasRole(
        {
          sub: randomUUID(),
          role: "CANDIDATE",
        },
        ["ADMIN"],
      ),
    ).toBe(false);
  });

  it("allows candidates to view their own records", () => {
    const id = randomUUID();

    expect(
      canAccessCandidate(
        {
          sub: id,
          role: "CANDIDATE",
        },
        id,
      ),
    ).toBe(true);
  });

  it("prevents access to another candidate's records", () => {
    expect(
      canAccessCandidate(
        {
          sub: randomUUID(),
          role: "CANDIDATE",
        },
        randomUUID(),
      ),
    ).toBe(false);
  });

  it("rejects missing signing secrets", () => {
    vi.stubEnv("JWT_SECRET", "");

    expect(() =>
      issueToken({
        sub: randomUUID(),
        role: "ADMIN",
      }),
    ).toThrow();
  });
});
