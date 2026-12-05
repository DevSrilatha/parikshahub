import { useEffect, useState } from "react";

export default function App() {
  const [status, setStatus] = useState("Checking...");

  useEffect(() => {
    fetch("/api/health")
      .then((response) => {
        if (!response.ok) throw new Error("Unavailable");
        return response.json();
      })
      .then(() => setStatus("Connected"))
      .catch(() => setStatus("Disconnected"));
  }, []);

  return (
    <main>
      <header>
        <h1>ParikshaHub</h1>
        <p>Examination Management Platform</p>
      </header>

      <section className="status">API Gateway: {status}</section>

      <section className="grid">
        {[
          "Student Applications",
          "Payments",
          "Exam Allocation",
          "Admit Cards",
          "Evaluation",
          "Results",
        ].map((module) => (
          <article key={module}>
            <h2>{module}</h2>
            <p>Module under development</p>
          </article>
        ))}
      </section>
    </main>
  );
}
