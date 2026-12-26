import { z } from "zod";

const MAX_JSON_BYTES = 1_048_576;

export const uuidSchema = z.string().uuid();

export type JsonParseResult<T> =
  | { success: true; data: T }
  | { success: false };

export async function parseJsonBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<JsonParseResult<z.infer<T>>> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return { success: false };

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BYTES) {
    return { success: false };
  }

  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_JSON_BYTES) return { success: false };
    const parsedBody: unknown = JSON.parse(text);
    const result = schema.safeParse(parsedBody);
    return result.success
      ? { success: true, data: result.data }
      : { success: false };
  } catch {
    return { success: false };
  }
}

export function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
