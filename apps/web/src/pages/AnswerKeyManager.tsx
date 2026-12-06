import { useState } from "react";

const API =
  import.meta.env.VITE_API_URL ??
  "http://localhost:3000/api";

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

const SHIFTS = [
  "33333333-3333-4333-8333-333333333331",
  "33333333-3333-4333-8333-333333333332",
  "33333333-3333-4333-8333-333333333333",
];

type Question = {
  shiftId: string;
  questionNumber: number;
  acceptedAnswers: string[];
  dropped: boolean;
};

type KeyVersion = {
  id: string;
  version: number;
  status: string;
  reason: string;
  question_count: number;
};

function initialQuestions(): Question[] {
  return SHIFTS.flatMap((shiftId) =>
    Array.from({ length: 150 }, (_, i) => ({
      shiftId,
      questionNumber: i + 1,
      acceptedAnswers: [],
      dropped: false,
    })),
  );
}

export default function AnswerKeyManager(
  { token }: { token: string },
) {
  const [keys, setKeys] = useState<KeyVersion[]>([]);
  const [questions, setQuestions] =
    useState<Question[]>(initialQuestions);

  const [shift, setShift] = useState(SHIFTS[0]);
  const [reason, setReason] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [output, setOutput] = useState("");

  async function request(
    path: string,
    method = "GET",
    body?: unknown,
  ) {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined
        ? undefined
        : JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error ?? `Request failed (${response.status})`,
      );
    }

    return data;
  }

  async function execute(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      await action();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message : "Operation failed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    const data = await request(
      `/admin/answer-keys?examId=${EXAM_ID}`,
    );

    setKeys(data.keys ?? []);
  }

  async function loadKey(id: string) {
    const data = await request(
      `/admin/answer-keys/${id}`,
    );

    const previous = data.questions as Question[];

    const merged = initialQuestions().map(
      (question) =>
        previous.find(
          (q) =>
            q.shiftId === question.shiftId &&
            q.questionNumber === question.questionNumber,
        ) ?? question,
    );

    setQuestions(merged);
    setSelectedId(id);
    setReason("");
    setNotice(
      "Key loaded. Edits will create a separate version.",
    );
  }

  function updateQuestion(
    number: number,
    update: (q: Question) => Question,
  ) {
    setQuestions((previous) =>
      previous.map((q) =>
        q.shiftId === shift &&
        q.questionNumber === number
          ? update(q)
          : q,
      ),
    );
  }

  function toggleAnswer(number: number, answer: string) {
    updateQuestion(number, (q) => ({
      ...q,
      dropped: false,
      acceptedAnswers: q.acceptedAnswers.includes(answer)
        ? q.acceptedAnswers.filter((a) => a !== answer)
        : [...q.acceptedAnswers, answer],
    }));
  }

  function fillDemoAnswers() {
    if (!window.confirm(
      "Replace all 450 questions with synthetic answer A?",
    )) return;

    setQuestions(
      initialQuestions().map((q) => ({
        ...q,
        acceptedAnswers: ["A"],
      })),
    );

    setReason("Synthetic demonstration answer key");
  }

  function applyDemoRevision() {
    setQuestions((previous) =>
      previous.map((q) => {
        if (q.questionNumber === 1) {
          return {
            ...q,
            acceptedAnswers: [],
            dropped: true,
          };
        }

        if ([2, 3, 4].includes(q.questionNumber)) {
          return {
            ...q,
            acceptedAnswers: ["B"],
            dropped: false,
          };
        }

        return q;
      }),
    );

    setReason(
      "Three revised answers and one dropped question",
    );
  }

  async function save(status: "PROVISIONAL" | "FINAL") {
    if (reason.trim().length < 5) {
      throw new Error("Enter a reason for this version");
    }

    if (questions.some(
      (q) => !q.dropped && !q.acceptedAnswers.length,
    )) {
      throw new Error(
        "Complete all questions across all three shifts",
      );
    }

    if (!window.confirm(
      `Create a new ${status} answer key version?`,
    )) return;

    const data = await request(
      "/admin/answer-keys",
      "POST",
      {
        examId: EXAM_ID,
        reason,
        status,
        questions,
      },
    );

    setSelectedId(data.key.id);
    setNotice(`Version ${data.key.version} saved`);
    await refresh();
  }

  async function score() {
    if (!selectedId) {
      throw new Error("Select or save an answer key first");
    }

    if (!window.confirm(
      "Score candidates using the selected saved version?",
    )) return;

    const data = await request(
      "/admin/scoring/run",
      "POST",
      {
        examId: EXAM_ID,
        keyVersionId: selectedId,
      },
    );

    setOutput(JSON.stringify(data, null, 2));
    setNotice("Scoring operation completed");
  }

  const completed = questions.filter(
    (q) => q.dropped || q.acceptedAnswers.length,
  ).length;

  return (
    <section className="panel">
      <h2>Answer key management</h2>

      {error && <div className="error">{error}</div>}
      {notice && <div className="success">{notice}</div>}
      {busy && <div className="info">Processing...</div>}

      <button disabled={busy} onClick={() => {
        void execute(refresh);
      }}>
        Load answer key versions
      </button>

      <table className="admin-table">
        <thead>
          <tr>
            <th>Version</th>
            <th>Status</th>
            <th>Questions</th>
            <th>Action</th>
          </tr>
        </thead>

        <tbody>
          {keys.map((key) => (
            <tr key={key.id}>
              <td>V{key.version}</td>
              <td>{key.status}</td>
              <td>{key.question_count}</td>
              <td>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    void execute(() => loadKey(key.id));
                  }}
                >
                  {selectedId === key.id
                    ? "Reload version"
                    : "Load version"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Answer key editor</h2>

      <div className="actions">
        <button
          className="secondary"
          disabled={busy}
          onClick={fillDemoAnswers}
        >
          Generate demo key
        </button>

        <button
          className="secondary"
          disabled={busy}
          onClick={applyDemoRevision}
        >
          Simulate revised key
        </button>
      </div>

      <p>Completed questions: {completed}/450</p>

      <progress value={completed} max={450} />

      <label>Select examination shift</label>

      <select
        value={shift}
        onChange={(event) =>
          setShift(event.target.value)
        }
      >
        {SHIFTS.map((id, index) => (
          <option key={id} value={id}>
            Shift {index + 1}
          </option>
        ))}
      </select>

      <div className="answer-key-grid">
        {questions
          .filter((q) => q.shiftId === shift)
          .map((q) => (
            <div
              className="question-editor"
              key={q.questionNumber}
            >
              <strong>Q{q.questionNumber}</strong>

              <div className="actions">
                {["A", "B", "C", "D"].map((answer) => (
                  <button
                    key={answer}
                    disabled={busy}
                    className={
                      q.acceptedAnswers.includes(answer) &&
                      !q.dropped ? "" : "secondary"
                    }
                    onClick={() =>
                      toggleAnswer(q.questionNumber, answer)
                    }
                  >
                    {answer}
                  </button>
                ))}

                <button
                  disabled={busy}
                  className={q.dropped ? "" : "secondary"}
                  onClick={() =>
                    updateQuestion(
                      q.questionNumber,
                      (previous) => ({
                        ...previous,
                        dropped: !previous.dropped,
                      }),
                    )
                  }
                >
                  Drop
                </button>
              </div>
            </div>
          ))}
      </div>

      <label>Reason for new version</label>

      <input
        value={reason}
        onChange={(event) =>
          setReason(event.target.value)
        }
        placeholder="Explain the answer key changes"
      />

      <div className="actions">
        <button disabled={busy} onClick={() => {
          void execute(() => save("PROVISIONAL"));
        }}>
          Save provisional version
        </button>

        <button disabled={busy} onClick={() => {
          void execute(() => save("FINAL"));
        }}>
          Save final version
        </button>

        <button
          className="secondary"
          disabled={busy || !selectedId}
          onClick={() => {
            void execute(score);
          }}
        >
          Score saved version
        </button>
      </div>

      {selectedId && (
        <p className="reference">
          Selected saved key: {selectedId}
        </p>
      )}

      {output && <pre>{output}</pre>}
    </section>
  );
}
