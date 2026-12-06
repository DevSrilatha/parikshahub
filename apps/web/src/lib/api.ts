const API_BASE =
  import.meta.env.VITE_API_URL ??
  "http://localhost:3000/api";

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = sessionStorage.getItem("pariksha_token");

  const headers = new Headers(options.headers);

  if (options.body) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));

    throw new Error(
      error.message ??
      error.error ??
      `Request failed (${response.status})`,
    );
  }

  return response.json() as Promise<T>;
}

export async function downloadCard(id: string) {
  const token = sessionStorage.getItem("pariksha_token");

  const response = await fetch(
    `${API_BASE}/admit-cards/${id}/download`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error("Admit card download failed");
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `admit-card-${id}.pdf`;
  link.click();

  URL.revokeObjectURL(url);
}
