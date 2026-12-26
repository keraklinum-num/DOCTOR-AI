import { logServerError } from "@/lib/server-log";
import { NextRequest, NextResponse } from "next/server";
import { createAdminServiceClient, getAdminIdentity } from "@/lib/admin-server";
import { notifyAppointmentParticipants } from "@/lib/appointment-notifications";
import { writeAuditLogs } from "@/lib/audit-server";
import { getPatientSession } from "@/lib/patient-server";
import {
  AppointmentAvailabilityQuerySchema,
  AppointmentCreateSchema,
  AppointmentIdSchema,
} from "@/lib/api-schemas";
import { parseJsonBody } from "@/lib/api-validation";

const consentVersion = "2026-12-17";
type Actor = {
  id: string;
  role: "patient" | "doctor" | "admin";
  isDoctor: boolean;
  client: NonNullable<ReturnType<typeof createAdminServiceClient>>;
};

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return origin === request.nextUrl.origin;
}

async function getActor(): Promise<{ actor: Actor | null; error: NextResponse | null }> {
  const patient = await getPatientSession();
  if (patient.unavailable) return { actor: null, error: failure(503, "service_unavailable") };
  if (patient.profile && patient.client) {
    if (!patient.profile.consent_at || patient.profile.consent_version !== consentVersion) {
      return { actor: null, error: failure(403, "consent_required") };
    }
    return {
      actor: { id: patient.profile.id, role: "patient", isDoctor: false, client: patient.client },
      error: null,
    };
  }

  const staff = await getAdminIdentity();
  if (staff.unavailable) return { actor: null, error: failure(503, "service_unavailable") };
  if (!staff.identity) return { actor: null, error: failure(staff.forbidden ? 403 : 401, staff.forbidden ? "forbidden" : "unauthorized") };
  const client = createAdminServiceClient();
  if (!client) return { actor: null, error: failure(503, "service_unavailable") };
  return {
    actor: { id: staff.identity.id, role: staff.identity.role, isDoctor: staff.identity.isDoctor, client },
    error: null,
  };
}

function tashkentDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return localTashkentToUtc(year, month, day, 0, 0);
}

function localTashkentToUtc(year: number, month: number, day: number, hour: number, minute: number): Date {
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const guess = new Date(localAsUtc);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(guess);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const representedAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
  );
  return new Date(localAsUtc - (representedAsUtc - localAsUtc));
}

function dateParts(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12));
  const weekdayText = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "Asia/Tashkent",
  }).format(noonUtc);
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { year, month, day, weekday: weekdays[weekdayText] };
}

function timeToMinutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

