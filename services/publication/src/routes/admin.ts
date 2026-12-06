import { Router } from "express";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";
import {
  activatePublication,
} from "../domain/publication-service.js";

export const publicationAdminRouter = Router();

publicationAdminRouter.use(
  "/admin/publication",
  (req, res, next) => {
    try {
      const header = req.headers.authorization;

      if (!header?.startsWith("Bearer ")) {
        res.status(401).json({
          error: "UNAUTHORISED",
        });
        return;
      }

      const claims = verifyToken(header.slice(7));

      if (claims.role !== "ADMIN") {
        res.status(403).json({
          error: "FORBIDDEN",
        });
        return;
      }

      next();
    } catch {
      res.status(401).json({
        error: "INVALID_TOKEN",
      });
    }
  },
);

publicationAdminRouter.get(
  "/admin/publication/revisions",
  async (req, res) => {
    const db = createDatabase();

    try {
      const examId = z.string().uuid().parse(
        req.query.examId,
      );

      const result = await db.pool.query(
        `SELECT * FROM result_revisions
         WHERE exam_id=$1
         ORDER BY revision_number DESC`,
        [examId],
      );

      res.json({ revisions: result.rows });
    } catch {
      res.status(400).json({
        error: "REVISION_QUERY_FAILED",
      });
    } finally {
      await db.close();
    }
  },
);

publicationAdminRouter.post(
  "/admin/publication/activate",
  async (req, res) => {
    try {
      const input = z.object({
        revisionId: z.string().uuid(),
      }).parse(req.body);

      // Always use the server clock.
      // The browser cannot override publication time.
      const result = await activatePublication(
        input.revisionId,
        new Date(),
      );

      res.json({
        success: true,
        result,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error
          ? error.message
          : "Publication failed",
      });
    }
  },
);

