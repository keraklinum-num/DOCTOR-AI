import { logServerError } from "@/lib/server-log";
import { NextRequest, NextResponse } from "next/server";
import { createAdminServiceClient, getAdminIdentity } from "@/lib/admin-server";
import { DoctorSchedulesSchema } from "@/lib/api-schemas";
import { parseJsonBody } from "@/lib/api-validation";

type ScheduleInput = {
  weekday: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
};

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function rejectCrossOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get("origin");
  return !origin || origin !== request.nextUrl.origin ? failure(403, "forbidden") : null;
}

async function doctorContext() {
  const auth = await getAdminIdentity();
  if (auth.unavailable) return { error: failure(503, "service_unavailable") } as const;
  if (!auth.identity) return { error: failure(auth.forbidden ? 403 : 401, auth.forbidden ? "forbidden" : "unauthorized") } as const;
  if (!auth.identity.isDoctor) return { error: failure(403, "forbidden") } as const;
  const client = createAdminServiceClient();
  if (!client) return { error: failure(503, "service_unavailable") } as const;
  return { client, doctorId: auth.identity.id } as const;
}

export async function GET() {
  const context = await doctorContext();
  if ("error" in context) return context.error;
  const { data, error } = await context.client
    .from("doctor_schedules")
    .select("id, weekday, start_time, end_time, slot_minutes")
    .eq("doctor_id", context.doctorId)
    .order("weekday")
    .order("start_time");
  if (error) {
    logServerError("Doctor schedule lookup failed", error);
    return failure(503, "service_unavailable");
  }
  return NextResponse.json(data || [], { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest) {
  const originError = rejectCrossOrigin(request);
  if (originError) return originError;
  const context = await doctorContext();
  if ("error" in context) return context.error;

  const parsed = await parseJsonBody(request, DoctorSchedulesSchema);
  if (!parsed.success) return failure(400, "invalid_request");

  const schedules: ScheduleInput[] = parsed.data.schedules;
  for (const item of schedules) {
    const startMinutes = Number(item.start_time.slice(0, 2)) * 60 + Number(item.start_time.slice(3, 5));
    const endMinutes = Number(item.end_time.slice(0, 2)) * 60 + Number(item.end_time.slice(3, 5));
    if (startMinutes >= endMinutes) return failure(400, "invalid_request");
  }

  const sorted = [...schedules].sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time));
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (
      previous.weekday === current.weekday
      && previous.end_time > current.start_time
    ) return failure(400, "schedule_overlap");
  }

  const { data, error } = await context.client.rpc("replace_doctor_schedules", {
    p_doctor_id: context.doctorId,
    p_schedules: schedules,
  });
  if (error) {
    if (error.message.includes("doctor_schedule_overlap")) return failure(400, "schedule_overlap");
    logServerError("Doctor schedule update failed", error);
    return failure(503, "service_unavailable");
  }
  return NextResponse.json(data || []);
}
