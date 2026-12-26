import { logServerError } from "@/lib/server-log";
import { NextRequest, NextResponse } from "next/server";
import { createAdminServiceClient, getAdminIdentity } from "@/lib/admin-server";
import { DoctorProfileUpdateSchema } from "@/lib/api-schemas";
import { parseJsonBody } from "@/lib/api-validation";

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function rejectCrossOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get("origin");
  return !origin || origin !== request.nextUrl.origin ? failure(403, "forbidden") : null;
}

async function getDoctor() {
  const auth = await getAdminIdentity();
  if (auth.unavailable) return { error: failure(503, "service_unavailable") } as const;
  if (!auth.identity) return { error: failure(auth.forbidden ? 403 : 401, auth.forbidden ? "forbidden" : "unauthorized") } as const;
  if (!auth.identity.isDoctor) return { error: failure(403, "forbidden") } as const;
  const client = createAdminServiceClient();
  if (!client) return { error: failure(503, "service_unavailable") } as const;
  return { client, identity: auth.identity } as const;
}

export async function GET() {
  const auth = await getDoctor();
  if ("error" in auth) return auth.error;
  const { data, error } = await auth.client
    .from("doctors")
    .select("id, full_name, specialty, experience_years, price, bio, status")
    .eq("user_id", auth.identity.id)
    .eq("status", "verified")
    .maybeSingle();
  if (error) {
    logServerError("Doctor profile lookup failed", error);
    return failure(503, "service_unavailable");
  }
  return data ? NextResponse.json(data) : failure(403, "forbidden");
}

export async function PATCH(request: NextRequest) {
  const originError = rejectCrossOrigin(request);
  if (originError) return originError;
  const auth = await getDoctor();
  if ("error" in auth) return auth.error;

  const parsed = await parseJsonBody(request, DoctorProfileUpdateSchema);
  if (!parsed.success) return failure(400, "invalid_request");
  const { full_name, specialty, experience_years, price, bio } = parsed.data;

  const { data, error } = await auth.client
    .from("doctors")
    .update({
      full_name,
      specialty,
      experience_years,
      price,
      bio: bio || null,
    })
    .eq("user_id", auth.identity.id)
    .eq("status", "verified")
    .select("id, full_name, specialty, experience_years, price, bio, status")
    .maybeSingle();
  if (error) {
    logServerError("Doctor profile update failed", error);
    return failure(503, "service_unavailable");
  }
  return data ? NextResponse.json(data) : failure(403, "forbidden");
}
