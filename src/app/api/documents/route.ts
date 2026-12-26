import { logServerError } from "@/lib/server-log";
import { NextRequest, NextResponse } from "next/server";
import { getAdminIdentity } from "@/lib/admin-server";
import { writeAuditLogs } from "@/lib/audit-server";
import { getPatientSession } from "@/lib/patient-server";
import { UuidSchema } from "@/lib/api-schemas";

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function GET(request: NextRequest) {
  const patientSession = await getPatientSession();
  if (patientSession.unavailable || !patientSession.client) return failure(503, "service_unavailable");
  const staffSession = patientSession.profile ? null : await getAdminIdentity();
  if (staffSession?.unavailable) return failure(503, "service_unavailable");
  const patient = patientSession.profile;
  const staff = staffSession?.identity || null;
  if (!patient && !staff) {
    return failure(staffSession?.forbidden ? 403 : 401, staffSession?.forbidden ? "forbidden" : "unauthorized");
  }
  if (staff?.role === "admin" && !staff.isDoctor) return failure(403, "forbidden");

  const requestedPatientId = request.nextUrl.searchParams.get("patientId");
  if (requestedPatientId && !UuidSchema.safeParse(requestedPatientId).success) {
    return failure(400, "invalid_request");
  }
  const patientId = patient?.id || requestedPatientId;
  if (!UuidSchema.safeParse(patientId).success) return failure(400, "invalid_request");
  if (patient && requestedPatientId && requestedPatientId !== patient.id) return failure(403, "forbidden");

  const client = patientSession.client;
  if (staff?.isDoctor) {
    const { data: assignment, error: assignmentError } = await client
      .from("doctor_patient_assignments")
      .select("id")
      .eq("doctor_id", staff.id)
      .eq("patient_id", patientId)
      .maybeSingle();
    if (assignmentError) {
      logServerError("Medical document list assignment lookup failed", assignmentError);
      return failure(503, "service_unavailable");
    }
    if (!assignment) return failure(403, "forbidden");
  }

  const { data: documents, error } = await client
    .from("medical_documents")
    .select("id, patient_id, file_name, mime_type, size_bytes, status, created_at")
    .eq("patient_id", patientId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    logServerError("Medical document list query failed", error);
    return failure(503, "service_unavailable");
  }
  try {
    await writeAuditLogs(client, (documents || []).map((document) => ({
      actorId: patient?.id || staff?.id || null,
      action: "read",
      targetUserId: document.patient_id,
      resource: `medical_documents:${document.id}`,
    })));
  } catch {
    return failure(503, "service_unavailable");
  }
  return NextResponse.json(documents);
}
