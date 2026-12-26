import { logServerError } from "@/lib/server-log";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminServiceClient } from "@/lib/admin-server";
import { writeAuditLog } from "@/lib/audit-server";
import { getPatientSession } from "@/lib/patient-server";
import { DoctorApplicationSchema } from "@/lib/api-schemas";
import { parseJsonBody } from "@/lib/api-validation";
import { hasValidMedicalFileSignature } from "@/lib/file-validation";

const CONSENT_VERSION = "2026-12-17";
const allowedTypes = new Map([
  ["application/pdf", "pdf"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
]);
const maxFileSize = 10 * 1024 * 1024;

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return origin === request.nextUrl.origin;
}

async function getApplicant() {
  const session = await getPatientSession();
  if (session.unavailable || !session.client) return { error: failure(503, "service_unavailable") } as const;
  if (!session.profile) return { error: failure(401, "unauthorized") } as const;
  if (session.profile.consent_version !== CONSENT_VERSION || !session.profile.consent_at) {
    return { error: failure(403, "consent_required") } as const;
  }
  return { client: session.client, profile: session.profile } as const;
}

export async function GET() {
  const session = await getApplicant();
  if ("error" in session) return session.error;

  const { data, error } = await session.client
    .from("doctors")
    .select("status, specialty, experience_years, price, bio, rejection_reason")
    .eq("user_id", session.profile.id)
    .maybeSingle();
  if (error) {
    logServerError("Doctor application status lookup failed", error);
    return failure(503, "service_unavailable");
  }
  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return failure(403, "forbidden");
  const session = await getApplicant();
  if ("error" in session) return session.error;

  const client = createAdminServiceClient();
  if (!client) return failure(503, "service_unavailable");

  const parsed = await parseJsonBody(request, DoctorApplicationSchema);
  if (!parsed.success) return failure(400, "invalid_request");
  const input = parsed.data;

  if (input.action === "upload-url") {
    const mimeType = input.mimeType;
    const sizeBytes = input.sizeBytes;
    const extension = allowedTypes.get(mimeType);
    if (!extension || !Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > maxFileSize) {
      return failure(400, "invalid_document");
    }

    const { data: existing, error: existingError } = await client
      .from("doctors")
      .select("id")
      .eq("user_id", session.profile.id)
      .maybeSingle();
    if (existingError) {
      logServerError("Doctor application duplicate check failed", existingError);
      return failure(503, "service_unavailable");
    }
    if (existing) return failure(409, "application_exists");

    const path = `${session.profile.id}/${randomUUID()}.${extension}`;
    const { data, error } = await client.storage
      .from("doctor-licenses")
      .createSignedUploadUrl(path, { upsert: false });
    if (error) {
      logServerError("Doctor license upload URL creation failed", error);
      return failure(503, "service_unavailable");
    }
    return NextResponse.json({ path: data.path, token: data.token }, { status: 201 });
  }

  if (input.action !== "submit") return failure(400, "invalid_request");
  const fullName = input.fullName;
  const specialty = input.specialty;
  const experienceYears = input.experienceYears;
  const price = input.price;
  const bio = input.bio;
  const licensePath = input.licensePath;

  if (
    !licensePath.startsWith(`${session.profile.id}/`)
  ) return failure(400, "invalid_request");

  const extension = licensePath.split(".").pop() || "";
  const mimeType = extension === "pdf" ? "application/pdf"
    : extension === "jpg" ? "image/jpeg"
      : extension === "png" ? "image/png" : null;
  if (!mimeType || !new RegExp(`^${session.profile.id}/[0-9a-f-]+\\.${extension}$`, "i").test(licensePath)) {
    return failure(400, "invalid_document");
  }

  const folder = licensePath.substring(0, licensePath.lastIndexOf("/"));
  const fileName = licensePath.substring(licensePath.lastIndexOf("/") + 1);
  const { data: files, error: storageError } = await client.storage
    .from("doctor-licenses")
    .list(folder, { search: fileName, limit: 100 });
  if (storageError) {
    logServerError("Doctor license upload verification failed", storageError);
    return failure(503, "service_unavailable");
  }
  const metadata = files?.find((file) => file.name === fileName)?.metadata as
    { size?: number; mimetype?: string } | null | undefined;
  if (
    !metadata || typeof metadata.size !== "number" || metadata.size < 1
    || metadata.size > maxFileSize || metadata.mimetype !== mimeType
  ) {
    await client.storage.from("doctor-licenses").remove([licensePath]);
    return failure(400, "document_upload_incomplete");
  }
  const { data: uploadedFile, error: downloadError } = await client.storage
    .from("doctor-licenses")
    .download(licensePath);
  if (downloadError) {
    logServerError("Doctor license content validation failed", downloadError);
    return failure(503, "service_unavailable");
  }
  const signature = new Uint8Array(await uploadedFile.arrayBuffer()).subarray(0, 8);
  const validSignature = hasValidMedicalFileSignature(mimeType, signature);
  if (!validSignature) {
    await client.storage.from("doctor-licenses").remove([licensePath]);
    return failure(400, "invalid_document");
  }

  const { data: existing, error: existingError } = await client
    .from("doctors")
    .select("id")
    .eq("user_id", session.profile.id)
    .maybeSingle();
  if (existingError) {
    logServerError("Doctor application duplicate check failed", existingError);
    return failure(503, "service_unavailable");
  }
  if (existing) {
    await client.storage.from("doctor-licenses").remove([licensePath]);
    return failure(409, "application_exists");
  }

  const { data: doctor, error: insertError } = await client
    .from("doctors")
    .insert({
      user_id: session.profile.id,
      profile_id: session.profile.id,
      full_name: fullName,
      specialty,
      experience_years: experienceYears,
      price,
      bio: bio || null,
      license_file_path: licensePath,
      status: "pending",
      verified_at: null,
      rejection_reason: null,
    })
    .select("id, status")
    .single();
  if (insertError) {
    logServerError("Doctor application insert failed", insertError);
    await client.storage.from("doctor-licenses").remove([licensePath]);
    return failure(503, "service_unavailable");
  }

  try {
    await writeAuditLog(client, {
      actorId: session.profile.id,
      action: "doctor_application_submitted",
      targetUserId: session.profile.id,
      resource: `doctors:${doctor.id}`,
    });
  } catch {
    return failure(503, "service_unavailable");
  }
  return NextResponse.json({ status: doctor.status }, { status: 201 });
}
