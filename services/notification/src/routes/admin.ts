import { Router } from "express";
import { verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";

export const notificationAdminRouter = Router();

notificationAdminRouter.get(
  "/admin/notifications/status",
  async (req, res) => {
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
    } catch {
      res.status(401).json({ error: "INVALID_TOKEN" });
      return;
    }

    const db = createDatabase();

    try {
      const result = await db.pool.query(
        `SELECT channel,status,
          COUNT(*)::int AS count
         FROM notifications
         GROUP BY channel,status
         ORDER BY channel,status`,
      );

      res.json({
        notifications: result.rows,
      });
    } catch {
      res.status(500).json({
        error: "STATUS_QUERY_FAILED",
      });
    } finally {
      await db.close();
    }
  },
);
