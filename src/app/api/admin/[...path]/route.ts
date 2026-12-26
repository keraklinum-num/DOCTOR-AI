import { logServerError } from "@/lib/server-log";
import { NextRequest, NextResponse } from "next/server";
import {
  clearAdminSessionCookie,
  createAdminServiceClient,
  createAttemptKey,
  getAdminIdentity,
  getAdminSessionSecret,
  setAdminSessionCookie,
  type AdminIdentity,
} from "@/lib/admin-server";
import { writeAuditLogs } from "@/lib/audit-server";
import {
  AdminBroadcastSchema,
  AdminLoginSchema,
  AdminMessageEditSchema,
  AdminMessageSchema,
  AdminProfileUpdateSchema,
  ConsultationReviewSchema,
  DoctorReviewSchema,
  UuidSchema,
} from "@/lib/api-schemas";
import { parseJsonBody } from "@/lib/api-validation";

type RouteContext = { params: Promise<{ path: string[] }> };

function failure(status: number, error: string, headers?: HeadersInit) {
  return NextResponse.json({ error }, { status, headers });
}

function rejectCrossOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get("origin");
  return !origin || origin !== request.nextUrl.origin
    ? failure(403, "forbidden")
    : null;
}

async function requireIdentity() {
  const result = await getAdminIdentity();
  if (result.unavailable) {
    return { response: failure(503, "service_unavailable") } as const;
  }
  if (!result.identity) {
    return { response: failure(result.forbidden ? 403 : 401, result.forbidden ? "forbidden" : "unauthorized") } as const;
  }
  return { identity: result.identity } as const;
}

async function doctorCanAccessConsultation(
  client: NonNullable<ReturnType<typeof createAdminServiceClient>>,
  identity: AdminIdentity,
  consultationId: string,
): Promise<boolean | null> {
  if (identity.role === "admin") return true;
  const { data, error } = await client
    .from("consultations")
    .select("doctor_id")
    .eq("id", consultationId)
    .maybeSingle();
  if (error) {
    logServerError("Doctor consultation assignment lookup failed", error);
    return null;
  }
  return data?.doctor_id === identity.id;
}

async function auditPatientRecords(
  client: NonNullable<ReturnType<typeof createAdminServiceClient>>,
  actorId: string,
  records: Array<{ patientId: string; resource: string }>,
  action = "read",
): Promise<boolean> {
  try {
    await writeAuditLogs(client, records.map((record) => ({
      actorId,
      action,
      targetUserId: record.patientId,
      resource: record.resource,
    })));
    return true;
  } catch {
    return false;
  }
}

