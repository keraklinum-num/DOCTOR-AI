import { logServerError } from "@/lib/server-log";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminIdentity } from "@/lib/admin-server";
import { writeAuditLog } from "@/lib/audit-server";
import {
  AccountDeleteSchema,
  MedicalDocumentUploadSchema,
  PatientConsentSchema,
  PatientLoginSchema,
  PatientMessageSchema,
  PatientProfileUpdateSchema,
  PatientRegisterSchema,
  PatientTelegramLoginSchema,
  UuidSchema,
} from "@/lib/api-schemas";
import { parseJsonBody } from "@/lib/api-validation";
import { hasValidMedicalFileSignature } from "@/lib/file-validation";
import { verifyTelegramInitData } from "@/lib/telegram-auth";
import {
  clearPatientSession,
  getPatientSession,
  hasPatientSessionCookie,
  setPatientSession,
  type PatientProfile,
} from "@/lib/patient-server";

type RouteContext = { params: Promise<{ path: string[] }> };
const CONSENT_VERSION = "2026-12-17";

function responseError(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return origin === request.nextUrl.origin;
}

function toClientProfile(profile: PatientProfile) {
  return {
    id: profile.id,
    firstName: profile.first_name || "",
    lastName: profile.last_name || "",
    login: profile.login || "",
    age: profile.age?.toString() || "",
    gender: profile.gender || "",
    blood_type: profile.blood_type,
    allergies: profile.allergies,
    phone: profile.phone,
    concerns: profile.concerns || "",
    telegram_id: profile.telegram_id,
    notifications_enabled: profile.notifications_enabled,
    theme: profile.theme,
    avatar_url: profile.avatar_url,
    consent_at: profile.consent_at,
    consent_version: profile.consent_version,
    consentRequired: profile.consent_version !== CONSENT_VERSION || !profile.consent_at,
    role: profile.role,
  };
}

function normalizeIdentifier(identifier: string): string {
  const trimmed = identifier.trim();
  if (!/^\+?\d+$/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("998")) return `+${digits}`;
  if (digits.length === 9) return `+998${digits}`;
  return trimmed;
}

async function loadSafeProfile(client: NonNullable<Awaited<ReturnType<typeof getPatientSession>>["client"]>, id: string) {
  const { data, error } = await client
    .from("profiles")
    .select("id, phone, first_name, last_name, login, age, gender, concerns, blood_type, allergies, telegram_id, notifications_enabled, theme, avatar_url, consent_at, consent_version, role")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    logServerError("Patient profile lookup failed", error);
    return null;
  }
  if (!data || data.role !== "patient") return null;
  return data as PatientProfile;
}

