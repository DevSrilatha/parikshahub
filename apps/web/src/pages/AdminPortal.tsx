import PublicationManager from "./PublicationManager";
import AnswerKeyManager from "./AnswerKeyManager";
import ExamControls from "./ExamControls";
import { useState } from "react";

const EXAM_ID = "11111111-1111-4111-8111-111111111111";

const API =
  import.meta.env.VITE_API_URL ??
  "http://localhost:3000/api";

const SERVICES = [
  ["API Gateway", 3000],
  ["Application Finance", 3001],
  ["Exam Operations", 3002],
  ["Evaluation", 3003],
  ["Publication", 3004],
  ["Notification", 3005],
] as const;

export default function AdminPortal() {
  const [token, setToken] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState("");
  const [error, setError] = useState("");

  const [health, setHealth] =
    useState<Record<string, string>>({});

  async function checkHealth() {
    setBusy(true);
    setError("");

    try {
      const checks = await Promise.all(
        SERVICES.map(async ([name, port]) => {
          try {
            const response = await fetch(
              `http://localhost:${port}/health`,
              { signal: AbortSignal.timeout(5000) },
            );

            return [
              name,
              response.ok ? "ONLINE" : "UNAVAILABLE",
            ];
          } catch {
            return [name, "OFFLINE"];
          }
        }),
      );

      setHealth(Object.fromEntries(checks));
    } finally {
      setBusy(false);
    }
  }

  async function runAllocation() {
    if (
      !window.confirm(
        "Run seat allocation for the demo examination?",
      )
    ) return;

    setBusy(true);
    setError("");
    setOutput("");

    try {
      const response = await fetch(
        `${API}/allocation/run`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            examId: EXAM_ID,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message ??
          data.error ??
          `Request failed (${response.status})`,
        );
      }

      setOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Allocation failed",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!authenticated) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="brand">ParikshaHub</div>
          <p className="muted">Development administration</p>

          <h2>Administrator access</h2>

          <form onSubmit={(event) => {
            event.preventDefault();

            if (token.trim()) {
              setAuthenticated(true);
            }
          }}>
            <label>Administrator JWT</label>

            <input
              type="password"
              value={token}
              onChange={(event) =>
                setToken(event.target.value.trim())
              }
              required
            />

            <button>Open development console</button>
          </form>

          <p className="muted">
            Restricted operations require a valid ADMIN token.
            The backend verifies permissions on each request.
          </p>

          <a href="/">Return to candidate portal</a>
        </section>
      </main>
    );
  }

  return (
    <div className="portal">
      <aside className="sidebar">
        <div className="brand">ParikshaHub</div>
        <p className="muted">Administration</p>

        <nav>
          <button className="active">Operations dashboard</button>
          <button onClick={() => window.location.assign("/")}>
            Candidate portal
          </button>
        </nav>

        <button
          className="logout"
          onClick={() => {
            setToken("");
            setAuthenticated(false);
            setOutput("");
          }}
        >
          Sign out
        </button>
      </aside>

      <main className="main-content">
        <header>
          <div>
            <p className="muted">Recruitment Examination Board</p>
            <h1>Administration dashboard</h1>
          </div>
        </header>

        {error && <div className="error">{error}</div>}
        {busy && <div className="info">Processing request...</div>}

        <section className="panel">
          <h2>Examination configuration</h2>

          <p>Demo examination ID</p>
          <p className="reference">{EXAM_ID}</p>

          <div className="stats-grid">
            <div>
              <p>Target applicants</p>
              <h2>900,000</h2>
            </div>
            <div>
              <p>Target centres</p>
              <h2>450</h2>
            </div>
            <div>
              <p>Vacancies</p>
              <h2>3,200</h2>
            </div>
          </div>

          <p className="muted">
            Assessment design targets, not live database counts.
          </p>
        </section>

        <section className="panel">
          <h2>Infrastructure health</h2>

          <div className="stats-grid">
            {SERVICES.map(([name, port]) => (
              <div className="panel" key={name}>
                <h3>{name}</h3>
                <p>Port {port}</p>

                <span className="status">
                  {health[name] ?? "NOT CHECKED"}
                </span>
              </div>
            ))}
          </div>

          <button disabled={busy} onClick={() => {
            void checkHealth();
          }}>
            Refresh service health
          </button>
        </section>

        <section className="panel">
          <h2>Seat allocation</h2>

          <p>
            Allocate eligible candidates using district preferences,
            accessibility requirements and application timestamps.
          </p>

          <button disabled={busy} onClick={() => {
            void runAllocation();
          }}>
            Run deterministic allocation
          </button>

          {output && <pre>{output}</pre>}
        </section>

        <section className="panel">
          <h2>Background operations</h2>

          <p className="muted">
            The following operations currently use backend scripts.
          </p>

          <table className="admin-table">
            <thead>
              <tr>
                <th>Operation</th>
                <th>Execution command</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Synchronise eligibility</td>
                <td>npx tsx scripts/sync-eligibility.ts</td>
              </tr>
              <tr>
                <td>Plan admit cards</td>
                <td>npx tsx scripts/plan-admit-cards.ts</td>
              </tr>
              <tr>
                <td>Admit card worker</td>
                <td>npm run worker:admit-card</td>
              </tr>
              <tr>
                <td>Demo rescoring test</td>
                <td>npx tsx scripts/test-rescoring.ts</td>
              </tr>
              <tr>
                <td>Demo publication test</td>
                <td>npx tsx scripts/test-publication.ts</td>
              </tr>
              <tr>
                <td>Notification worker</td>
                <td>npm run worker:notification</td>
              </tr>
            </tbody>
          </table>
        </section>

        <ExamControls token={token} />
        <AnswerKeyManager token={token} />
        <PublicationManager token={token} />
        <footer>
          ParikshaHub | Examination Operations
        </footer>
      </main>
    </div>
  );
}



