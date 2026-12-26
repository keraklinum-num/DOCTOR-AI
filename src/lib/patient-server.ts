import { logServerError } from "@/lib/server-log";
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createAdminServiceClient, getAdminSessionSecret } from "@/lib/admin-server";

const PATIENT_COOKIE = "patient_session";
const SESSION_SECONDS = 8 * 60 * 60;

export interface PatientProfile {
  id: string;
  phone: string;
  first_name: string;
  last_name: string | null;
  login: string | null;
  age: number | null;
  gender: string | null;
  concerns: string | null;
  blood_type: string | null;
  allergies: string | null;
  telegram_id: number | null;
  notifications_enabled: boolean;
  theme: string;
  avatar_url: string | null;
  consent_at: string | null;
  consent_version: string | null;
  role: "patient";
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function getSubject(token: string, secret: string): string | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra || !safeEqual(signature, sign(payload, secret))) return null;

  try {
    const data: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      !data || typeof data !== "object" || !("sub" in data) || !("exp" in data)
      || typeof data.sub !== "string" || typeof data.exp !== "number"
      || data.exp <= Math.floor(Date.now() / 1000)
    ) return null;
    return data.sub;
  } catch {
    return null;
  }
}

export async function setPatientSession(profileId: string): Promise<void> {
  const secret = getAdminSessionSecret();
  if (!secret) throw new Error("Admin session signing secret is missing.");

  const payload = Buffer.from(JSON.stringify({
    sub: profileId,
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  })).toString("base64url");
  (await cookies()).set(PATIENT_COOKIE, `${payload}.${sign(payload, secret)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function clearPatientSession(): Promise<void> {
  (await cookies()).set(PATIENT_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}

export async function hasPatientSessionCookie(): Promise<boolean> {
  return Boolean((await cookies()).get(PATIENT_COOKIE)?.value);
}

export async function getPatientSession(): Promise<{
  client: ReturnType<typeof createAdminServiceClient>;
  profile: PatientProfile | null;
  unavailable: boolean;
}> {
  const client = createAdminServiceClient();
  const secret = getAdminSessionSecret();
  if (!client || !secret) return { client, profile: null, unavailable: true };

  const token = (await cookies()).get(PATIENT_COOKIE)?.value;
  if (!token) return { client, profile: null, unavailable: false };
  const profileId = getSubject(token, secret);
  if (!profileId) return { client, profile: null, unavailable: false };

  const { data, error } = await client
    .from("profiles")
    .select("id, phone, first_name, last_name, login, age, gender, concerns, blood_type, allergies, telegram_id, notifications_enabled, theme, avatar_url, consent_at, consent_version, role")
    .eq("id", profileId)
    .maybeSingle();

  if (error) {
    logServerError("Patient session lookup failed", error);
    return { client, profile: null, unavailable: true };
  }
  if (!data || data.role !== "patient") return { client, profile: null, unavailable: false };

  return { client, profile: data as PatientProfile, unavailable: false };
}
