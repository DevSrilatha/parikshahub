import { useState } from "react";

const API =
  import.meta.env.VITE_API_URL ??
  "http://localhost:3000/api";

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

type Revision = {
  id: string;
  revision_number: number;
  status: string;
  expected_count: number;
  prepared_count: number;
  publish_at: string;
  published_at?: string;
  reason: string;
};

export default function PublicationManager(
  { token }: { token: string },
) {
  const [revisions, setRevisions] =
    useState<Revision[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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
      `/admin/publication/revisions?examId=${EXAM_ID}`,
    );

    setRevisions(data.revisions ?? []);
  }

  async function publish(revision: Revision) {
    if (!window.confirm(
      `Publish result revision ${revision.revision_number}?`,
    )) return;

    await request(
      "/admin/publication/activate",
      "POST",
      { revisionId: revision.id },
    );

    setNotice(
      `Revision ${revision.revision_number} published`,
    );

    await refresh();
  }

  return (
    <section className="panel">
      <h2>Result publication management</h2>

      <p className="muted">
        Monitor prepared results and activate eligible revisions.
      </p>

      {error && <div className="error">{error}</div>}
      {notice && <div className="success">{notice}</div>}
      {busy && <div className="info">Processing...</div>}

      <div className="stats-grid">
        <div className="panel">
          <p>Total revisions</p>
          <h2>{revisions.length}</h2>
        </div>

        <div className="panel">
          <p>Scheduled</p>
          <h2>
            {revisions.filter(
              (r) => r.status === "SCHEDULED",
            ).length}
          </h2>
        </div>

        <div className="panel">
          <p>Published</p>
          <h2>
            {revisions.filter(
              (r) => r.status === "PUBLISHED",
            ).length}
          </h2>
        </div>
      </div>

      <button disabled={busy} onClick={() => {
        void execute(refresh);
      }}>
        Refresh result revisions
      </button>

      {revisions.length === 0 && (
        <p className="muted">
          No result revisions loaded.
        </p>
      )}

      {revisions.map((revision) => (
        <section className="panel" key={revision.id}>
          <h2>
            Result revision {revision.revision_number}
          </h2>

          <span className="status">
            {revision.status}
          </span>

          <p>Reason: {revision.reason}</p>

          <p>
            Prepared candidates:
            {" "}{revision.prepared_count}
            {" / "}{revision.expected_count}
          </p>

          <p>
            Scheduled release:
            {" "}
            {new Date(revision.publish_at).toLocaleString()}
          </p>

          {revision.published_at && (
            <p>
              Published:
              {" "}
              {new Date(
                revision.published_at,
              ).toLocaleString()}
            </p>
          )}

          {revision.status === "SCHEDULED" && (
            <button disabled={busy} onClick={() => {
              void execute(() => publish(revision));
            }}>
              Publish results
            </button>
          )}

          {revision.status === "PUBLISHED" && (
            <div className="success">
              Results are available in the candidate portal.
            </div>
          )}
        </section>
      ))}
    </section>
  );
}
