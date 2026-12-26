"use client";

import React from "react";
import { BadgeCheck, CalendarDays, Loader2, Stethoscope } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { MainLayout } from "@/components/layout/MainLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";

type Doctor = {
  id: string;
  full_name: string;
  specialty: string;
  experience_years: number | null;
  price: number | null;
  bio: string | null;
};

export default function DoctorsPage() {
  const t = useTranslations("DoctorsPage");
  const locale = useLocale();
  const router = useRouter();
  const [doctors, setDoctors] = React.useState<Doctor[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let active = true;
    fetch("/api/appointments/doctors", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as Doctor[] | { error?: string };
        if (!response.ok || !Array.isArray(result)) throw new Error(t("serviceUnavailable"));
        if (active) setDoctors(result);
      })
      .catch((requestError: unknown) => {
        console.error("Verified doctor directory request failed:");
        if (active) setError(t("serviceUnavailable"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t]);

  const formatPrice = (price: number | null) => price === null
    ? t("priceNotSet")
    : new Intl.NumberFormat(locale === "ru" ? "ru-RU" : locale === "en" ? "en-US" : "uz-UZ", {
      style: "currency",
      currency: "UZS",
      maximumFractionDigits: 0,
    }).format(price);

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <header className="space-y-2">
          <h1 className="flex items-center gap-3 text-3xl font-bold text-white">
            <Stethoscope className="text-cyan-300" size={28} />{t("title")}
          </h1>
          <p className="text-white/50">{t("description")}</p>
        </header>

        {error && <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p>}
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={18} className="animate-spin" />{t("loading")}</p>
        ) : doctors.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {doctors.map((doctor) => (
              <GlassCard key={doctor.id} className="flex h-full flex-col rounded-3xl border border-cyan-300/15 bg-[#030d18]/90 p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-white">{doctor.full_name}</h2>
                    <p className="mt-1 text-sm text-cyan-100/70">{doctor.specialty}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-1 text-xs text-emerald-200">
                    <BadgeCheck size={14} />{t("verified")}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300/70">
                  <span>{t("experience")}: {doctor.experience_years ?? "—"} {t("years")}</span>
                  <span>{t("price")}: {formatPrice(doctor.price)}</span>
                </div>
                {doctor.bio && <p className="mt-4 text-sm leading-relaxed text-slate-300/60">{doctor.bio}</p>}
                <PremiumButton
                  type="button"
                  className="mt-5 w-full sm:w-auto"
                  onClick={() => router.push(`/appointments?doctorId=${encodeURIComponent(doctor.id)}`)}
                >
                  <CalendarDays size={16} className="mr-2" />{t("bookAppointment")}
                </PremiumButton>
              </GlassCard>
            ))}
          </div>
        ) : (
          <GlassCard className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 text-center">
            <p className="text-slate-300/70">{t("noDoctors")}</p>
          </GlassCard>
        )}
      </div>
    </MainLayout>
  );
}