async function login(request: NextRequest) {
  const parsed = await parseJsonBody(request, AdminLoginSchema);
  if (!parsed.success) return failure(400, "invalid_request");
  const { username, password } = parsed.data;
  const client = createAdminServiceClient();
  const secret = getAdminSessionSecret();

  if (!client || !secret) return failure(503, "service_unavailable");
  const ipAddress = request.headers.get("x-real-ip")
    || request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "unknown";
  const attemptKey = createAttemptKey(username, ipAddress, secret);
  const { data: lockedSeconds, error: lockError } = await client.rpc(
    "admin_login_is_locked",
    { p_key: attemptKey },
  );
  if (lockError) {
    logServerError("Admin login rate-limit lookup failed", lockError);
    return failure(503, "service_unavailable");
  }
  if (Number(lockedSeconds) > 0) {
    return failure(429, "rate_limited", { "Retry-After": String(lockedSeconds) });
  }

  const { data, error } = await client.rpc("admin_verify_credentials", {
    p_login: username,
    p_password: password,
  });
  if (error) {
    logServerError("Admin credential verification failed", error);
    return failure(503, "service_unavailable");
  }

  const profile = Array.isArray(data) ? data[0] : data;
  if (!profile || (profile.role !== "admin" && profile.role !== "doctor")) {
    const { data: retryAfter, error: rateError } = await client.rpc(
      "admin_login_record_failure",
      { p_key: attemptKey },
    );
    if (rateError) {
      logServerError("Admin login failure could not be recorded", rateError);
      return failure(503, "service_unavailable");
    }
    if (Number(retryAfter) > 0) {
      return failure(429, "rate_limited", { "Retry-After": String(retryAfter) });
    }
    return failure(401, "invalid_credentials");
  }
  const { data: doctor, error: doctorError } = await client
    .from("doctors")
    .select("id")
    .eq("user_id", profile.id)
    .eq("status", "verified")
    .maybeSingle();
  if (doctorError) {
    logServerError("Doctor login verification failed", doctorError);
    return failure(503, "service_unavailable");
  }
  if (profile.role === "doctor" && !doctor) return failure(403, "forbidden");

  const identity: AdminIdentity = {
    id: profile.id,
    login: profile.login,
    role: profile.role,
    isDoctor: Boolean(doctor),
  };
  const { error: resetError } = await client.rpc("admin_login_reset", { p_key: attemptKey });
  if (resetError) {
    logServerError("Admin login rate-limit reset failed", resetError);
    return failure(503, "service_unavailable");
  }

  await setAdminSessionCookie(identity);
  return NextResponse.json({ role: identity.role, isDoctor: identity.isDoctor });
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  const route = path.join("/");

  if (route === "session") {
    const auth = await requireIdentity();
    if ("response" in auth) return auth.response;
    return NextResponse.json({ role: auth.identity.role, isDoctor: auth.identity.isDoctor });
  }

  const auth = await requireIdentity();
  if ("response" in auth) return auth.response;
  const client = createAdminServiceClient();
  if (!client) return failure(503, "service_unavailable");

  if (route === "audit-logs") {
    if (auth.identity.role !== "admin") return failure(403, "forbidden");
    const { data, error } = await client
      .from("audit_logs")
      .select("id, actor_id, action, target_user_id, resource, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      logServerError("Admin audit-log query failed", error);
      return failure(503, "service_unavailable");
    }
    return NextResponse.json(data);
  }

  if (route === "consultations") {
    const doctorView = request.nextUrl.searchParams.get("doctorView") === "true";
    if (doctorView && !auth.identity.isDoctor) return failure(403, "forbidden");
    let query = client
      .from("consultations")
      .select("*, profile:profiles!consultations_profile_id_fkey(first_name, last_name)")
      .order("created_at", { ascending: false })
      .limit(50);
    if (doctorView || auth.identity.role === "doctor") {
      query = query.eq("doctor_id", auth.identity.id);
    }
    const { data, error } = await query;
    if (error) {
      logServerError("Admin consultations query failed", error);
      return failure(503, "service_unavailable");
    }
    const audited = await auditPatientRecords(client, auth.identity.id, (data || [])
      .filter((item) => item.profile_id)
      .map((item) => ({ patientId: item.profile_id, resource: `consultations:${item.id}` })));
    if (!audited) return failure(503, "service_unavailable");
    return NextResponse.json(data);
  }

  if (route === "profiles") {
    if (auth.identity.role === "doctor") return failure(403, "forbidden");
    const query = client
      .from("profiles")
      .select("id, phone, first_name, last_name, age, gender, concerns, telegram_id, created_at, login, avatar_url, is_doctor_mode, role")
      .order("created_at", { ascending: false });
    const { data, error } = await query;
    if (error) {
      logServerError("Admin profiles query failed", error);
      return failure(503, "service_unavailable");
    }
    const audited = await auditPatientRecords(client, auth.identity.id, (data || [])
      .filter((profile) => profile.role === "patient")
      .map((profile) => ({ patientId: profile.id, resource: "profiles" })));
    if (!audited) return failure(503, "service_unavailable");
    return NextResponse.json(data);
  }

  if (route === "doctors") {
    if (auth.identity.role !== "admin") return failure(403, "forbidden");
    const { data: doctors, error } = await client
      .from("doctors")
      .select("id, user_id, license_file_path, full_name, specialty, experience_years, price, bio, status, verified_at, rejection_reason, created_at")
      .not("user_id", "is", null)
      .order("created_at", { ascending: false });
    if (error) {
      logServerError("Admin doctor applications lookup failed", error);
      return failure(503, "service_unavailable");
    }
    const userIds = [...new Set((doctors || []).map((doctor) => doctor.user_id).filter(Boolean))];
    const { data: profiles, error: profilesError } = userIds.length
      ? await client.from("profiles").select("id, first_name, last_name, phone").in("id", userIds)
      : { data: [], error: null };
    if (profilesError) {
      logServerError("Doctor applicant profile lookup failed", profilesError);
      return failure(503, "service_unavailable");
    }
    const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]));
    return NextResponse.json((doctors || []).map(({ user_id, license_file_path, ...doctor }) => ({
      ...doctor,
      has_license: Boolean(license_file_path),
      applicant: profileById.get(user_id) || null,
    })));
  }

  const licenseMatch = route.match(/^doctors\/([^/]+)\/license$/i);
  if (licenseMatch) {
    if (!UuidSchema.safeParse(licenseMatch[1]).success) return failure(400, "invalid_request");
    if (auth.identity.role !== "admin") return failure(403, "forbidden");
    const { data: doctor, error } = await client
      .from("doctors")
      .select("user_id, license_file_path")
      .eq("id", licenseMatch[1])
      .maybeSingle();
    if (error) {
      logServerError("Doctor license lookup failed", error);
      return failure(503, "service_unavailable");
    }
    if (!doctor?.license_file_path || !doctor.user_id) return failure(404, "not_found");
    const { data: signed, error: signedError } = await client.storage
      .from("doctor-licenses")
      .createSignedUrl(doctor.license_file_path, 5 * 60);
    if (signedError) {
      logServerError("Doctor license signed URL creation failed", signedError);
      return failure(503, "service_unavailable");
    }
    try {
      await writeAuditLogs(client, [{
        actorId: auth.identity.id,
        action: "read",
        targetUserId: doctor.user_id,
        resource: `doctor_license:${licenseMatch[1]}`,
      }]);
    } catch {
      return failure(503, "service_unavailable");
    }
    return NextResponse.json({ url: signed.signedUrl });
  }

  const messageMatch = route.match(/^consultations\/([^/]+)\/messages$/i);
  if (messageMatch) {
    if (!UuidSchema.safeParse(messageMatch[1]).success) return failure(400, "invalid_request");
    const { data: consultation, error: consultationError } = await client
      .from("consultations")
      .select("profile_id, doctor_id")
      .eq("id", messageMatch[1])
      .maybeSingle();
    if (consultationError) {
      logServerError("Admin consultation access lookup failed", consultationError);
      return failure(503, "service_unavailable");
    }
    if (!consultation) return failure(404, "not_found");
    if (!consultation.profile_id) return failure(403, "forbidden");
    const allowed = await doctorCanAccessConsultation(client, auth.identity, messageMatch[1]);
    if (allowed === null) return failure(503, "service_unavailable");
    if (!allowed) return failure(403, "forbidden");
    const { data, error } = await client
      .from("messages")
      .select("id, consultation_id, role, content, created_at")
      .eq("consultation_id", messageMatch[1])
      .order("created_at", { ascending: true });
    if (error) {
      logServerError("Admin messages query failed", error);
      return failure(503, "service_unavailable");
    }
    if (!await auditPatientRecords(client, auth.identity.id, [{
      patientId: consultation.profile_id,
      resource: `messages:${messageMatch[1]}`,
    }])) return failure(503, "service_unavailable");
    return NextResponse.json(data);
  }

  return failure(404, "not_found");
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  const route = path.join("/");
  const originError = rejectCrossOrigin(request);
  if (originError) return originError;
  if (route === "login") return login(request);

  const auth = await requireIdentity();
  if ("response" in auth) return auth.response;
  const client = createAdminServiceClient();
  if (!client) return failure(503, "service_unavailable");
  if (route === "messages") {
    const parsed = await parseJsonBody(request, AdminMessageSchema);
    if (!parsed.success) return failure(400, "invalid_request");
    const { consultation_id: consultationId, content } = parsed.data;
    const { data: consultation, error: consultationError } = await client
      .from("consultations")
      .select("profile_id, doctor_id, status")
      .eq("id", consultationId)
      .maybeSingle();
    if (consultationError) {
      logServerError("Admin consultation reply lookup failed", consultationError);
      return failure(503, "service_unavailable");
    }
    if (!consultation) return failure(404, "not_found");
    if (!consultation.profile_id) return failure(403, "forbidden");
    if (consultation.status !== "pending") return failure(409, "consultation_closed");
    const allowed = await doctorCanAccessConsultation(client, auth.identity, consultationId);
    if (allowed === null) return failure(503, "service_unavailable");
    if (!allowed) return failure(403, "forbidden");

    const { data, error } = await client
      .from("messages")
      .insert({ consultation_id: consultationId, role: "assistant", content })
      .select("*")
      .single();
    if (error) {
      logServerError("Admin reply insert failed", error);
      return failure(503, "service_unavailable");
    }
    if (!await auditPatientRecords(client, auth.identity.id, [{
      patientId: consultation.profile_id,
      resource: `messages:${data.id}`,
    }], "write")) return failure(503, "service_unavailable");
    return NextResponse.json(data, { status: 201 });
  }

  if (route === "broadcast") {
    if (auth.identity.role !== "admin") return failure(403, "forbidden");
    const parsed = await parseJsonBody(request, AdminBroadcastSchema);
    if (!parsed.success) return failure(400, "invalid_request");
    const consultationId = parsed.data.consultation_id;

    const [{ data: consultation, error: consultationError }, { data: profiles, error: profilesError }] = await Promise.all([
      client.from("consultations").select("profile_id, user_phone, summary, symptoms").eq("id", consultationId).maybeSingle(),
      client.from("profiles").select("id, phone").eq("role", "patient").not("phone", "is", null),
    ]);
    if (consultationError || profilesError) {
      logServerError("Admin broadcast data lookup failed", consultationError || profilesError);
      return failure(503, "service_unavailable");
    }
    if (!consultation || !profiles?.length) return failure(404, "not_found");
    const { data: source, error: sourceError } = await client
      .from("consultations")
      .select("profile_id")
      .eq("id", consultationId)
      .maybeSingle();
    if (sourceError) {
      logServerError("Admin broadcast audit lookup failed", sourceError);
      return failure(503, "service_unavailable");
    }
    if (source?.profile_id && !await auditPatientRecords(client, auth.identity.id, [{
      patientId: source.profile_id,
      resource: `consultations:${consultationId}`,
    }])) return failure(503, "service_unavailable");

    const { error } = await client.from("consultations").insert(profiles.map((profile) => ({
      profile_id: profile.id,
      user_phone: profile.phone,
      summary: consultation.summary || "",
      symptoms: consultation.symptoms || {},
      status: "pending",
    })));
    if (error) {
      logServerError("Admin broadcast insert failed", error);
      return failure(503, "service_unavailable");
    }
    if (!await auditPatientRecords(client, auth.identity.id, profiles.map((profile) => ({
      patientId: profile.id,
      resource: "consultations:broadcast",
    })), "write")) return failure(503, "service_unavailable");
    return NextResponse.json({ ok: true });
  }

  const doctorStatusMatch = route.match(/^doctors\/([^/]+)\/status$/i);
  if (doctorStatusMatch) {
    if (auth.identity.role !== "admin") return failure(403, "forbidden");
    if (!UuidSchema.safeParse(doctorStatusMatch[1]).success) return failure(400, "invalid_request");
    const parsed = await parseJsonBody(request, DoctorReviewSchema);
    if (!parsed.success) return failure(400, "invalid_request");
    const { status, reason } = parsed.data;
    const { data: userId, error } = await client.rpc("admin_review_doctor_application", {
      p_doctor_id: doctorStatusMatch[1],
      p_status: status,
      p_actor_id: auth.identity.id,
      p_rejection_reason: status === "rejected" ? reason : null,
    });
    if (error) {
      logServerError("Doctor application review failed", error);
      return failure(error.message.includes("not found") ? 404 : 409, "review_failed");
    }
    if (typeof userId !== "string") return failure(503, "service_unavailable");
    return NextResponse.json({ ok: true, status });
  }

  return failure(404, "not_found");
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const originError = rejectCrossOrigin(request);
  if (originError) return originError;
  const auth = await requireIdentity();
  if ("response" in auth) return auth.response;
  const client = createAdminServiceClient();
  if (!client) return failure(503, "service_unavailable");
  const { path } = await context.params;
  const route = path.join("/");

  const consultationMatch = route.match(/^consultations\/([^/]+)$/i);
  if (consultationMatch) {
    if (!UuidSchema.safeParse(consultationMatch[1]).success) return failure(400, "invalid_request");
    const parsed = await parseJsonBody(request, ConsultationReviewSchema);
    if (!parsed.success) return failure(400, "invalid_request");
    const { data: consultation, error: lookupError } = await client
      .from("consultations")
      .select("profile_id, doctor_id")
      .eq("id", consultationMatch[1])
      .maybeSingle();
    if (lookupError) {
      logServerError("Admin consultation update lookup failed", lookupError);
      return failure(503, "service_unavailable");
    }
    if (!consultation) return failure(404, "not_found");
    if (!consultation.profile_id) return failure(403, "forbidden");
    const allowed = await doctorCanAccessConsultation(client, auth.identity, consultationMatch[1]);
    if (allowed === null) return failure(503, "service_unavailable");
    if (!allowed) return failure(403, "forbidden");
    const { data, error } = await client
      .from("consultations")
      .update({ status: "reviewed" })
      .eq("id", consultationMatch[1])
      .select("*")
      .maybeSingle();
    if (error) {
      logServerError("Admin consultation update failed", error);
      return failure(503, "service_unavailable");
    }
    if (data && !await auditPatientRecords(client, auth.identity.id, [{
      patientId: consultation.profile_id,
      resource: `consultations:${data.id}`,
    }], "update")) return failure(503, "service_unavailable");
    return data ? NextResponse.json(data) : failure(404, "not_found");
  }

  const messageMatch = route.match(/^messages\/([^/]+)$/i);
  if (messageMatch) {
    if (!UuidSchema.safeParse(messageMatch[1]).success) return failure(400, "invalid_request");
    const parsed = await parseJsonBody(request, AdminMessageEditSchema);
    if (!parsed.success) return failure(400, "invalid_request");
    const { content } = parsed.data;
    const { data: message, error: lookupError } = await client
      .from("messages")
      .select("consultation_id, role")
      .eq("id", messageMatch[1])
      .maybeSingle();
    if (lookupError) {
      logServerError("Admin message update lookup failed", lookupError);
      return failure(503, "service_unavailable");
    }
    if (!message) return failure(404, "not_found");
    const { data: consultation, error: consultationError } = await client
      .from("consultations")
      .select("profile_id, doctor_id")
      .eq("id", message.consultation_id)
      .maybeSingle();
    if (consultationError) {
      logServerError("Admin message consultation lookup failed", consultationError);
      return failure(503, "service_unavailable");
    }
    if (!consultation?.profile_id) return failure(403, "forbidden");
    const allowed = await doctorCanAccessConsultation(client, auth.identity, message.consultation_id);
    if (allowed === null) return failure(503, "service_unavailable");
    if (!allowed || (auth.identity.role === "doctor" && message.role !== "assistant")) {
      return failure(403, "forbidden");
    }
    const { error } = await client
      .from("messages")
      .update({ content })
      .eq("id", messageMatch[1]);
    if (error) {
      logServerError("Admin message update failed", error);
      return failure(503, "service_unavailable");
    }
    if (!await auditPatientRecords(client, auth.identity.id, [{
      patientId: consultation.profile_id,
      resource: `messages:${messageMatch[1]}`,
    }], "update")) return failure(503, "service_unavailable");
    return NextResponse.json({ ok: true });
  }

  const profileMatch = route.match(/^profiles\/([^/]+)$/i);
  if (profileMatch) {
    if (auth.identity.role !== "admin") return failure(403, "forbidden");
    if (!UuidSchema.safeParse(profileMatch[1]).success) return failure(400, "invalid_request");
    const parsed = await parseJsonBody(request, AdminProfileUpdateSchema);
    if (!parsed.success) return failure(400, "invalid_request");
    const update = parsed.data;
    const { error } = await client.from("profiles").update(update).eq("id", profileMatch[1]);
    if (error) {
      logServerError("Admin profile update failed", error);
      return failure(503, "service_unavailable");
    }
    if (!await auditPatientRecords(client, auth.identity.id, [{
      patientId: profileMatch[1],
      resource: "profiles",
    }], "update")) return failure(503, "service_unavailable");
    return NextResponse.json({ ok: true });
  }

  return failure(404, "not_found");
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  const route = path.join("/");
  const originError = rejectCrossOrigin(_request);
  if (originError) return originError;
  if (route === "session") {
    await clearAdminSessionCookie();
    return new NextResponse(null, { status: 204 });
  }

  const auth = await requireIdentity();
  if ("response" in auth) return auth.response;
  const client = createAdminServiceClient();
  if (!client) return failure(503, "service_unavailable");

  const consultationMatch = route.match(/^consultations\/([^/]+)$/i);
  if (consultationMatch) {
    if (auth.identity.role !== "admin") return failure(403, "forbidden");
    if (!UuidSchema.safeParse(consultationMatch[1]).success) return failure(400, "invalid_request");
    const { data: consultation, error: lookupError } = await client
      .from("consultations")
      .select("profile_id")
      .eq("id", consultationMatch[1])
      .maybeSingle();
    if (lookupError) {
      logServerError("Admin consultation delete lookup failed", lookupError);
      return failure(503, "service_unavailable");
    }
    if (!consultation) return failure(404, "not_found");
    if (consultation.profile_id && !await auditPatientRecords(client, auth.identity.id, [{
      patientId: consultation.profile_id,
      resource: `consultations:${consultationMatch[1]}`,
    }], "delete")) return failure(503, "service_unavailable");
    const { error } = await client.from("consultations").delete().eq("id", consultationMatch[1]);
    if (error) {
      logServerError("Admin consultation delete failed", error);
      return failure(503, "service_unavailable");
    }
    return NextResponse.json({ ok: true });
  }

  const profileMatch = route.match(/^profiles\/([^/]+)$/i);
  if (profileMatch) {
    if (auth.identity.role !== "admin") return failure(403, "forbidden");
    if (!UuidSchema.safeParse(profileMatch[1]).success) return failure(400, "invalid_request");
    const { data: profile, error: lookupError } = await client
      .from("profiles")
      .select("role")
      .eq("id", profileMatch[1])
      .maybeSingle();
    if (lookupError) {
      logServerError("Admin profile delete lookup failed", lookupError);
      return failure(503, "service_unavailable");
    }
    if (!profile) return failure(404, "not_found");
    if (profile.role === "admin") return failure(403, "forbidden");

    if (!await auditPatientRecords(client, auth.identity.id, [{
      patientId: profileMatch[1],
      resource: "profiles",
    }], "delete")) return failure(503, "service_unavailable");
    const { error } = await client.from("profiles").delete().eq("id", profileMatch[1]);
    if (error) {
      logServerError("Admin profile delete failed", error);
      return failure(503, "service_unavailable");
    }
    return NextResponse.json({ ok: true });
  }

  return failure(404, "not_found");
}
