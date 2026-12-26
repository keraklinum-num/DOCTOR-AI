import { forbidden, redirect, unauthorized } from "next/navigation";
import { AdminDashboard } from "./AdminDashboard";
import { getAdminIdentity } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const session = await getAdminIdentity();

  if (session.unavailable) return <AdminDashboard />;
  if (session.forbidden) forbidden();
  if (!session.identity) unauthorized();
  if (session.identity.role === "doctor") {
    const { locale } = await params;
    redirect(`/${locale}/doctor`);
  }

  return <AdminDashboard authorized />;
}
