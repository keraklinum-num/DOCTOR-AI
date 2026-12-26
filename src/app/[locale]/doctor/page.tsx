import { forbidden, unauthorized } from "next/navigation";
import { getAdminIdentity } from "@/lib/admin-server";
import { AdminDashboard } from "../admin/AdminDashboard";

export const dynamic = "force-dynamic";

export default async function DoctorPage() {
  const session = await getAdminIdentity();
  if (session.unavailable) return <AdminDashboard />;
  if (session.forbidden) forbidden();
  if (!session.identity) unauthorized();
  if (!session.identity.isDoctor) forbidden();
  return <AdminDashboard authorized doctorMode />;
}
