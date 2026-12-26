import { logServerError } from "@/lib/server-log";
import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET() {
  if (!supabase) return NextResponse.json({ error: "service_unavailable" }, { status: 503 });

  const { data, error } = await supabase
    .from("verified_doctors")
    .select("id, full_name, specialty, experience_years, price, bio")
    .order("full_name", { ascending: true });
  if (error) {
    logServerError("Verified doctors lookup failed", error);
    return NextResponse.json({ error: "service_unavailable" }, { status: 503 });
  }
  return NextResponse.json(data || [], { headers: { "Cache-Control": "no-store" } });
}
