import type { Request, Response, NextFunction } from "express";

import { verifyToken, hasRole, type AuthClaims, type Role } from "@parikshahub/packages-contracts";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthClaims;
    }
  }
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({
      error: "AUTHENTICATION_REQUIRED",
    });
    return;
  }

  try {
    req.auth = verifyToken(header.slice(7));
    next();
  } catch {
    res.status(401).json({
      error: "INVALID_OR_EXPIRED_TOKEN",
    });
  }
}

export function requireRole(...allowed: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
      });
      return;
    }

    if (!hasRole(req.auth, allowed)) {
      res.status(403).json({
        error: "ACCESS_DENIED",
      });
      return;
    }

    next();
  };
}
