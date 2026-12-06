import HubPortal from "./pages/HubPortal";
import AdminPortal from "./pages/AdminPortal";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, downloadCard } from "./lib/api";
import "./portal.css";

const EXAM_ID = "11111111-1111-4111-8111-111111111111";

const DISTRICTS = [
  "HYDERABAD",
  "MEDCHAL",
  "RANGAREDDY",
];

type Candidate = {
  id: string;
  name: string;
  email: string;
};

type Application = {
  id: string;
  status: string;
  district_preferences?: string[];
  submitted_at?: string;
};

type AdmitCard = {
  id: string;
  status: string;
  version: number;
  centre_name?: string;
  centre_address?: string;
  seat_number?: string;
  shift_number?: number;
  starts_at?: string;
};

type ExamResult = {
  raw_marks: string;
  normalised_marks: string;
  wrong_count: number;
  rank: number;
  revision_number: number;
  score_explanation?: unknown;
};

type AuthResponse = {
  candidate: Candidate;
  token: string;
};

type Payment = {
  id?: string;
  paymentId?: string;
  status?: string;
  payment?: {
    id: string;
    status: string;
  };
};

function unpack<T>(
  value: unknown,
  key: string,
): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }

  if (value && typeof value === "object") {
    const rows = (value as Record<string, unknown>)[key];
    if (Array.isArray(rows)) return rows as T[];
  }

  return [];
}

