"use client";

import React from "react";
import { CalendarClock, CheckCircle2, Clock3, Loader2, Stethoscope } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { MainLayout } from "@/components/layout/MainLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";

type Doctor = {
  id: string;
  full_name: string;
  specialty: string;
  price: number | null;
};

type Slot = { startsAt: string; endsAt: string };
type Appointment = {
  id: string;
  patient_id: string;
  doctor_id: string;
  starts_at: string;
  ends_at: string;
  status: "booked" | "cancelled" | "done";
  doctor: Doctor | null;
  patient?: { first_name: string; last_name: string | null; phone: string } | null;
};

type Role = "patient" | "doctor" | "admin";

function todayInTashkent(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export default function AppointmentsPage() {
  const t = useTranslations("AppointmentsPage");
  const locale = useLocale();
  const [role, setRole] = React.useState<Role | null>(null);
  const [doctors, setDoctors] = React.useState<Doctor[]>([]);
  const [appointments, setAppointments] = React.useState<Appointment[]>([]);
  const [selectedDoctor, setSelectedDoctor] = React.useState("");
  const [selectedDate, setSelectedDate] = React.useState(todayInTashkent);
  const [slots, setSlots] = React.useState<Slot[]>([]);
  const [selectedSlot, setSelectedSlot] = React.useState("");
  const [availabilityKey, setAvailabilityKey] = React.useState("");
  const [serverNow, setServerNow] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  const localizedError = React.useCallback((code: string) => {
    if (code === "appointment_time_taken") return t("timeTaken");
    if (code === "cancellation_deadline_passed") return t("cancellationDeadline");
    if (code === "unauthorized" || code === "consent_required") return t("signInRequired");
    return t("serviceUnavailable");
  }, [t]);

  const loadAppointments = React.useCallback(async () => {
    const response = await fetch("/api/appointments", { cache: "no-store" });
    const result = await response.json() as { role?: Role; appointments?: Appointment[]; serverNow?: string; error?: string };
    if (!response.ok) throw new Error(localizedError(result.error || ""));
    setRole(result.role || null);
    setAppointments(result.appointments || []);
    if (result.serverNow) setServerNow(Date.parse(result.serverNow));
    if (result.role === "patient") {
      const doctorResponse = await fetch("/api/appointments/doctors", { cache: "no-store" });
      if (!doctorResponse.ok) throw new Error(t("serviceUnavailable"));
      const doctorList = await doctorResponse.json() as Doctor[];
      setDoctors(doctorList);
      setSelectedDoctor((current) => current || doctorList[0]?.id || "");
    }
  }, [localizedError, t]);

  React.useEffect(() => {
    let active = true;
    fetch("/api/appointments", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as {
          role?: Role;
          appointments?: Appointment[];
          serverNow?: string;
          error?: string;
        };
        if (!response.ok) throw new Error(localizedError(result.error || ""));
        if (!active) return;
        setRole(result.role || null);
        setAppointments(result.appointments || []);
        if (result.serverNow) setServerNow(Date.parse(result.serverNow));
        if (result.role === "patient") {
          const doctorResponse = await fetch("/api/appointments/doctors", { cache: "no-store" });
          if (!doctorResponse.ok) throw new Error(t("serviceUnavailable"));
          const doctorList = await doctorResponse.json() as Doctor[];
          if (active) {
            setDoctors(doctorList);
            const requestedDoctorId = new URLSearchParams(window.location.search).get("doctorId");
            setSelectedDoctor((current) => current || (
              doctorList.some((doctor) => doctor.id === requestedDoctorId)
                ? requestedDoctorId || ""
                : doctorList[0]?.id || ""
            ));
          }
        }
      })
      .catch((loadError: unknown) => {
        console.error("Appointment page data request failed:");
        if (active) setError(loadError instanceof Error ? loadError.message : t("serviceUnavailable"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [localizedError, t]);

  React.useEffect(() => {
    if (role !== "patient" || !selectedDoctor || !selectedDate) return;
    let active = true;
    fetch(`/api/appointments?doctorId=${encodeURIComponent(selectedDoctor)}&date=${encodeURIComponent(selectedDate)}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        const result = await response.json() as Slot[] | { error?: string };
        if (!response.ok) {
          throw new Error(localizedError(!Array.isArray(result) ? result.error || "" : ""));
        }
        if (active) {
          setSlots(result as Slot[]);
          setAvailabilityKey(`${selectedDoctor}:${selectedDate}`);
          setError("");
        }
      })
      .catch((availabilityError: unknown) => {
        console.error("Appointment availability request failed:");
        if (active) {
          setSlots([]);
          setAvailabilityKey(`${selectedDoctor}:${selectedDate}`);
          setError(availabilityError instanceof Error ? availabilityError.message : t("serviceUnavailable"));
        }
      });
    return () => { active = false; };
  }, [localizedError, role, selectedDate, selectedDoctor, t]);

  React.useEffect(() => {
    const intervalId = window.setInterval(() => setServerNow(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const loadingSlots = role === "patient"
    && Boolean(selectedDoctor)
    && availabilityKey !== `${selectedDoctor}:${selectedDate}`;

  const displayTime = (value: string) => new Intl.DateTimeFormat(
    locale === "ru" ? "ru-RU" : locale === "en" ? "en-US" : "uz-UZ",
    { timeZone: "Asia/Tashkent", dateStyle: "medium", timeStyle: "short" },
  ).format(new Date(value));

  const bookAppointment = async () => {
    if (!selectedDoctor || !selectedSlot || saving || !window.confirm(t("bookingPrompt"))) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doctorId: selectedDoctor, startsAt: selectedSlot, locale }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(localizedError(result.error || ""));
      setSelectedSlot("");
      await loadAppointments();
      const availability = await fetch(`/api/appointments?doctorId=${encodeURIComponent(selectedDoctor)}&date=${encodeURIComponent(selectedDate)}`, { cache: "no-store" });
      if (availability.ok) setSlots(await availability.json() as Slot[]);
    } catch (bookingError) {
      console.error("Appointment booking request failed:");
      setError(bookingError instanceof Error ? bookingError.message : t("serviceUnavailable"));
    } finally {
      setSaving(false);
    }
  };

  const cancelAppointment = async (appointmentId: string) => {
    if (!window.confirm(t("cancelPrompt"))) return;
    setError("");
    try {
      const response = await fetch("/api/appointments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(localizedError(result.error || ""));
      await loadAppointments();
    } catch (cancelError) {
      console.error("Appointment cancellation request failed:");
      setError(cancelError instanceof Error ? cancelError.message : t("serviceUnavailable"));
    }
  };

  const markDone = async (appointmentId: string) => {
    setError("");
    try {
      const response = await fetch("/api/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(localizedError(result.error || ""));
      await loadAppointments();
    } catch (completionError) {
      console.error("Appointment completion request failed:");
      setError(completionError instanceof Error ? completionError.message : t("serviceUnavailable"));
    }
  };

  const upcoming = appointments.filter((appointment) =>
    appointment.status === "booked" && new Date(appointment.starts_at).getTime() > serverNow,
  );
  const past = appointments.filter((appointment) => !upcoming.includes(appointment));
  const statusText = (status: Appointment["status"]) => t(status);

  const appointmentCard = (appointment: Appointment) => {
    const startsAt = new Date(appointment.starts_at).getTime();
    const canCancel = appointment.status === "booked" && startsAt - serverNow >= 2 * 60 * 60_000;
    const canComplete = role === "doctor"
      && appointment.status === "booked"
      && new Date(appointment.ends_at).getTime() <= serverNow;
    return (
      <GlassCard key={appointment.id} className="rounded-2xl border border-cyan-300/15 bg-[#030d18]/80 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="flex items-center gap-2 font-semibold text-white">
              <CalendarClock size={17} className="text-cyan-300" />{displayTime(appointment.starts_at)}
            </p>
            <p className="text-sm text-slate-400">
              {role === "doctor"
                ? `${t("patientDetails")}: ${appointment.patient?.first_name || ""} ${appointment.patient?.last_name || ""} · ${appointment.patient?.phone || ""}`
                : `${t("doctor")}: ${appointment.doctor?.full_name || ""} · ${appointment.doctor?.specialty || ""}`}
            </p>
            <p className="inline-flex items-center gap-1 text-xs text-cyan-200/80">
              <Clock3 size={13} />{statusText(appointment.status)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canCancel && (
              <button type="button" onClick={() => void cancelAppointment(appointment.id)} className="rounded-xl border border-rose-300/25 px-3 py-2 text-sm text-rose-200 transition hover:bg-rose-400/10">
                {t("cancel")}
              </button>
            )}
            {appointment.status === "booked" && role === "patient" && !canCancel && (
              <span className="max-w-56 text-xs text-slate-400">{t("cancelTooLate")}</span>
            )}
            {canComplete && (
              <button type="button" onClick={() => void markDone(appointment.id)} className="inline-flex items-center gap-2 rounded-xl border border-emerald-300/25 px-3 py-2 text-sm text-emerald-200 transition hover:bg-emerald-400/10">
                <CheckCircle2 size={15} />{t("markDone")}
              </button>
            )}
          </div>
        </div>
      </GlassCard>
    );
  };

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-5xl space-y-7">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold text-white">{t("title")}</h1>
          <p className="text-white/50">{t("description")}</p>
        </header>

        {error && <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p>}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="animate-spin" size={18} />{t("loading")}</div>
        ) : role === "patient" ? (
          <GlassCard className="space-y-5 rounded-3xl border border-cyan-300/20 bg-[#030d18]/90 p-5 sm:p-7">
            <div className="flex items-center gap-3">
              <Stethoscope className="text-cyan-300" size={22} />
              <h2 className="text-xl font-bold text-white">{t("chooseDoctor")}</h2>
            </div>
            {doctors.length ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>{t("chooseDoctor")}</span>
                    <select value={selectedDoctor} onChange={(event) => { setSelectedSlot(""); setSelectedDoctor(event.target.value); }} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13] px-4 py-3 text-sm text-white">
                      {doctors.map((doctor) => (
                        <option key={doctor.id} value={doctor.id}>{doctor.full_name} — {doctor.specialty} · {t("verified")}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>{t("chooseDate")}</span>
                    <input type="date" min={todayInTashkent()} value={selectedDate} onChange={(event) => { setSelectedSlot(""); setSelectedDate(event.target.value); }} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13] px-4 py-3 text-sm text-white" />
                  </label>
                </div>
                <div className="space-y-3">
                  <h3 className="font-semibold text-white">{t("availableSlots")}</h3>
                  {loadingSlots ? (
                    <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" />{t("loading")}</p>
                  ) : slots.length ? (
                    <div className="flex flex-wrap gap-2">
                      {slots.map((slot) => (
                        <button key={slot.startsAt} type="button" onClick={() => setSelectedSlot(slot.startsAt)} aria-pressed={selectedSlot === slot.startsAt} className={`rounded-xl border px-4 py-2.5 text-sm transition ${selectedSlot === slot.startsAt ? "border-cyan-300 bg-cyan-300/15 text-cyan-100" : "border-white/10 bg-white/5 text-slate-300 hover:border-cyan-300/40"}`}>
                          {displayTime(slot.startsAt)}
                        </button>
                      ))}
                    </div>
                  ) : <p className="text-sm text-slate-400">{t("noSlots")}</p>}
                </div>
                <PremiumButton type="button" disabled={!selectedSlot || saving || loadingSlots} onClick={() => void bookAppointment()}>
                  {saving ? t("booking") : t("confirmBooking")}
                </PremiumButton>
              </>
            ) : <p className="text-sm text-slate-400">{t("noDoctors")}</p>}
          </GlassCard>
        ) : null}

        {!loading && (
          <>
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-white">{t("upcoming")}</h2>
              {upcoming.length ? upcoming.map(appointmentCard) : <p className="text-sm text-slate-400">{t("noAppointments")}</p>}
            </section>
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-white">{t("past")}</h2>
              {past.length ? past.map(appointmentCard) : <p className="text-sm text-slate-400">{t("noAppointments")}</p>}
            </section>
          </>
        )}
      </div>
    </MainLayout>
  );
}
