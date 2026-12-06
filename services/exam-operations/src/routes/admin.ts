import { Router } from "express";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";
import { planAdmitCards } from "../domain/admit-card-service.js";

export const examAdminRouter = Router();

examAdminRouter.use("/admin", (req, res, next) => {
  try {
    const header = req.headers.authorization;

    if (!header?.startsWith("Bearer ")) {
      res.status(401).json({ error: "UNAUTHORISED" });
      return;
    }

    const claims = verifyToken(header.slice(7));

    if (claims.role !== "ADMIN") {
      res.status(403).json({ error: "FORBIDDEN" });
      return;
    }

    next();
  } catch {
    res.status(401).json({ error: "INVALID_TOKEN" });
  }
});

examAdminRouter.post(
  "/admin/admit-cards/plan",
  async (req, res) => {
    try {
      const { examId } = z.object({
        examId: z.string().uuid(),
      }).parse(req.body);

      const result = await planAdmitCards(examId);

      res.json({
        success: true,
        result,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error
          ? error.message : "Planning failed",
      });
    }
  },
);

examAdminRouter.get(
  "/admin/admit-cards/status",
  async (_req, res) => {
    const db = createDatabase();

    try {
      const cards = await db.pool.query(
        `SELECT status, COUNT(*)::int AS count
         FROM admit_cards GROUP BY status`,
      );

      res.json({ cards: cards.rows });
    } catch {
      res.status(500).json({
        error: "STATUS_QUERY_FAILED",
      });
    } finally {
      await db.close();
    }
  },
);