function CandidatePortal() {
  const [candidate, setCandidate] = useState<Candidate | null>(
    () => {
      try {
        return JSON.parse(
          sessionStorage.getItem("pariksha_candidate") ?? "null",
        );
      } catch {
        return null;
      }
    },
  );

  const [register, setRegister] = useState(false);
  const [page, setPage] = useState("Dashboard");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [applications, setApplications] =
    useState<Application[]>([]);

  const [cards, setCards] = useState<AdmitCard[]>([]);
  const [result, setResult] = useState<ExamResult | null>(null);

  const [paymentIds, setPaymentIds] =
    useState<Record<string, string>>({});

  async function execute(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      await action();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Request failed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function loadApplications() {
    const data = await api<unknown>("/applications");
    setApplications(unpack<Application>(data, "applications"));
  }

  async function loadCards() {
    const data = await api<unknown>("/admit-cards");
    setCards(unpack<AdmitCard>(data, "cards"));
  }

  useEffect(() => {
    if (candidate) {
      void loadApplications().catch((err: Error) => {
        setError(err.message);
      });
    }
  }, [candidate]);

  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);

    void execute(async () => {
      const body = Object.fromEntries(form);

      const data = await api<AuthResponse>(
        register ? "/auth/register" : "/auth/login",
        {
          method: "POST",
          body: JSON.stringify(body),
        },
      );

      sessionStorage.setItem("pariksha_token", data.token);

      sessionStorage.setItem(
        "pariksha_candidate",
        JSON.stringify(data.candidate),
      );

      setCandidate(data.candidate);
      setPage("Dashboard");
    });
  }

  function logout() {
    sessionStorage.removeItem("pariksha_token");
    sessionStorage.removeItem("pariksha_candidate");
    setCandidate(null);
    setApplications([]);
    setCards([]);
    setResult(null);
    setPaymentIds({});
    setError("");
    setNotice("");
    setPage("Dashboard");
  }

  function submitApplication(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);

    void execute(async () => {
      const preferences = [
        form.get("district1"),
        form.get("district2"),
        form.get("district3"),
      ];

      if (new Set(preferences).size !== 3) {
        throw new Error("Select three different districts");
      }

      await api("/applications", {
        method: "POST",
        body: JSON.stringify({
          examId: EXAM_ID,
          districtPreferences: preferences,
          requiresAccessibleSeat:
            form.get("accessible") === "on",
          requiresScribe:
            form.get("scribe") === "on",
        }),
      });

      await loadApplications();
      setNotice("Application submitted successfully");
      setPage("Applications");
    });
  }

  function pay(id: string, timeout = false) {
    void execute(async () => {
      const response = await api<Payment>(
        `/applications/${id}/pay`,
        {
          method: "POST",
          body: JSON.stringify({
            simulateTimeout: timeout,
          }),
        },
      );

      const paymentId =
        response.payment?.id ??
        response.paymentId ??
        response.id;

      if (paymentId) {
        setPaymentIds((old) => ({
          ...old,
          [id]: paymentId,
        }));
      }

      await loadApplications();

      setNotice(
        `Payment status: ${
          response.payment?.status ??
          response.status ??
          "Check application status"
        }`,
      );
    });
  }

  function reconcile(id: string) {
    void execute(async () => {
      const paymentId = paymentIds[id];

      if (!paymentId) {
        throw new Error(
          "Payment reference unavailable. Retry payment first.",
        );
      }

      await api(`/payments/${paymentId}/reconcile`, {
        method: "POST",
      });

      await loadApplications();
      setNotice("Payment status reconciled");
    });
  }

  function navigate(next: string) {
    setPage(next);
    setError("");
    setNotice("");

    if (next === "Applications" || next === "Dashboard") {
      void execute(loadApplications);
    }

    if (next === "Admit Cards") {
      void execute(loadCards);
    }

    if (next === "Results") {
      void execute(async () => {
        setResult(null);
        const data = await api<ExamResult>(
          `/results/${EXAM_ID}`,
        );
        setResult(data);
      });
    }
  }

  if (!candidate) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="brand">ParikshaHub</div>
          <p className="muted">Recruitment Examination Portal</p>

          <h2>{register ? "Create account" : "Candidate login"}</h2>

          <form onSubmit={authenticate}>
            {register && (
              <>
                <label>Full name</label>
                <input name="name" required />

                <label>Date of birth</label>
                <input name="dateOfBirth" type="date" required />

                <label>Mobile number</label>
                <input name="phone" type="tel" />
              </>
            )}

            <label>Email address</label>
            <input name="email" type="email" required />

            <label>Password</label>
            <input name="password" type="password" required />

            {error && <div className="error">{error}</div>}

            <button disabled={busy}>
              {busy ? "Processing..." :
                register ? "Register" : "Sign in"}
            </button>
          </form>

          <button
            className="secondary"
            onClick={() => {
              setRegister(!register);
              setError("");
            }}
          >
            {register ? "Back to login" : "Create an account"}
          </button>
        </section>
      </main>
    );
  }

  const sections = [
    "Dashboard",
    "Applications",
    "New Application",
    "Admit Cards",
    "Results",
  ];

  return (
    <div className="portal">
      <aside className="sidebar">
        <div className="brand">ParikshaHub</div>
        <p className="muted">Candidate portal</p>

        <nav>
          {sections.map((section) => (
            <button
              key={section}
              className={page === section ? "active" : ""}
              onClick={() => navigate(section)}
            >
              {section}
            </button>
          ))}
        </nav>

        <button className="logout" onClick={logout}>
          Sign out
        </button>
      </aside>

      <main className="main-content">
        <header>
          <div>
            <p className="muted">Recruitment Examination Board</p>
            <h1>{page}</h1>
          </div>
          <span>{candidate.name}</span>
        </header>

        {busy && <div className="info">Processing request...</div>}
        {error && <div className="error">{error}</div>}
        {notice && <div className="success">{notice}</div>}

        {page === "Dashboard" && (
          <>
            <section className="panel">
              <h2>Welcome, {candidate.name}</h2>
              <p>Manage your examination journey in one place.</p>
            </section>

            <div className="stats-grid">
              <section className="panel">
                <p>Applications</p>
                <h2>{applications.length}</h2>
              </section>

              <section className="panel">
                <p>Eligible applications</p>
                <h2>
                  {applications.filter(
                    (a) => a.status === "ELIGIBLE",
                  ).length}
                </h2>
              </section>

              <section className="panel">
                <p>Examination fee</p>
                <h2>INR 500</h2>
              </section>
            </div>

            <section className="panel">
              <h2>Recruitment examination</h2>
              <p>Submit your application and district preferences.</p>
              <button onClick={() => navigate("New Application")}>
                Apply now
              </button>
            </section>
          </>
        )}

        {page === "New Application" && (
          <section className="panel">
            <h2>Examination application</h2>

            <form onSubmit={submitApplication}>
              {[1, 2, 3].map((n) => (
                <div key={n}>
                  <label>District preference {n}</label>
                  <select name={`district${n}`} required>
                    <option value="">Select district</option>
                    {DISTRICTS.map((district) => (
                      <option key={district}>{district}</option>
                    ))}
                  </select>
                </div>
              ))}

              <label className="check">
                <input type="checkbox" name="accessible" />
                Require accessible seating
              </label>

              <label className="check">
                <input type="checkbox" name="scribe" />
                Require a scribe
              </label>

              <button disabled={busy}>Submit application</button>
            </form>
          </section>
        )}

        {page === "Applications" && (
          <>
            {applications.length === 0 && (
              <section className="panel">
                No applications submitted.
              </section>
            )}

            {applications.map((application) => (
              <section className="panel" key={application.id}>
                <h2>Examination application</h2>
                <p className="reference">{application.id}</p>
                <span className="status">{application.status}</span>

                <p>
                  Districts: {
                    application.district_preferences?.join(", ") ??
                    "Not available"
                  }
                </p>

                {application.status === "FEE_PENDING" && (
                  <div className="actions">
                    <button
                      disabled={busy}
                      onClick={() => pay(application.id)}
                    >
                      Pay INR 500
                    </button>

                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => pay(application.id, true)}
                    >
                      Simulate payment timeout
                    </button>

                    {paymentIds[application.id] && (
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() => reconcile(application.id)}
                      >
                        Reconcile payment
                      </button>
                    )}
                  </div>
                )}
              </section>
            ))}
          </>
        )}

        {page === "Admit Cards" && (
          <>
            {cards.length === 0 && (
              <section className="panel">
                No admit cards available yet.
              </section>
            )}

            {cards.map((card) => (
              <section className="panel" key={card.id}>
                <h2>Examination admit card</h2>
                <span className="status">{card.status}</span>
                <p>Version: {card.version}</p>
                <p>Centre: {card.centre_name}</p>
                <p>Address: {card.centre_address}</p>
                <p>Seat: {card.seat_number}</p>
                <p>Shift: {card.shift_number}</p>
                <p>Start: {card.starts_at}</p>

                {card.status === "READY" && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      void execute(() => downloadCard(card.id));
                    }}
                  >
                    Download admit card PDF
                  </button>
                )}
              </section>
            ))}
          </>
        )}

        {page === "Results" && (
          <>
            {!result && (
              <section className="panel">
                No published result available.
              </section>
            )}

            {result && (
              <>
                <div className="stats-grid">
                  <section className="panel">
                    <p>Raw marks</p>
                    <h2>{result.raw_marks}</h2>
                  </section>

                  <section className="panel">
                    <p>Normalised marks</p>
                    <h2>{result.normalised_marks}</h2>
                  </section>

                  <section className="panel">
                    <p>Merit rank</p>
                    <h2>{result.rank}</h2>
                  </section>
                </div>

                <section className="panel">
                  <h2>Result details</h2>
                  <p>Wrong answers: {result.wrong_count}</p>
                  <p>Revision: {result.revision_number}</p>

                  <details>
                    <summary>View scoring explanation</summary>
                    <pre>
                      {JSON.stringify(
                        result.score_explanation,
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </section>
              </>
            )}
          </>
        )}

        <footer>ParikshaHub | Examination Management System</footer>
      </main>
    </div>
  );
}

export default function App() {
  if (window.location.pathname === "/hub") {
    return <HubPortal />;
  }
  if (window.location.pathname === "/admin") {
    return <AdminPortal />;
  }

  return <CandidatePortal />;
}

