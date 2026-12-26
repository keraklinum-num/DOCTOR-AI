import { logServerError } from "@/lib/server-log";
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminServiceClient } from "@/lib/admin-server";
import { notifyAppointmentParticipants } from "@/lib/appointment-notifications";
import { BearerAuthorizationSchema } from "@/lib/api-schemas";

export const dynamic = "force-dynamic";

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || !authorization || !BearerAuthorizationSchema.safeParse(authorization).success) return false;
  const received = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(secret);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const client = createAdminServiceClient();
  if (!client) return NextResponse.json({ error: "service_unavailable" }, { status: 503 });

  const now = Date.now();
  const from = new Date(now + 55 * 60_000).toISOString();
  const to = new Date(now + 65 * 60_000).toISOString();
  const { data: dueAppointments, error } = await client
    .from("appointments")
    .select("id, patient_id, doctor_id, starts_at, notification_locale")
    .eq("status", "booked")
    .is("reminder_sent_at", null)
    .gte("starts_at", from)
    .lte("starts_at", to);
  if (error) {
    logServerError("Due appointment reminder lookup failed", error);
    return NextResponse.json({ error: "service_unavailable" }, { status: 503 });
  }

  let claimed = 0;
  for (const appointment of dueAppointments || []) {
    const { data, error: claimError } = await client.rpc("claim_appointment_reminder", {
      p_appointment_id: appointment.id,
    });
    if (claimError) {
      logServerError("Appointment reminder claim failed", claimError);
      continue;
    }
    if (!data) continue;
    claimed += 1;
    await notifyAppointmentParticipants(client, appointment, "reminder");
  }

  return NextResponse.json({ claimed });
}
