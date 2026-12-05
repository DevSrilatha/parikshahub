import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { issueToken, verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";

export const financeRouter = Router();

let database: ReturnType<typeof createDatabase> | undefined;

function pool() {
  database ??= createDatabase();
  return database.pool;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");

  if (!salt || !hash) return false;

  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function candidateId(req: Request): string {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    throw new ApiError(401, "Authentication required");
  }

  try {
    const claims = verifyToken(header.slice(7));

    if (claims.role !== "CANDIDATE") {
      throw new ApiError(403, "Candidate access required");
    }

    return z.string().uuid().parse(claims.sub);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(401, "Invalid token");
  }
}

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function route(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

const registrationSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phone: z.string().min(10).max(16).optional(),
});

financeRouter.post(
  "/auth/register",
  route(async (req, res) => {
    const data = registrationSchema.parse(req.body);

    const result = await pool().query(
      `INSERT INTO candidates
      (name, email, password_hash, date_of_birth, phone)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, name, email`,
      [
        data.name,
        data.email.toLowerCase(),
        hashPassword(data.password),
        data.dateOfBirth,
        data.phone ?? null,
      ],
    );

    const candidate = result.rows[0];

    res.status(201).json({
      candidate,
      token: issueToken({
        sub: candidate.id,
        role: "CANDIDATE",
      }),
    });
  }),
);

financeRouter.post(
  "/auth/login",
  route(async (req, res) => {
    const data = z
      .object({
        email: z.string().email(),
        password: z.string().max(128),
      })
      .parse(req.body);

    const result = await pool().query(
      `SELECT id, name, email, password_hash
     FROM candidates
     WHERE email = $1`,
      [data.email.toLowerCase()],
    );

    const candidate = result.rows[0];

    if (!candidate || !verifyPassword(data.password, candidate.password_hash)) {
      throw new ApiError(401, "Invalid credentials");
    }

    res.json({
      candidate: {
        id: candidate.id,
        name: candidate.name,
        email: candidate.email,
      },
      token: issueToken({
        sub: candidate.id,
        role: "CANDIDATE",
      }),
    });
  }),
);

financeRouter.post(
  "/applications",
  route(async (req, res) => {
    const id = candidateId(req);

    const data = z
      .object({
        examId: z.string().uuid(),
        districtPreferences: z
          .array(z.string().min(1))
          .length(3)
          .refine((items) => new Set(items).size === 3),
        requiresAccessibleSeat: z.boolean().default(false),
        requiresScribe: z.boolean().default(false),
      })
      .parse(req.body);

    const result = await pool().query(
      `INSERT INTO applications
      (candidate_id, exam_id, district_preferences,
       requires_accessible_seat, requires_scribe,
       fee_waiver_approved, status, submitted_at)
     VALUES ($1, $2, $3, $4, $5, false, 'FEE_PENDING', now())
     RETURNING *`,
      [id, data.examId, data.districtPreferences, data.requiresAccessibleSeat, data.requiresScribe],
    );

    res.status(201).json(result.rows[0]);
  }),
);

financeRouter.get(
  "/applications",
  route(async (req, res) => {
    const id = candidateId(req);

    const result = await pool().query(
      `SELECT * FROM applications
     WHERE candidate_id = $1
     ORDER BY created_at DESC`,
      [id],
    );

    res.json(result.rows);
  }),
);

financeRouter.get(
  "/applications/:id",
  route(async (req, res) => {
    const id = candidateId(req);
    const applicationId = z.string().uuid().parse(req.params.id);

    const result = await pool().query(
      `SELECT * FROM applications
     WHERE id = $1 AND candidate_id = $2`,
      [applicationId, id],
    );

    if (!result.rows[0]) {
      throw new ApiError(404, "Application not found");
    }

    res.json(result.rows[0]);
  }),
);

financeRouter.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: error.message });
    return;
  }

  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: "VALIDATION_FAILED",
      details: error.issues,
    });
    return;
  }

  if ((error as { code?: string })?.code === "23505") {
    res.status(409).json({
      error: "RECORD_ALREADY_EXISTS",
    });
    return;
  }

  console.error("Application Finance request failed");
  res.status(500).json({ error: "INTERNAL_ERROR" });
});
