export class AdminApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
  }
}

export async function adminRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");

  const response = await fetch(`/api/admin/${path}`, {
    ...init,
    credentials: "same-origin",
    headers,
  });

  if (response.status === 204) return undefined as T;

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = result && typeof result === "object" && "error" in result
      ? String(result.error)
      : "request_failed";
    throw new AdminApiError(response.status, code);
  }

  return result as T;
}
