import { logServerError } from "@/lib/server-log";
import { NextResponse } from "next/server";
import { getAdminIdentity } from "@/lib/admin-server";
import { writeAuditLog } from "@/lib/audit-server";
import { getPatientSession } from "@/lib/patient-server";
import { UuidSchema } from "@/lib/api-schemas";

type RouteContext = { params: Promise<{ id: string }> };

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) return failure(400, "invalid_request");

  const patientSession = await getPatientSession();
  if (patientSession.unavailable || !patientSession.client) {
    return failure(503, "service_unavailable");
  }
  const staffSession = patientSession.profile ? null : await getAdminIdentity();
  if (staffSession?.unavailable) return failure(503, "service_unavailable");
  const staff = staffSession?.identity || null;
  const patient = patientSession.profile;
  if (!patient && !staff) {
    return failure(staffSession?.forbidden ? 403 : 401, staffSession?.forbidden ? "forbidden" : "unauthorized");
  }
  if (staff?.role === "admin" && !staff.isDoctor) return failure(403, "forbidden");

  const client = patientSession.client;
  const { data: document, error: documentError } = await client
    .from("medical_documents")
    .select("id, patient_id, storage_path, status")
    .eq("id", id)
    .maybeSingle();
  if (documentError) {
    logServerError("Medical document lookup failed", documentError);
    return failure(503, "service_unavailable");
  }
  if (!document || document.status !== "uploaded") return failure(404, "not_found");

  const actorId = patient?.id || staff?.id;
  if (patient && document.patient_id !== patient.id) return failure(403, "forbidden");
  if (staff?.isDoctor) {
    const { data: assignment, error: assignmentError } = await client
      .from("doctor_patient_assignments")
      .select("id")
      .eq("doctor_id", staff.id)
      .eq("patient_id", document.patient_id)
      .maybeSingle();
    if (assignmentError) {
      logServerError("Medical document doctor assignment lookup failed", assignmentError);
      return failure(503, "service_unavailable");
    }
    if (!assignment) return failure(403, "forbidden");
  }

  const { data: signedUrl, error: signedUrlError } = await client.storage
    .from("medical-documents")
    .createSignedUrl(document.storage_path, 300);
  if (signedUrlError) {
    logServerError("Medical document signed URL creation failed", signedUrlError);
    return failure(503, "service_unavailable");
  }
  try {
    await writeAuditLog(client, {
      actorId: actorId || null,
      action: "read",
      targetUserId: document.patient_id,
      resource: `medical_documents:${document.id}`,
    });
  } catch {
    return failure(503, "service_unavailable");
  }
  return NextResponse.json({ url: signedUrl.signedUrl, expiresIn: 300 });
}
