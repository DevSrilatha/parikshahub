import { Router } from "express";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";

export const answerKeyRouter = Router();

const DEMO_SHIFTS = [
  "33333333-3333-4333-8333-333333333331",
  "33333333-3333-4333-8333-333333333332",
  "33333333-3333-4333-8333-333333333333",
];

answerKeyRouter.use("/admin/answer-keys", (req, res, next) => {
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

const questionSchema = z.object({
  shiftId: z.string().uuid(),
  questionNumber: z.number().int().min(1).max(150),
  acceptedAnswers: z.array(
    z.enum(["A", "B", "C", "D"]),
  ).max(4),
  dropped: z.boolean(),
}).refine(
  (q) => q.dropped || q.acceptedAnswers.length > 0,
  "A non-dropped question requires a correct answer",
);

answerKeyRouter.get(
  "/admin/answer-keys",
  async (req, res) => {
    const db = createDatabase();

    try {
      const examId = z.string().uuid().parse(
        req.query.examId,
      );

      const result = await db.pool.query(
        `SELECT k.*,
          (SELECT COUNT(*)::int
           FROM answer_key_questions q
           WHERE q.key_version_id=k.id) AS question_count
         FROM answer_key_versions k
         WHERE exam_id=$1
         ORDER BY version DESC`,
        [examId],
      );

      res.json({ keys: result.rows });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error
          ? error.message : "Request failed",
      });
    } finally {
      await db.close();
    }
  },
);

answerKeyRouter.get(
  "/admin/answer-keys/:id",
  async (req, res) => {
    const db = createDatabase();

    try {
      const id = z.string().uuid().parse(req.params.id);

      const key = await db.pool.query(
        `SELECT * FROM answer_key_versions WHERE id=$1`,
        [id],
      );

      if (!key.rows[0]) {
        res.status(404).json({ error: "KEY_NOT_FOUND" });
        return;
      }

      const questions = await db.pool.query(
        `SELECT shift_id AS "shiftId",
                question_number AS "questionNumber",
                accepted_answers AS "acceptedAnswers",
                dropped
         FROM answer_key_questions
         WHERE key_version_id=$1
         ORDER BY shift_id,question_number`,
        [id],
      );

      res.json({
        key: key.rows[0],
        questions: questions.rows,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error
          ? error.message : "Request failed",
      });
    } finally {
      await db.close();
    }
  },
);

answerKeyRouter.post(
  "/admin/answer-keys",
  async (req, res) => {
    const db = createDatabase();

    try {
      const input = z.object({
        examId: z.literal(
          "11111111-1111-4111-8111-111111111111",
        ),
        reason: z.string().trim().min(5).max(1000),
        status: z.enum(["PROVISIONAL", "FINAL"]),
        questions: z.array(questionSchema).length(450),
      }).parse(req.body);

      const identifiers = new Set<string>();

      for (const question of input.questions) {
        if (!DEMO_SHIFTS.includes(question.shiftId)) {
          throw new Error("Unknown examination shift");
        }

        const identifier =
          `${question.shiftId}:${question.questionNumber}`;

        if (identifiers.has(identifier)) {
          throw new Error("Duplicate question");
        }

        identifiers.add(identifier);

        if (
          new Set(question.acceptedAnswers).size !==
          question.acceptedAnswers.length
        ) {
          throw new Error("Duplicate accepted answer");
        }
      }

      const client = await db.pool.connect();

      try {
        await client.query("BEGIN");

        await client.query(
          `SELECT pg_advisory_xact_lock(
            hashtext($1)
          )`,
          [`answer-key:${input.examId}`],
        );

        const latest = await client.query(
          `SELECT COALESCE(MAX(version),0)::int AS version
           FROM answer_key_versions
           WHERE exam_id=$1`,
          [input.examId],
        );

        const version = latest.rows[0].version + 1;

        const created = await client.query(
          `INSERT INTO answer_key_versions
           (exam_id,version,status,reason,published_at)
           VALUES ($1,$2,$3,$4,now())
           RETURNING *`,
          [
            input.examId,
            version,
            input.status,
            input.reason,
          ],
        );

        const key = created.rows[0];

        for (const question of input.questions) {
          await client.query(
            `INSERT INTO answer_key_questions
             (key_version_id,shift_id,question_number,
              accepted_answers,dropped)
             VALUES ($1,$2,$3,$4,$5)`,
            [
              key.id,
              question.shiftId,
              question.questionNumber,
              question.acceptedAnswers,
              question.dropped,
            ],
          );
        }

        await client.query("COMMIT");

        res.status(201).json({
          key,
          questionCount: input.questions.length,
        });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error
          ? error.message : "Creation failed",
      });
    } finally {
      await db.close();
    }
  },
);