async function getAvailability(request: NextRequest, actor: Actor): Promise<NextResponse> {
  if (actor.role !== "patient" && actor.role !== "admin") return failure(403, "forbidden");
  const query = AppointmentAvailabilityQuerySchema.safeParse({
    doctorId: request.nextUrl.searchParams.get("doctorId"),
    date: request.nextUrl.searchParams.get("date"),
  });
  if (!query.success) return failure(400, "invalid_request");
  const { doctorId, date } = query.data;
  const { year, month, day, weekday } = dateParts(date);
  if (
    weekday === undefined
    || new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) !== date
  ) return failure(400, "invalid_request");
  const startOfDay = tashkentDate(date);
  const nextDay = localTashkentToUtc(year, month, day + 1, 0, 0);
  if (Number.isNaN(startOfDay.getTime()) || Number.isNaN(nextDay.getTime())) return failure(400, "invalid_request");

  const [doctorResult, profileResult] = await Promise.all([
    actor.client.from("doctors").select("user_id").eq("user_id", doctorId).eq("status", "verified").maybeSingle(),
    actor.client.from("profiles").select("id").eq("id", doctorId).in("role", ["doctor", "admin"]).maybeSingle(),
  ]);
  if (doctorResult.error || profileResult.error) {
    logServerError("Appointment doctor availability check failed", doctorResult.error || profileResult.error);
    return failure(503, "service_unavailable");
  }
  if (!doctorResult.data || !profileResult.data) return failure(404, "doctor_not_found");

  const [{ data: schedules, error: scheduleError }, { data: booked, error: bookedError }] = await Promise.all([
    actor.client.from("doctor_schedules").select("start_time, end_time, slot_minutes")
      .eq("doctor_id", doctorId).eq("weekday", weekday).order("start_time"),
    actor.client.from("appointments").select("starts_at, ends_at")
      .eq("doctor_id", doctorId).eq("status", "booked")
      .gte("starts_at", startOfDay.toISOString()).lt("starts_at", nextDay.toISOString()),
  ]);
  if (scheduleError || bookedError) {
    logServerError("Appointment availability lookup failed", scheduleError || bookedError);
    return failure(503, "service_unavailable");
  }

  const occupied = (booked || []).map((appointment) => ({
    startsAt: new Date(appointment.starts_at).getTime(),
    endsAt: new Date(appointment.ends_at).getTime(),
  }));
  const now = Date.now();
  const slots = new Map<number, { startsAt: string; endsAt: string }>();
  for (const schedule of schedules || []) {
    const opening = timeToMinutes(schedule.start_time);
    const closing = timeToMinutes(schedule.end_time);
    for (let minute = opening; minute + schedule.slot_minutes <= closing; minute += schedule.slot_minutes) {
      const startsAt = localTashkentToUtc(year, month, day, Math.floor(minute / 60), minute % 60);
      const endsAt = new Date(startsAt.getTime() + schedule.slot_minutes * 60_000);
      if (
        startsAt.getTime() <= now
        || occupied.some((appointment) =>
          startsAt.getTime() < appointment.endsAt && endsAt.getTime() > appointment.startsAt,
        )
      ) continue;
      slots.set(startsAt.getTime(), { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() });
    }
  }
  return NextResponse.json([...slots.values()].sort((left, right) => left.startsAt.localeCompare(right.startsAt)), {
    headers: { "Cache-Control": "no-store" },
  });
}

