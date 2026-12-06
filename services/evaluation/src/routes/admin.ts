import { Router } from "express";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { runScoring } from "../domain/scoring-service.js";

export const evaluationAdminRouter = Router();

evaluationAdminRouter.use("/admin", (req, res, next) => {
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

evaluationAdminRouter.post(
  "/admin/scoring/run",
  async (req, res) => {
    try {
      const input = z.object({
        examId: z.string().uuid(),
        keyVersionId: z.string().uuid(),
      }).parse(req.body);

      const result = await runScoring(
        input.examId,
        input.keyVersionId,
      );

      res.json({
        success: true,
        result,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error
          ? error.message : "Scoring failed",
      });
    }
  },
);

