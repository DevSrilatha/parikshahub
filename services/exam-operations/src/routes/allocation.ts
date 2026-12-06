
import { Router } from "express";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { runAllocation } from "../domain/allocation-service.js";

export const allocationRouter = Router();

allocationRouter.post("/allocation/run", async (req, res) => {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Authentication required",
    });
    return;
  }

  try {
    const claims = verifyToken(header.slice(7));

    if (claims.role !== "ADMIN") {
      res.status(403).json({
        error: "Admin access required",
      });
      return;
    }
  } catch {
    res.status(401).json({
      error: "Invalid token",
    });
    return;
  }

  const parsed = z
    .object({
      examId: z.string().uuid(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid exam ID",
    });
    return;
  }

  try {
    const result = await runAllocation(parsed.data.examId);

    res.json(result);
  } catch (error) {
    console.error("Allocation failed", error);

    res.status(409).json({
      error: "ALLOCATION_FAILED",
    });
  }
});
