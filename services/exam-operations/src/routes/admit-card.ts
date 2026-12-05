import { Router } from "express";
import { resolve, basename } from "node:path";
import { access } from "node:fs/promises";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";

export const admitCardRouter = Router();

let database: ReturnType<typeof createDatabase> | undefined;

function pool() {
  database ??= createDatabase();
  return database.pool;
}

admitCardRouter.get("/admit-cards", async (req, res) => {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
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

  try {
    const result = await pool().query(
      `SELECT ac.id, ac.exam_id, ac.version,
              ac.status, ac.generated_at,
              c.name AS centre_name,
              c.address AS centre_address,
              s.seat_number, sh.shift_number,
              sh.starts_at, sh.ends_at
       FROM admit_cards ac
       JOIN allocations a ON a.id = ac.allocation_id
       JOIN seats s ON s.id = a.seat_id
       JOIN centres c ON c.id = s.centre_id
       JOIN shifts sh ON sh.id = s.shift_id
       WHERE ac.candidate_id = $1
       AND a.status = 'ACTIVE'
       AND c.status = 'ACTIVE'
       AND s.enabled = true
       ORDER BY ac.version DESC`,
      [candidateId],
    );

    res.json(result.rows);
  } catch {
    res.status(500).json({ error: "Admit card lookup failed" });
  }
});

admitCardRouter.get("/admit-cards/verify/:token", async (req, res) => {
  const token = z.string().uuid().safeParse(req.params.token);

  res.setHeader("Cache-Control", "no-store");

  if (!token.success) {
    res.status(404).json({ valid: false });
    return;
  }

  try {
    const result = await pool().query(
      `SELECT ac.id, ac.version, ac.status,
              a.status AS allocation_status,
              c.status AS centre_status,
              s.enabled
       FROM admit_cards ac
       JOIN allocations a ON a.id = ac.allocation_id
       JOIN seats s ON s.id = a.seat_id
       JOIN centres c ON c.id = s.centre_id
       WHERE ac.qr_token = $1`,
      [token.data],
    );

    const card = result.rows[0];

    if (
      !card ||
      card.status !== "READY" ||
      card.allocation_status !== "ACTIVE" ||
      card.centre_status !== "ACTIVE" ||
      !card.enabled
    ) {
      res.status(404).json({
        valid: false,
        message: "Invalid or inactive admit card",
      });
      return;
    }

    res.json({
      valid: true,
      cardId: card.id,
      version: card.version,
    });
  } catch {
    res.status(503).json({
      valid: false,
      message: "Verification temporarily unavailable",
    });
  }
});

admitCardRouter.get("/admit-cards/:id/download", async (req, res) => {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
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

  const cardId = z.string().uuid().safeParse(req.params.id);

  if (!cardId.success) {
    res.status(400).json({ error: "Invalid card ID" });
    return;
  }

  try {
    const result = await pool().query(
      `SELECT ac.object_key
       FROM admit_cards ac
       JOIN allocations a ON a.id = ac.allocation_id
       JOIN seats s ON s.id = a.seat_id
       JOIN centres c ON c.id = s.centre_id
       WHERE ac.id = $1
       AND ac.candidate_id = $2
       AND ac.status = 'READY'
       AND a.status = 'ACTIVE'
       AND c.status = 'ACTIVE'
       AND s.enabled = true`,
      [cardId.data, candidateId],
    );

    const card = result.rows[0];

    if (!card?.object_key) {
      res.status(404).json({ error: "Admit card unavailable" });
      return;
    }

    const filename = basename(card.object_key);

    if (!/^[a-f0-9-]+\.pdf$/i.test(filename)) {
      res.status(500).json({ error: "Invalid storage reference" });
      return;
    }

    const directory = resolve(process.env.ADMIT_CARD_DIRECTORY ?? "./generated/admit-cards");

    const file = resolve(directory, filename);

    await access(file);

    res.setHeader("Cache-Control", "private, no-store");

    res.download(file, "ParikshaHub-Admit-Card.pdf");
  } catch {
    res.status(503).json({ error: "Download unavailable" });
  }
});
