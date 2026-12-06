import { useState } from "react";

const API =
  import.meta.env.VITE_API_URL ??
  "http://localhost:3000/api";

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

type Props = {
  token: string;
};

type StatusRow = {
  status: string;
  count: number;
  channel?: string;
};

export default function ExamControls({ token }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [output, setOutput] = useState("");
  const [keyVersionId, setKeyVersionId] = useState("");

  const [cards, setCards] = useState<StatusRow[]>([]);
  const [notifications, setNotifications] =
    useState<StatusRow[]>([]);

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
        data.message ??
        data.error ??
        `Request failed (${response.status})`,
      );
    }

    return data;
  }

  async function execute(
    action: () => Promise<void>,
  ) {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      await action();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Operation failed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function loadCards() {
    const data = await request(
      "/admin/admit-cards/status",
    );

    setCards(data.cards ?? []);
  }

  async function loadNotifications() {
    const data = await request(
      "/admin/notifications/status",
    );

    setNotifications(data.notifications ?? []);
  }

  async function generateCards() {
    if (!window.confirm("Plan admit cards for this exam?")) {
      return;
    }

    const data = await request(
      "/admin/admit-cards/plan",
      "POST",
      { examId: EXAM_ID },
    );

    setOutput(JSON.stringify(data, null, 2));
    setNotice("Admit card jobs planned successfully");

    await loadCards();
  }

  async function score() {
    if (!keyVersionId.trim()) {
      throw new Error("Enter an answer key version ID");
    }

    if (!window.confirm("Run scoring for this answer key?")) {
      return;
    }

    const data = await request(
      "/admin/scoring/run",
      "POST",
      {
        examId: EXAM_ID,
        keyVersionId: keyVersionId.trim(),
      },
    );

    setOutput(JSON.stringify(data, null, 2));
    setNotice("Scoring operation completed");
  }

  return (
    <>
      <section className="panel">
        <h2>Examination control centre</h2>
        <p className="muted">
          Manage admit cards, scoring and notifications.
        </p>

        <button disabled={busy} onClick={() => {
          void execute(async () => {
            await Promise.all([
              loadCards(),
              loadNotifications(),
            ]);

            setNotice("Status refreshed");
          });
        }}>
          Refresh all statuses
        </button>
      </section>

      {error && <div className="error">{error}</div>}
      {notice && <div className="success">{notice}</div>}
      {busy && <div className="info">Processing...</div>}

      <section className="panel">
        <h2>Admit card management</h2>

        <div className="stats-grid">
          {cards.map((row) => (
            <div className="panel" key={row.status}>
              <p>{row.status}</p>
              <h2>{row.count}</h2>
            </div>
          ))}
        </div>

        <div className="actions">
          <button disabled={busy} onClick={() => {
            void execute(generateCards);
          }}>
            Generate admit cards
          </button>

          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              void execute(loadCards);
            }}
          >
            Refresh admit card status
          </button>
        </div>

        <p className="muted">
          The background worker generates queued PDF files.
        </p>
      </section>

      <section className="panel">
        <h2>Scoring and normalisation</h2>

        <label htmlFor="key-version">
          Answer key version ID
        </label>

        <input
          id="key-version"
          value={keyVersionId}
          placeholder="Enter answer key version UUID"
          onChange={(event) =>
            setKeyVersionId(event.target.value)
          }
        />

        <button
          disabled={busy || !keyVersionId}
          onClick={() => {
            void execute(score);
          }}
        >
          Run scoring and normalisation
        </button>
      </section>

      <section className="panel">
        <h2>Notification delivery monitoring</h2>

        <table className="admin-table">
          <thead>
            <tr>
              <th>Channel</th>
              <th>Status</th>
              <th>Count</th>
            </tr>
          </thead>

          <tbody>
            {notifications.map((row) => (
              <tr key={`${row.channel}-${row.status}`}>
                <td>{row.channel}</td>
                <td>{row.status}</td>
                <td>{row.count}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {notifications.length === 0 && (
          <p className="muted">
            No delivery records loaded.
          </p>
        )}

        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            void execute(loadNotifications);
          }}
        >
          Refresh notification status
        </button>
      </section>

      {output && (
        <section className="panel">
          <h2>Operation response</h2>
          <pre>{output}</pre>
        </section>
      )}
    </>
  );
}
