import "server-only";

type SafeErrorDetails = {
  type: string;
  code?: string;
  status?: number;
};

function safeErrorDetails(error: unknown): SafeErrorDetails {
  if (!error || typeof error !== "object") return { type: typeof error };
  const record = error as { name?: unknown; code?: unknown; status?: unknown; statusCode?: unknown };
  const details: SafeErrorDetails = {
    type: typeof record.name === "string" && /^[A-Za-z0-9_]{1,60}$/.test(record.name)
      ? record.name
      : "UnknownError",
  };
  if (typeof record.code === "string" && /^[A-Z0-9_]{1,32}$/.test(record.code)) {
    details.code = record.code;
  }
  const status = typeof record.status === "number" ? record.status : record.statusCode;
  if (typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599) {
    details.status = status;
  }
  return details;
}

export function logServerError(event: string, error: unknown): void {
  console.error(event, safeErrorDetails(error));
}
