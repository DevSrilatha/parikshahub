import jwt from "jsonwebtoken";
import { z } from "zod";

export const roles = [
  "CANDIDATE",
  "ADMIN",
  "SCANNING_HUB",
  "REVIEWER",
  "DEPARTMENT",
  "CENTRE_OPERATOR",
] as const;

export type Role = (typeof roles)[number];

const claimsSchema = z.object({
  sub: z.string().min(1),
  role: z.enum(roles),
  departmentId: z.string().optional(),
  hubId: z.string().optional(),
  centreId: z.string().optional(),
});

export type AuthClaims = z.infer<typeof claimsSchema>;

function getSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }

  return secret;
}

export function issueToken(claims: AuthClaims): string {
  return jwt.sign(claimsSchema.parse(claims), getSecret(), {
    algorithm: "HS256",
    expiresIn: "1h",
    issuer: "parikshahub",
    audience: "parikshahub-api",
  });
}

export function verifyToken(token: string): AuthClaims {
  const decoded = jwt.verify(token, getSecret(), {
    algorithms: ["HS256"],
    issuer: "parikshahub",
    audience: "parikshahub-api",
  });

  return claimsSchema.parse(decoded);
}

export function hasRole(claims: AuthClaims, allowed: readonly Role[]): boolean {
  return allowed.includes(claims.role);
}

export function canAccessCandidate(claims: AuthClaims, candidateId: string): boolean {
  return claims.role === "ADMIN" || (claims.role === "CANDIDATE" && claims.sub === candidateId);
}
