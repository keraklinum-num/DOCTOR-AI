import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const TelegramUserSchema = z.object({
  id: z.number().int().positive().safe(),
  first_name: z.string().max(256).optional(),
  last_name: z.string().max(256).optional(),
}).passthrough();

export function verifyTelegramInitData(initData: string): number | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken || !initData || Buffer.byteLength(initData, "utf8") > 8192) return null;

  const params = new URLSearchParams(initData);
  const entries = [...params.entries()];
  if (entries.length < 3 || new Set(entries.map(([key]) => key)).size !== entries.length) return null;

  const receivedHash = params.get("hash");
  const authDateValue = params.get("auth_date");
  const userJson = params.get("user");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)
    || !authDateValue || !/^\d+$/.test(authDateValue) || !userJson) return null;

  const authDate = Number(authDateValue);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate > now + 60 || now - authDate > 86400) return null;

  const checkString = entries
    .filter(([key]) => key !== "hash")
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expectedHash = createHmac("sha256", secretKey).update(checkString).digest();
  const providedHash = Buffer.from(receivedHash, "hex");
  if (providedHash.length !== expectedHash.length || !timingSafeEqual(providedHash, expectedHash)) return null;

  try {
    const user = TelegramUserSchema.safeParse(JSON.parse(userJson));
    return user.success ? user.data.id : null;
  } catch {
    return null;
  }
}
