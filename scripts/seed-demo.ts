import { config } from "dotenv";

config();

const API =
  process.env.DEMO_API_URL ??
  "http://127.0.0.1:3000/api";

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

const candidates = [
  {
    name: "Demo Candidate",
    email: "candidate@example.com",
    password: "DemoCandidate123!",
    dateOfBirth: "1998-06-15",
    phone: "9999999999",
  },
  {
    name: "Accessible Candidate",
    email: "accessible@example.com",
    password: "DemoCandidate123!",
    dateOfBirth: "1999-08-20",
    phone: "9999999998",
  },
  {
    name: "Payment Test Candidate",
    email: "payment@example.com",
    password: "DemoCandidate123!",
    dateOfBirth: "2000-01-10",
    phone: "9999999997",
  },
];

type AuthResponse = {
  candidate: {
    id: string;
    name: string;
    email: string;
  };
  token: string;
};

async function request(
  path: string,
  method = "GET",
  body?: unknown,
  token?: string,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body === undefined
      ? undefined
      : JSON.stringify(body),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `${path}: ${response.status} ${JSON.stringify(data)}`,
    );
  }

  return data;
}

async function seedCandidate(
  candidate: typeof candidates[number],
) {
  let auth: AuthResponse;

  try {
    auth = await request("/auth/login", "POST", {
      email: candidate.email,
      password: candidate.password,
    });

    console.log(`REUSED: ${candidate.email}`);
  } catch {
    auth = await request(
      "/auth/register",
      "POST",
      candidate,
    );

    console.log(`CREATED: ${candidate.email}`);
  }

  const data = await request(
    "/applications",
    "GET",
    undefined,
    auth.token,
  );

  const applications = Array.isArray(data)
    ? data
    : data.applications;

  if (!Array.isArray(applications)) {
    throw new Error("Unexpected applications response");
  }

  if (!applications.some(
    (a: { exam_id?: string; examId?: string }) =>
      (a.exam_id ?? a.examId) === EXAM_ID,
  )) {
    await request(
      "/applications",
      "POST",
      {
        examId: EXAM_ID,
        districtPreferences: [
          "HYDERABAD",
          "MEDCHAL",
          "RANGAREDDY",
        ],
        requiresAccessibleSeat:
          candidate.email === "accessible@example.com",
        requiresScribe: false,
      },
      auth.token,
    );

    console.log("CREATED: Examination application");
  } else {
    console.log("REUSED: Examination application");
  }

  console.log(`Candidate ID: ${auth.candidate.id}`);
}

async function main() {
  console.log("=== DEMO DATA SEEDING ===");

  for (const candidate of candidates) {
    await seedCandidate(candidate);
  }

  console.log("Demo candidate seeding completed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
