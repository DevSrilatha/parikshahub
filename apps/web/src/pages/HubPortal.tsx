import { useState } from "react";

const API =
  import.meta.env.VITE_API_URL ??
  "http://localhost:3000/api";

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

type Sheet = {
  candidateId: string;
  shiftId: string;
  imageHash: string;
  objectKey: string;
  answers: (string | null)[];
};

type Part = {
  number: number;
  checksum: string;
  content: string;
};

type Session = {
  id?: string;
  sessionId?: string;
  status?: string;
  missingParts?: number[];
  receivedParts?: number[];
  session?: {
    id: string;
  };
};

async function hash(value: Uint8Array): Promise<string> {
  const copy = new Uint8Array(value);
  const digest = await crypto.subtle.digest("SHA-256", copy);

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function encode(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

export default function HubPortal() {
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [logs, setLogs] = useState<string[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [sent, setSent] = useState<number[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [batchKey, setBatchKey] = useState(
    () => `batch-${crypto.randomUUID()}`,
  );
  const [sheetCount, setSheetCount] = useState(0);
  const [complete, setComplete] = useState(false);

  function log(message: string) {
    setLogs((previous) => [
      ...previous,
      `${new Date().toLocaleTimeString()} | ${message}`,
    ]);
  }

  async function request<T>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<T> {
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

    return data as T;
  }

  async function execute(action: () => Promise<void>) {
    setBusy(true);
    setError("");

    try {
      await action();
    } catch (err) {
      const message = err instanceof Error
        ? err.message
        : "Request failed";

      setError(message);
      log(`ERROR: ${message}`);
    } finally {
      setBusy(false);
    }
  }

  async function prepareSheets(sheets: Sheet[]) {
    if (sheets.length === 0) {
      throw new Error("Upload file contains no sheets");
    }

    for (const sheet of sheets) {
      if (!Array.isArray(sheet.answers) ||
          sheet.answers.length !== 150) {
        throw new Error(
          "Each answer sheet must contain 150 answers",
        );
      }
    }

    const prepared: Part[] = [];

    for (let i = 0; i < sheets.length; i++) {
      const bytes = new TextEncoder().encode(
        JSON.stringify([sheets[i]]),
      );

      prepared.push({
        number: i + 1,
        checksum: await hash(bytes),
        content: encode(bytes),
      });
    }

    setParts(prepared);
    setSheetCount(sheets.length);
    setSent([]);
    setSessionId("");
    setComplete(false);
    setBatchKey(`batch-${crypto.randomUUID()}`);

    log(`Prepared ${prepared.length} upload parts`);
  }

  async function generateDemo() {
    const candidateId =
      "56eb938e-560c-400a-bb99-4a4e7480ff22";

    const sheet: Sheet = {
      candidateId,
      shiftId:
        "33333333-3333-4333-8333-333333333331",
      imageHash: await hash(
        new TextEncoder().encode(
          `demo-sheet-${candidateId}`,
        ),
      ),
      objectKey: "demo/sheet.png",
      answers: Array.from(
        { length: 150 },
        (_, i) => i % 5 === 0 ? null : "A",
      ),
    };

    await prepareSheets([sheet, sheet]);
    log("Synthetic duplicate sheet batch generated");
  }

  async function createSession() {
    if (!parts.length) {
      throw new Error("Prepare answer sheets first");
    }

    const manifestHash = await hash(
      new TextEncoder().encode(
        parts.map((part) => part.checksum).join(":"),
      ),
    );

    const response = await request<Session>(
      "/uploads",
      "POST",
      {
        examId: EXAM_ID,
        batchKey,
        expectedParts: parts.length,
        expectedSheets: sheetCount,
        manifestHash,
      },
    );

    const id =
      response.id ??
      response.sessionId ??
      response.session?.id;

    if (!id) {
      throw new Error("Upload session ID missing");
    }

    setSessionId(id);
    log(`Upload session created: ${id}`);
  }

  async function uploadPart(part: Part) {
    const response = await request(
      `/uploads/${sessionId}/parts/${part.number}`,
      "PUT",
      {
        checksum: part.checksum,
        content: part.content,
      },
    );

    setSent((previous) =>
      previous.includes(part.number)
        ? previous
        : [...previous, part.number],
    );

    log(
      `Part ${part.number}: ${JSON.stringify(response)}`,
    );
  }

  async function refreshStatus() {
    const response = await request<Session>(
      `/uploads/${sessionId}`,
    );

    if (Array.isArray(response.missingParts)) {
      setSent(
        parts
          .filter(
            (part) =>
              !response.missingParts?.includes(part.number),
          )
          .map((part) => part.number),
      );
    }

    log(`Server status: ${JSON.stringify(response)}`);
  }

  async function resumeUpload() {
    const status = await request<Session>(
      `/uploads/${sessionId}`,
    );

    const missing = status.missingParts;

    if (!Array.isArray(missing)) {
      throw new Error(
        "Missing parts information unavailable",
      );
    }

    for (const part of parts) {
      if (missing.includes(part.number)) {
        await uploadPart(part);
      }
    }

    await refreshStatus();
    log("Resume upload finished");
  }

  async function finishUpload() {
    const response = await request(
      `/uploads/${sessionId}/complete`,
      "POST",
    );

    setComplete(true);
    log(`Batch completion: ${JSON.stringify(response)}`);
  }

  if (!connected) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="brand">ParikshaHub</div>
          <p className="muted">Scanning hub portal</p>
          <h2>Scanning hub access</h2>

          <form onSubmit={(event) => {
            event.preventDefault();

            if (token.trim()) {
              setConnected(true);
            }
          }}>
            <label>Scanning hub JWT</label>
            <input
              type="password"
              value={token}
              onChange={(event) =>
                setToken(event.target.value.trim())
              }
              required
            />

            <button>Open scanning console</button>
          </form>

          <a href="/">Return to candidate portal</a>
        </section>
      </main>
    );
  }

  const progress = parts.length
    ? Math.round(sent.length / parts.length * 100)
    : 0;

  return (
    <div className="portal">
      <aside className="sidebar">
        <div className="brand">ParikshaHub</div>
        <p className="muted">Scanning hub</p>

        <nav>
          <button className="active">
            Answer sheet uploads
          </button>

          <button onClick={() => window.location.assign("/")}>
            Candidate portal
          </button>
        </nav>

        <button
          className="logout"
          onClick={() => window.location.reload()}
        >
          Sign out
        </button>
      </aside>

      <main className="main-content">
        <header>
          <div>
            <p className="muted">
              Recruitment Examination Board
            </p>
            <h1>Answer sheet ingestion</h1>
          </div>
        </header>

        {error && <div className="error">{error}</div>}
        {busy && <div className="info">Processing...</div>}
        {complete && (
          <div className="success">
            Upload batch completed successfully
          </div>
        )}

        <div className="stats-grid">
          <section className="panel">
            <p>Expected parts</p>
            <h2>{parts.length}</h2>
          </section>

          <section className="panel">
            <p>Uploaded parts</p>
            <h2>{sent.length}</h2>
          </section>

          <section className="panel">
            <p>Upload progress</p>
            <h2>{progress}%</h2>
          </section>
        </div>

        <section className="panel">
          <h2>1. Prepare answer sheets</h2>

          <label>Select answer sheet JSON file</label>

          <input
            type="file"
            accept=".json"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];

              if (!file) return;

              void execute(async () => {
                const sheets = JSON.parse(
                  await file.text(),
                ) as Sheet[];

                await prepareSheets(sheets);
              });
            }}
          />

          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              void execute(generateDemo);
            }}
          >
            Generate synthetic test batch
          </button>
        </section>

        <section className="panel">
          <h2>2. Initialise upload session</h2>

          <p className="reference">
            Batch: {batchKey}
          </p>

          <button
            disabled={busy || !parts.length || !!sessionId}
            onClick={() => {
              void execute(createSession);
            }}
          >
            Create upload session
          </button>

          {sessionId && (
            <p className="reference">
              Session: {sessionId}
            </p>
          )}
        </section>

        <section className="panel">
          <h2>3. Resumable upload</h2>

          <progress value={progress} max={100} />

          <p>{progress}% uploaded</p>

          <div className="actions">
            <button
              disabled={busy || !sessionId || complete}
              onClick={() => {
                void execute(async () => {
                  const first = parts[0];

                  if (first) await uploadPart(first);

                  log("Upload paused intentionally");
                });
              }}
            >
              Upload first part and pause
            </button>

            <button
              className="secondary"
              disabled={busy || !sessionId || complete}
              onClick={() => {
                void execute(async () => {
                  const first = parts[0];

                  if (first) await uploadPart(first);
                });
              }}
            >
              Resend first part
            </button>

            <button
              className="secondary"
              disabled={busy || !sessionId}
              onClick={() => {
                void execute(refreshStatus);
              }}
            >
              Check missing parts
            </button>

            <button
              disabled={busy || !sessionId || complete}
              onClick={() => {
                void execute(resumeUpload);
              }}
            >
              Resume upload
            </button>

            <button
              disabled={busy || !sessionId}
              onClick={() => {
                void execute(finishUpload);
              }}
            >
              Complete batch
            </button>
          </div>
        </section>

        <section className="panel">
          <h2>Activity log</h2>

          <pre>{logs.join("\n") || "No activity yet"}</pre>
        </section>
      </main>
    </div>
  );
}