async function getAppointments(actor: Actor): Promise<NextResponse> {
  let query = actor.client.from("appointments")
    .select("id, patient_id, doctor_id, starts_at, ends_at, status, cancelled_at, created_at, notification_locale");
  if (actor.role === "patient") query = query.eq("patient_id", actor.id);
  if (actor.isDoctor) query = query.eq("doctor_id", actor.id);
  const { data: appointments, error } = await query.order("starts_at", { ascending: true });
  if (error) {
    logServerError("Appointment list lookup failed", error);
    return failure(503, "service_unavailable");
  }

  const rows = appointments || [];
  const doctorIds = [...new Set(rows.map((row) => row.doctor_id))];
  const { data: doctors, error: doctorsError } = doctorIds.length
    ? await actor.client.from("doctors").select("user_id, full_name, specialty, price").in("user_id", doctorIds)
    : { data: [], error: null };
  if (doctorsError) {
    logServerError("Appointment doctor details lookup failed", doctorsError);
    return failure(503, "service_unavailable");
  }
  const doctorMap = new Map((doctors || []).map((doctor) => [doctor.user_id, doctor]));

  let patientMap = new Map<string, { first_name: string; last_name: string | null; phone: string }>();
  if (actor.isDoctor && rows.length) {
    const patientIds = [...new Set(rows.map((row) => row.patient_id))];
    const { data: patients, error: patientError } = await actor.client
      .from("profiles").select("id, first_name, last_name, phone").in("id", patientIds);
    if (patientError) {
      logServerError("Appointment patient details lookup failed", patientError);
      return failure(503, "service_unavailable");
    }
    patientMap = new Map((patients || []).map((patient) => [patient.id, patient]));
    try {
      await writeAuditLogs(actor.client, rows.map((row) => ({
        actorId: actor.id,
        action: "read_appointment_patient",
        targetUserId: row.patient_id,
        resource: `appointments:${row.id}`,
      })));
    } catch (auditError) {
      logServerError("Appointment patient access audit failed", auditError);
      return failure(503, "service_unavailable");
    }
  }

  const mapped = rows.map((row) => ({
    ...row,
    doctor: doctorMap.get(row.doctor_id) || null,
    patient: actor.isDoctor ? patientMap.get(row.patient_id) || null : undefined,
  }));
  return NextResponse.json({
    role: actor.isDoctor ? "doctor" : actor.role,
    appointments: mapped,
    serverNow: new Date().toISOString(),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  const { actor, error } = await getActor();
  if (error) return error;
  if (!actor) return failure(401, "unauthorized");
  if (request.nextUrl.searchParams.has("doctorId") || request.nextUrl.searchParams.has("date")) {
    return getAvailability(request, actor);
  }
  return getAppointments(actor);
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return failure(403, "forbidden");
  const { actor, error } = await getActor();
  if (error) return error;
  if (!actor || actor.role !== "patient") return failure(actor ? 403 : 401, actor ? "forbidden" : "unauthorized");

  const parsed = await parseJsonBody(request, AppointmentCreateSchema);
  if (!parsed.success) return failure(400, "invalid_request");
  const input = parsed.data;

  const { data: appointmentId, error: bookingError } = await actor.client.rpc("book_appointment", {
    p_patient_id: actor.id,
    p_doctor_id: input.doctorId,
    p_starts_at: new Date(input.startsAt).toISOString(),
    p_notification_locale: input.locale,
  });
  if (bookingError) {
    if (bookingError.code === "23505" || bookingError.message.includes("appointment_slot_unavailable")) {
      return failure(409, "appointment_time_taken");
    }
    if (bookingError.message.includes("verified_doctor_required")) return failure(404, "doctor_not_found");
    if (bookingError.message.includes("appointment_must_be_future")) return failure(400, "invalid_request");
    logServerError("Appointment booking failed", bookingError);
    return failure(503, "service_unavailable");
  }

  const { data: appointment, error: appointmentError } = await actor.client
    .from("appointments")
    .select("id, patient_id, doctor_id, starts_at, notification_locale")
    .eq("id", appointmentId)
    .single();
  if (appointmentError || !appointment) {
    logServerError("Booked appointment could not be loaded", appointmentError);
    return failure(503, "service_unavailable");
  }
  await notifyAppointmentParticipants(actor.client, appointment, "booked");
  return NextResponse.json({ appointment }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return failure(403, "forbidden");
  const { actor, error } = await getActor();
  if (error) return error;
  if (!actor || actor.role !== "patient") return failure(actor ? 403 : 401, actor ? "forbidden" : "unauthorized");

  const parsed = await parseJsonBody(request, AppointmentIdSchema);
  if (!parsed.success) return failure(400, "invalid_request");
  const appointmentId = parsed.data.appointmentId;
  const { error: cancelError } = await actor.client.rpc("cancel_appointment", {
    p_appointment_id: appointmentId,
    p_patient_id: actor.id,
  });
  if (cancelError) {
    if (cancelError.message.includes("cancellation_deadline_passed")) return failure(409, "cancellation_deadline_passed");
    if (cancelError.message.includes("appointment_not_found")) return failure(404, "appointment_not_found");
    if (cancelError.message.includes("appointment_not_cancellable")) return failure(409, "appointment_not_cancellable");
    logServerError("Appointment cancellation failed", cancelError);
    return failure(503, "service_unavailable");
  }

  const { data: appointment, error: appointmentError } = await actor.client
    .from("appointments")
    .select("id, patient_id, doctor_id, starts_at, notification_locale")
    .eq("id", appointmentId)
    .single();
  if (appointmentError || !appointment) {
    logServerError("Cancelled appointment could not be loaded", appointmentError);
    return failure(503, "service_unavailable");
  }
  await notifyAppointmentParticipants(actor.client, appointment, "cancelled");
  return NextResponse.json({ ok: true });
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return failure(403, "forbidden");
  const { actor, error } = await getActor();
  if (error) return error;
  if (!actor || !actor.isDoctor) return failure(actor ? 403 : 401, actor ? "forbidden" : "unauthorized");

  const parsed = await parseJsonBody(request, AppointmentIdSchema);
  if (!parsed.success) return failure(400, "invalid_request");
  const { error: completionError } = await actor.client.rpc("complete_appointment", {
    p_appointment_id: parsed.data.appointmentId,
    p_doctor_id: actor.id,
  });
  if (completionError) {
    if (completionError.message.includes("appointment_not_found")) return failure(404, "appointment_not_found");
    if (completionError.message.includes("appointment_not_completeable")) return failure(409, "appointment_not_completeable");
    if (completionError.message.includes("verified_doctor_required")) return failure(403, "forbidden");
    logServerError("Appointment completion failed", completionError);
    return failure(503, "service_unavailable");
  }
  return NextResponse.json({ ok: true });
}
