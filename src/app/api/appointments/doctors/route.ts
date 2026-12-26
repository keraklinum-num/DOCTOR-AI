import { logServerError } from "@/lib/server-log";
import { NextResponse } from "next/server";
import { createAdminServiceClient } from "@/lib/admin-server";

export async function GET() {
  const client = createAdminServiceClient();
  if (!client) return NextResponse.json({ error: "service_unavailable" }, { status: 503 });

  const { data: doctors, error } = await client
    .from("doctors")
    .select("user_id, full_name, specialty, experience_years, price, bio")
    .eq("status", "verified")
    .not("user_id", "is", null)
    .order("full_name", { ascending: true });
  if (error) {
    logServerError("Verified appointment doctor lookup failed", error);
    return NextResponse.json({ error: "service_unavailable" }, { status: 503 });
  }

  const userIds = [...new Set((doctors || []).flatMap((doctor) => doctor.user_id ? [doctor.user_id] : []))];
  if (!userIds.length) return NextResponse.json([], { headers: { "Cache-Control": "no-store" } });

  const { data: profiles, error: profileError } = await client
    .from("profiles")
    .select("id")
    .in("id", userIds)
    .in("role", ["doctor", "admin"]);
  if (profileError) {
    logServerError("Verified appointment doctor role lookup failed", profileError);
    return NextResponse.json({ error: "service_unavailable" }, { status: 503 });
  }
  const verifiedProfileIds = new Set((profiles || []).map((profile) => profile.id));
  const publicDoctors = (doctors || [])
    .filter((doctor) => doctor.user_id && verifiedProfileIds.has(doctor.user_id))
    .map((doctor) => ({
      id: doctor.user_id,
      full_name: doctor.full_name,
      specialty: doctor.specialty,
      experience_years: doctor.experience_years,
      price: doctor.price,
      bio: doctor.bio,
    }));

  return NextResponse.json(publicDoctors, { headers: { "Cache-Control": "no-store" } });
}
