"use client";

import React from "react";
import { CalendarClock, CheckCircle2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";

type DoctorAppointment = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: "booked" | "cancelled" | "done";
  patient: { first_name: string; last_name: string | null; phone: string } | null;
};

export default function DoctorAppointmentList() {
  const t = useTranslations("AppointmentsPage");
  const locale = useLocale();
  const [appointments, setAppointments] = React.useState<DoctorAppointment[]>([]);
  const [serverNow, setServerNow] = React.useState(0);
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    const response = await fetch("/api/appointments", { cache: "no-store" });
    const result = await response.json() as { appointments?: DoctorAppointment[]; serverNow?: string; error?: string };
    if (!response.ok) throw new Error(t("serviceUnavailable"));
    setAppointments(result.appointments || []);
    if (result.serverNow) setServerNow(Date.parse(result.serverNow));
  }, [t]);

  React.useEffect(() => {
    let active = true;
    fetch("/api/appointments", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { appointments?: DoctorAppointment[]; serverNow?: string };
        if (!response.ok) throw new Error(t("serviceUnavailable"));
        if (!active) return;
        setAppointments(result.appointments || []);
        if (result.serverNow) setServerNow(Date.parse(result.serverNow));
      })
      .catch((loadError: unknown) => {
        console.error("Doctor appointment list request failed:");
        if (active) setError(loadError instanceof Error ? loadError.message : t("serviceUnavailable"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t]);

  React.useEffect(() => {
    const intervalId = window.setInterval(() => setServerNow(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const complete = async (id: string) => {
    setError("");
    try {
      const response = await fetch("/api/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId: id }),
      });
      if (!response.ok) throw new Error(t("serviceUnavailable"));
      await load();
    } catch (completionError) {
      console.error("Doctor appointment completion failed:");
      setError(completionError instanceof Error ? completionError.message : t("serviceUnavailable"));
    }
  };

  const formatTime = (value: string) => new Intl.DateTimeFormat(
    locale === "ru" ? "ru-RU" : locale === "en" ? "en-US" : "uz-UZ",
    { timeZone: "Asia/Tashkent", dateStyle: "medium", timeStyle: "short" },
  ).format(new Date(value));
  const upcoming = appointments.filter((item) => item.status === "booked" && new Date(item.starts_at).getTime() > serverNow);
  const past = appointments.filter((item) => !upcoming.includes(item));
  const renderList = (items: DoctorAppointment[]) => items.length ? items.map((item) => (
    <GlassCard key={item.id} className="rounded-2xl border border-cyan-300/15 bg-[#030d18]/80 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-2 font-semibold text-white"><CalendarClock size={16} className="text-cyan-300" />{formatTime(item.starts_at)}</p>
          <p className="mt-1 text-sm text-slate-400">{t("patientDetails")}: {item.patient?.first_name || ""} {item.patient?.last_name || ""} · {item.patient?.phone || ""}</p>
          <p className="mt-1 text-xs text-cyan-200/80">{t(item.status)}</p>
        </div>
        {item.status === "booked" && new Date(item.ends_at).getTime() <= serverNow && (
          <PremiumButton type="button" onClick={() => void complete(item.id)}>
            <CheckCircle2 size={15} className="mr-2" />{t("markDone")}
          </PremiumButton>
        )}
      </div>
    </GlassCard>
  )) : <p className="text-sm text-slate-400">{t("noAppointments")}</p>;

  return (
    <GlassCard className="mb-5 space-y-5 rounded-3xl border border-cyan-300/20 bg-[#030d18]/90 p-5 sm:p-7">
      {loading ? <p className="text-sm text-slate-400">{t("loading")}</p> : (
        <>
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-white">{t("upcoming")}</h2>
            {renderList(upcoming)}
          </section>
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-white">{t("past")}</h2>
            {renderList(past)}
          </section>
        </>
      )}
    </GlassCard>
  );
}
