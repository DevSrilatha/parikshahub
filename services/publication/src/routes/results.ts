import { Router } from "express";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";

export const resultRouter = Router();

let database: ReturnType<typeof createDatabase> | undefined;

resultRouter.get("/results/:examId", async (req, res) => {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Authentication required",
    });
    return;
  }

  let candidateId: string;

  try {
    const claims = verifyToken(header.slice(7));

    if (claims.role !== "CANDIDATE") {
      res.status(403).json({ error: "Access denied" });
      return;
    }

    candidateId = z.string().uuid().parse(claims.sub);
  } catch {
    res.status(401).json({ error: "Invalid token" });
    return;
  }

  const examId = z.string().uuid().safeParse(req.params.examId);

  if (!examId.success) {
    res.status(400).json({ error: "Invalid exam ID" });
    return;
  }

  try {
    database ??= createDatabase();

    const result = await database.pool.query(
      `SELECT
         r.exam_id,
         r.revision_number,
         r.published_at,
         r.reason,
         c.raw_marks,
         c.normalised_marks,
         c.wrong_count,
         c.score_explanation,
         m.rank
       FROM publication_heads h
       JOIN result_revisions r
         ON r.id=h.active_revision_id
       JOIN candidate_results c
         ON c.revision_id=r.id
       JOIN merit_lists m
         ON m.revision_id=r.id
         AND m.candidate_id=c.candidate_id
       WHERE h.exam_id=$1
       AND c.candidate_id=$2
       AND r.status='PUBLISHED'
       AND r.publish_at <= now()
       AND r.published_at <= now()`,
      [examId.data, candidateId],
    );

    res.setHeader("Cache-Control", "private, no-store");

    if (!result.rows[0]) {
      res.status(404).json({
        error: "Result not available",
      });
      return;
    }

    res.json(result.rows[0]);
  } catch {
    res.status(503).json({
      error: "Result lookup temporarily unavailable",
    });
  }
});
