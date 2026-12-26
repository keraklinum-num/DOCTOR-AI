import { logServerError } from "@/lib/server-log";
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SESSION_COOKIE = "admin_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 8;

export type AdminRole = "admin" | "doctor";

export interface AdminIdentity {
  id: string;
  login: string;
  role: AdminRole;
  isDoctor: boolean;
}

export function createAdminServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !serviceRoleKey) return null;

  try {
    return createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  } catch (error) {
    logServerError("Invalid server-side Supabase configuration", error);
    return null;
  }
}

function getSessionSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET;
  return secret && Buffer.byteLength(secret) >= 32 ? secret : null;
}

function sign(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function createAttemptKey(login: string, ipAddress: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${login.trim().toLowerCase()}\n${ipAddress}`)
    .digest("hex");
}

export function createSessionToken(identity: AdminIdentity, secret: string): string {
  const payload = Buffer.from(JSON.stringify({
    sub: identity.id,
    exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS,
  })).toString("base64url");

  return `${payload}.${sign(payload, secret)}`;
}

function readSessionToken(token: string, secret: string): string | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;

  let decoded: { sub?: unknown; exp?: unknown };
  try {
    if (!safeEqual(signature, sign(payload, secret))) return null;
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (
    typeof decoded.sub !== "string" ||
    typeof decoded.exp !== "number" ||
    decoded.exp <= Math.floor(Date.now() / 1000)
  ) {
    return null;
  }

  return decoded.sub;
}

export async function getAdminIdentity(): Promise<{
  identity: AdminIdentity | null;
  unavailable: boolean;
  forbidden: boolean;
}> {
  const secret = getSessionSecret();
  const client = createAdminServiceClient();
  if (!secret || !client) return { identity: null, unavailable: true, forbidden: false };

  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return { identity: null, unavailable: false, forbidden: false };

  const userId = readSessionToken(token, secret);
  if (!userId) return { identity: null, unavailable: false, forbidden: false };

  const { data, error } = await client
    .from("profiles")
    .select("id, login, role")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    logServerError("Admin session role lookup failed", error);
    return { identity: null, unavailable: true, forbidden: false };
  }

  if (!data) {
    return { identity: null, unavailable: false, forbidden: false };
  }
  if (data.role !== "admin" && data.role !== "doctor") {
    return { identity: null, unavailable: false, forbidden: true };
  }
  const { data: doctor, error: doctorError } = await client
    .from("doctors")
    .select("id")
    .eq("user_id", data.id)
    .eq("status", "verified")
    .maybeSingle();
  if (doctorError) {
    logServerError("Doctor session verification failed", doctorError);
    return { identity: null, unavailable: true, forbidden: false };
  }
  if (data.role === "doctor" && !doctor) return { identity: null, unavailable: false, forbidden: true };

  return {
    identity: { id: data.id, login: data.login, role: data.role, isDoctor: Boolean(doctor) },
    unavailable: false,
    forbidden: false,
  };
}

export async function setAdminSessionCookie(identity: AdminIdentity): Promise<void> {
  const secret = getSessionSecret();
  if (!secret) throw new Error("ADMIN_SESSION_SECRET must be configured with at least 32 bytes.");

  (await cookies()).set(SESSION_COOKIE, createSessionToken(identity, secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}

export function getAdminSessionSecret(): string | null {
  return getSessionSecret();
}

