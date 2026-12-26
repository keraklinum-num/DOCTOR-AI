import { unauthorized } from "next/navigation";
import { getPatientSession } from "@/lib/patient-server";
import DoctorApplicationForm from "./DoctorApplicationForm";

export const dynamic = "force-dynamic";

export default async function DoctorApplicationPage() {
  const session = await getPatientSession();
  if (session.unavailable) return <DoctorApplicationForm />;
  if (!session.profile) unauthorized();
  return <DoctorApplicationForm />;
}