async function auditProfileRead(
  client: NonNullable<Awaited<ReturnType<typeof getPatientSession>>["client"]>,
  profileId: string,
): Promise<boolean> {
  try {
    await writeAuditLog(client, {
      actorId: profileId,
      action: "read",
      targetUserId: profileId,
      resource: "profiles",
    });
    return true;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  const route = path.join("/");
  if (route === "consultations/active" && !(await hasPatientSessionCookie())) {
    return responseError(401, "unauthorized");
  }
  const session = await getPatientSession();
  if (session.unavailable || !session.client) return responseError(503, "service_unavailable");

  if (route === "session" && !session.profile) {
    const staffSession = await getAdminIdentity();
    if (staffSession.unavailable) return responseError(503, "service_unavailable");
    if (staffSession.identity) return NextResponse.json({ role: staffSession.identity.role });
  }
  if (!session.profile) return responseError(401, "unauthorized");
  if (
    (session.profile.consent_version !== CONSENT_VERSION || !session.profile.consent_at)
    && route !== "session"
  ) return responseError(403, "consent_required");

  if (route === "session" || route === "profile") {
    try {
      await writeAuditLog(session.client, {
        actorId: session.profile.id,
        action: "read",
        targetUserId: session.profile.id,
        resource: "profiles",
      });
    } catch {
      return responseError(503, "service_unavailable");
    }
    return NextResponse.json(toClientProfile(session.profile));
  }

  if (route === "consultations/active") {
    const { data: consultation, error } = await session.client
      .from("consultations")
      .select("id, status, created_at, doctor_id")
      .eq("profile_id", session.profile.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      logServerError("Patient consultation lookup failed", error);
      return responseError(503, "service_unavailable");
    }
    if (!consultation) {
      try {
        await writeAuditLog(session.client, {
          actorId: session.profile.id,
          action: "read",
          targetUserId: session.profile.id,
          resource: "consultations",
        });
      } catch {
        return responseError(503, "service_unavailable");
      }
      return NextResponse.json({ consultation: null, messages: [] });
    }

    let doctor = null;
    if (consultation.doctor_id) {
      const { data: doctorRecord, error: doctorError } = await session.client
        .from("doctors")
        .select("id, full_name, specialty, status")
        .eq("user_id", consultation.doctor_id)
        .eq("status", "verified")
        .maybeSingle();
      if (doctorError) {
        logServerError("Assigned doctor lookup failed", doctorError);
        return responseError(503, "service_unavailable");
      }
      if (doctorRecord) {
        doctor = { id: doctorRecord.id, full_name: doctorRecord.full_name, specialty: doctorRecord.specialty };
      }
    }

    const { data: messages, error: messagesError } = await session.client
      .from("messages")
      .select("id, role, content, created_at")
      .eq("consultation_id", consultation.id)
      .order("created_at", { ascending: true });
    if (messagesError) {
      logServerError("Patient messages lookup failed", messagesError);
      return responseError(503, "service_unavailable");
    }
    try {
      await writeAuditLog(session.client, {
        actorId: session.profile.id,
        action: "read",
        targetUserId: session.profile.id,
        resource: `consultations:${consultation.id},messages`,
      });
    } catch {
      return responseError(503, "service_unavailable");
    }
    return NextResponse.json({
      consultation: {
        id: consultation.id,
        status: consultation.status,
        created_at: consultation.created_at,
        doctor,
      },
      messages,
    });
  }

  return responseError(404, "not_found");
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!isSameOrigin(request)) return responseError(403, "forbidden");
  const { path } = await context.params;
  const route = path.join("/");
  const session = await getPatientSession();
  if (!session.client || session.unavailable) return responseError(503, "service_unavailable");

  if (route === "consent") {
    const parsed = await parseJsonBody(request, PatientConsentSchema);
    if (!parsed.success) return responseError(400, "invalid_request");
    if (!session.profile) return responseError(401, "unauthorized");
    const { error } = await session.client
      .from("profiles")
      .update({ consent_at: new Date().toISOString(), consent_version: CONSENT_VERSION })
      .eq("id", session.profile.id);
    if (error) {
      logServerError("Patient consent update failed", error);
      return responseError(503, "service_unavailable");
    }
    try {
      await writeAuditLog(session.client, {
        actorId: session.profile.id,
        action: "consent_accepted",
        targetUserId: session.profile.id,
        resource: "consent",
      });
    } catch {
      return responseError(503, "service_unavailable");
    }
    const profile = await loadSafeProfile(session.client, session.profile.id);
    return profile ? NextResponse.json(toClientProfile(profile)) : responseError(503, "service_unavailable");
  }

  if (route === "account/delete") {
    const parsed = await parseJsonBody(request, AccountDeleteSchema);
    if (!parsed.success) return responseError(400, "invalid_request");
    if (!session.profile) return responseError(401, "unauthorized");

    const paths: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: documents, error: documentsError } = await session.client
        .from("medical_documents")
        .select("storage_path")
        .eq("patient_id", session.profile.id)
        .range(offset, offset + 999);
      if (documentsError) {
        logServerError("Patient account document lookup failed", documentsError);
        return responseError(503, "service_unavailable");
      }
      paths.push(...(documents || []).map((document) => document.storage_path));
      if ((documents || []).length < 1000) break;
    }
    for (let offset = 0; offset < paths.length; offset += 100) {
      const { error: storageError } = await session.client.storage
        .from("medical-documents")
        .remove(paths.slice(offset, offset + 100));
      if (storageError) {
        logServerError("Patient account document deletion failed", storageError);
        return responseError(503, "service_unavailable");
      }
    }
    const { error: deletionError } = await session.client.rpc("delete_patient_account", {
      p_patient_id: session.profile.id,
    });
    if (deletionError) {
      logServerError("Patient account deletion failed", deletionError);
      return responseError(503, "service_unavailable");
    }
    await clearPatientSession();
    return NextResponse.json({ ok: true });
  }

  if (
    session.profile
    && (session.profile.consent_version !== CONSENT_VERSION || !session.profile.consent_at)
  ) return responseError(403, "consent_required");

  if (route === "documents/upload") {
    const parsed = await parseJsonBody(request, MedicalDocumentUploadSchema);
    if (!parsed.success) return responseError(400, "invalid_request");
    if (!session.profile) return responseError(401, "unauthorized");
    const { fileName, mimeType, sizeBytes } = parsed.data;
    const extension = mimeType === "application/pdf" ? "pdf"
      : mimeType === "image/jpeg" ? "jpg"
        : mimeType === "image/png" ? "png" : null;
    if (!extension) return responseError(400, "invalid_document");

    const storagePath = `${session.profile.id}/${randomUUID()}.${extension}`;
    const uploadExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const { data: document, error: insertError } = await session.client
      .from("medical_documents")
      .insert({
        patient_id: session.profile.id,
        uploaded_by: session.profile.id,
        storage_path: storagePath,
        file_name: fileName,
        mime_type: mimeType,
        size_bytes: sizeBytes,
        upload_expires_at: uploadExpiresAt,
      })
      .select("id")
      .single();
    if (insertError) {
      logServerError("Medical document metadata insert failed", insertError);
      return responseError(503, "service_unavailable");
    }

    const { data: signedUpload, error: signedUploadError } = await session.client.storage
      .from("medical-documents")
      .createSignedUploadUrl(storagePath, { upsert: false });
    if (signedUploadError) {
      logServerError("Medical document upload URL creation failed", signedUploadError);
      return responseError(503, "service_unavailable");
    }
    try {
      await writeAuditLog(session.client, {
        actorId: session.profile.id,
        action: "upload",
        targetUserId: session.profile.id,
        resource: `medical_documents:${document.id}`,
      });
    } catch {
      return responseError(503, "service_unavailable");
    }
    return NextResponse.json({
      documentId: document.id,
      path: signedUpload.path,
      token: signedUpload.token,
      expiresAt: uploadExpiresAt,
    }, { status: 201 });
  }

  const documentCompleteMatch = route.match(/^documents\/([0-9a-f-]+)\/complete$/i);
  if (documentCompleteMatch) {
    if (!UuidSchema.safeParse(documentCompleteMatch[1]).success) return responseError(400, "invalid_request");
    if (!session.profile) return responseError(401, "unauthorized");
    const { data: document, error: documentError } = await session.client
      .from("medical_documents")
      .select("id, patient_id, storage_path, mime_type, size_bytes, status")
      .eq("id", documentCompleteMatch[1])
      .eq("patient_id", session.profile.id)
      .maybeSingle();
    if (documentError) {
      logServerError("Medical document completion lookup failed", documentError);
      return responseError(503, "service_unavailable");
    }
    if (!document || document.status !== "pending") return responseError(404, "not_found");

    const pathParts = document.storage_path.split("/");
    const folder = pathParts.slice(0, -1).join("/");
    const objectName = pathParts[pathParts.length - 1];
    const { data: objects, error: storageError } = await session.client.storage
      .from("medical-documents")
      .list(folder, { search: objectName, limit: 100 });
    if (storageError) {
      logServerError("Medical document upload verification failed", storageError);
      return responseError(503, "service_unavailable");
    }
    const uploadedObject = objects?.find((object) => object.name === objectName);
    const metadata = uploadedObject?.metadata as { size?: number; mimetype?: string } | null;
    if (
      !uploadedObject || !metadata || metadata.size !== document.size_bytes
      || typeof metadata.size !== "number" || metadata.size < 1 || metadata.size > 10 * 1024 * 1024
      || metadata.mimetype !== document.mime_type
    ) return responseError(400, "document_upload_incomplete");
    const { data: uploadedFile, error: downloadError } = await session.client.storage
      .from("medical-documents")
      .download(document.storage_path);
    if (downloadError) {
      logServerError("Medical document content validation failed", downloadError);
      return responseError(503, "service_unavailable");
    }
    const signature = new Uint8Array(await uploadedFile.arrayBuffer()).subarray(0, 8);
    if (!hasValidMedicalFileSignature(document.mime_type, signature)) {
      await session.client.storage.from("medical-documents").remove([document.storage_path]);
      return responseError(400, "invalid_document");
    }

    const { error: updateError } = await session.client
      .from("medical_documents")
      .update({ status: "uploaded", upload_expires_at: null })
      .eq("id", document.id);
    if (updateError) {
      logServerError("Medical document completion update failed", updateError);
      return responseError(503, "service_unavailable");
    }
    try {
      await writeAuditLog(session.client, {
        actorId: session.profile.id,
        action: "upload_complete",
        targetUserId: session.profile.id,
        resource: `medical_documents:${document.id}`,
      });
    } catch {
      return responseError(503, "service_unavailable");
    }
    return NextResponse.json({ documentId: document.id, status: "uploaded" });
  }

  if (route === "login") {
    const parsed = await parseJsonBody(request, PatientLoginSchema);
    if (!parsed.success) return responseError(400, "invalid_request");
    const identifier = normalizeIdentifier(parsed.data.identifier);
    const password = parsed.data.password;
    const { data, error } = await session.client.rpc("verify_patient_credentials", {
      p_identifier: identifier,
      p_password: password,
    });
    if (error) {
      logServerError("Patient credentials verification failed", error);
      return responseError(503, "service_unavailable");
    }
    const record = Array.isArray(data) ? data[0] : data;
    if (!record?.id) return responseError(401, "invalid_credentials");
    const profile = await loadSafeProfile(session.client, record.id);
    if (!profile) return responseError(503, "service_unavailable");
    if (!await auditProfileRead(session.client, profile.id)) return responseError(503, "service_unavailable");
    await setPatientSession(profile.id);
    return NextResponse.json(toClientProfile(profile));
  }

  if (route === "telegram") {
    const parsed = await parseJsonBody(request, PatientTelegramLoginSchema);
    if (!parsed.success) return responseError(400, "invalid_request");
    const telegramId = verifyTelegramInitData(parsed.data.initData);
    if (!telegramId) return responseError(process.env.TELEGRAM_BOT_TOKEN ? 401 : 503, "service_unavailable");

    const { data, error } = await session.client
      .from("profiles")
      .select("id")
      .eq("telegram_id", telegramId)
      .eq("role", "patient")
      .maybeSingle();
    if (error) {
      logServerError("Telegram profile lookup failed", error);
      return responseError(503, "service_unavailable");
    }
    if (!data) return responseError(404, "not_found");
    const profile = await loadSafeProfile(session.client, data.id);
    if (!profile) return responseError(503, "service_unavailable");
    if (!await auditProfileRead(session.client, profile.id)) return responseError(503, "service_unavailable");
    await setPatientSession(profile.id);
    return NextResponse.json(toClientProfile(profile));
  }

  if (route === "register") {
    const parsed = await parseJsonBody(request, PatientRegisterSchema);
    if (!parsed.success) return responseError(400, "invalid_request");
    const { phone, firstName, lastName, login, password, age, concerns, initData } = parsed.data;
    const gender = parsed.data.gender === "Erkak" || parsed.data.gender === "Ayol" ? parsed.data.gender : null;
    const telegramId = initData ? verifyTelegramInitData(initData) : null;
    if (initData && !telegramId) return responseError(401, "invalid_telegram_auth");

    const { data: profileId, error } = await session.client.rpc("register_patient_profile", {
      p_phone: phone,
      p_first_name: firstName,
      p_last_name: lastName || null,
      p_login: login,
      p_password: password,
      p_age: age,
      p_gender: gender,
      p_concerns: concerns || null,
      p_telegram_id: telegramId,
      p_consent_version: CONSENT_VERSION,
    });
    if (error) {
      logServerError("Patient registration failed", error);
      return responseError(409, "registration_failed");
    }
    if (typeof profileId !== "string") return responseError(503, "service_unavailable");
    const profile = await loadSafeProfile(session.client, profileId);
    if (!profile) return responseError(503, "service_unavailable");
    if (!await auditProfileRead(session.client, profile.id)) return responseError(503, "service_unavailable");
    await setPatientSession(profile.id);
    return NextResponse.json(toClientProfile(profile), { status: 201 });
  }

  if (route === "consultations/messages") {
    if (!session.profile) return responseError(401, "unauthorized");
    const parsed = await parseJsonBody(request, PatientMessageSchema);
    if (!parsed.success) return responseError(400, "invalid_request");
    const { content, doctorId: requestedDoctorId } = parsed.data;
    const { data: existingConsultation, error } = await session.client
      .from("consultations")
      .select("id, doctor_id")
      .eq("profile_id", session.profile.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      logServerError("Patient active consultation lookup failed", error);
      return responseError(503, "service_unavailable");
    }

    let existingDoctor: { id: string; user_id: string; full_name: string; specialty: string } | null = null;
    if (existingConsultation?.doctor_id) {
      const { data, error: doctorError } = await session.client
        .from("doctors")
        .select("id, user_id, full_name, specialty, status")
        .eq("user_id", existingConsultation.doctor_id)
        .eq("status", "verified")
        .maybeSingle();
      if (doctorError) {
        logServerError("Assigned doctor validation failed", doctorError);
        return responseError(503, "service_unavailable");
      }
      if (data) {
        const { data: profile, error: profileError } = await session.client
          .from("profiles")
          .select("role")
          .eq("id", data.user_id)
          .maybeSingle();
        if (profileError) {
          logServerError("Assigned doctor role lookup failed", profileError);
          return responseError(503, "service_unavailable");
        }
        if (profile?.role === "doctor" || profile?.role === "admin") {
          existingDoctor = {
            id: data.id,
            user_id: data.user_id,
            full_name: data.full_name,
            specialty: data.specialty,
          };
        }
      }
    }

    let selectedDoctor = existingDoctor;
    if (!selectedDoctor || (requestedDoctorId && requestedDoctorId !== selectedDoctor.id)) {
      if (!requestedDoctorId) return responseError(400, "doctor_required");
      const { data: selected, error: doctorError } = await session.client
        .from("doctors")
        .select("id, user_id, full_name, specialty")
        .eq("id", requestedDoctorId)
        .eq("status", "verified")
        .maybeSingle();
      if (doctorError) {
        logServerError("Selected doctor lookup failed", doctorError);
        return responseError(503, "service_unavailable");
      }
      if (!selected?.user_id) return responseError(400, "invalid_doctor");
      const { data: profile, error: profileError } = await session.client
        .from("profiles")
        .select("role")
        .eq("id", selected.user_id)
        .maybeSingle();
      if (profileError) {
        logServerError("Selected doctor role lookup failed", profileError);
        return responseError(503, "service_unavailable");
      }
      if (profile?.role !== "doctor" && profile?.role !== "admin") {
        return responseError(400, "invalid_doctor");
      }
      if (existingConsultation && existingConsultation.doctor_id !== selected.user_id) {
        const { error: reassignmentError } = await session.client
          .from("consultations")
          .update({ doctor_id: selected.user_id })
          .eq("id", existingConsultation?.id)
          .eq("profile_id", session.profile.id);
        if (reassignmentError) {
          logServerError("Patient consultation reassignment failed", reassignmentError);
          return responseError(503, "service_unavailable");
        }
      }
      selectedDoctor = {
        id: selected.id,
        user_id: selected.user_id,
        full_name: selected.full_name,
        specialty: selected.specialty,
      };
    }

    let consultation = existingConsultation;
    if (!consultation) {
      const { data, error: createError } = await session.client
        .from("consultations")
        .insert({
          profile_id: session.profile.id,
          doctor_id: selectedDoctor.user_id,
          user_phone: session.profile.phone,
          symptoms: { reason: "Doctor bilan bog'lanish" },
          summary: `Doctor bilan bog'lanish uchun yangi murojaat.\nBemor: ${[session.profile.first_name, session.profile.last_name].filter(Boolean).join(" ")}\nTelefon: ${session.profile.phone}`,
          status: "pending",
        })
        .select("id, doctor_id")
        .single();
      if (createError) {
        logServerError("Patient consultation creation failed", createError);
        return responseError(503, "service_unavailable");
      }
      consultation = data;
    }
    const { error: assignmentError } = await session.client
      .from("doctor_patient_assignments")
      .upsert({
        doctor_id: selectedDoctor.user_id,
        patient_id: session.profile.id,
        assigned_by: session.profile.id,
      }, { onConflict: "doctor_id,patient_id", ignoreDuplicates: true });
    if (assignmentError) {
      logServerError("Doctor-patient assignment failed", assignmentError);
      return responseError(503, "service_unavailable");
    }

    const { data: message, error: messageError } = await session.client
      .from("messages")
      .insert({ consultation_id: consultation.id, role: "user", content })
      .select("id, role, content, created_at")
      .single();
    if (messageError) {
      logServerError("Patient message creation failed", messageError);
      return responseError(503, "service_unavailable");
    }
    try {
      await writeAuditLog(session.client, {
        actorId: session.profile.id,
        action: "write",
        targetUserId: session.profile.id,
        resource: `consultations:${consultation.id},messages:${message.id}`,
      });
    } catch {
      return responseError(503, "service_unavailable");
    }
    return NextResponse.json({
      consultationId: consultation.id,
      doctor: { id: selectedDoctor.id, full_name: selectedDoctor.full_name, specialty: selectedDoctor.specialty },
      message,
    }, { status: 201 });
  }

  return responseError(404, "not_found");
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!isSameOrigin(request)) return responseError(403, "forbidden");
  const { path } = await context.params;
  if (path.join("/") !== "profile") return responseError(404, "not_found");
  const parsed = await parseJsonBody(request, PatientProfileUpdateSchema);
  if (!parsed.success) return responseError(400, "invalid_request");
  const session = await getPatientSession();
  if (!session.client || session.unavailable) return responseError(503, "service_unavailable");
  if (!session.profile) return responseError(401, "unauthorized");

  const update = parsed.data;

  const { error } = await session.client.from("profiles").update(update).eq("id", session.profile.id);
  if (error) {
    logServerError("Patient profile update failed", error);
    return responseError(503, "service_unavailable");
  }
  try {
    await writeAuditLog(session.client, {
      actorId: session.profile.id,
      action: "update",
      targetUserId: session.profile.id,
      resource: "profiles",
    });
  } catch {
    return responseError(503, "service_unavailable");
  }
  const profile = await loadSafeProfile(session.client, session.profile.id);
  return profile ? NextResponse.json(toClientProfile(profile)) : responseError(503, "service_unavailable");
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) return responseError(403, "forbidden");
  await clearPatientSession();
  return new NextResponse(null, { status: 204 });
}
