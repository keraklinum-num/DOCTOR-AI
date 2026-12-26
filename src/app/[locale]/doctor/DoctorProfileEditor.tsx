"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";

type DoctorProfile = {
  full_name: string;
  specialty: string;
  experience_years: number;
  price: number;
  bio: string | null;
};

export default function DoctorProfileEditor() {
  const t = useTranslations("DoctorPage");
  const [profile, setProfile] = React.useState<DoctorProfile | null>(null);
  const [form, setForm] = React.useState<DoctorProfile | null>(null);
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    fetch("/api/doctor/profile", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(t("serviceUnavailable"));
        const data = await response.json() as DoctorProfile;
        setProfile(data);
        setForm(data);
      })
      .catch((requestError: unknown) => {
        console.error("Doctor cabinet profile request failed:");
        setError(t("serviceUnavailable"));
      })
      .finally(() => setLoading(false));
  }, [t]);

  const update = (key: keyof DoctorProfile, value: string) => {
    setForm((current) => current ? { ...current, [key]: key === "experience_years" || key === "price" ? Number(value) : value } : current);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/doctor/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error(t("serviceUnavailable"));
      const data = await response.json() as DoctorProfile;
      setProfile(data);
      setForm(data);
    } catch (saveError) {
      console.error("Doctor profile update failed:");
      setError(saveError instanceof Error ? saveError.message : t("serviceUnavailable"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassCard className="mb-5 rounded-3xl border border-cyan-300/20 bg-[#030d18]/90 p-5 sm:p-7">
      <div className="mb-4">
        <h2 className="text-xl font-bold text-white">{t("profileTitle")}</h2>
        <p className="mt-1 text-sm text-cyan-200/80">{t("verifiedBadge")}</p>
      </div>
      {loading ? <p className="text-sm text-slate-400">{t("loading")}</p> : form && profile ? (
        <form onSubmit={save} className="space-y-3">
          <input required maxLength={160} value={form.full_name} onChange={(event) => update("full_name", event.target.value)} placeholder={t("fullName")} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
          <input required maxLength={120} value={form.specialty} onChange={(event) => update("specialty", event.target.value)} placeholder={t("specialty")} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
          <div className="grid gap-3 sm:grid-cols-2">
            <input required type="number" min="0" max="80" step="1" value={form.experience_years} onChange={(event) => update("experience_years", event.target.value)} placeholder={t("experienceYears")} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
            <input required type="number" min="0" step="0.01" value={form.price} onChange={(event) => update("price", event.target.value)} placeholder={t("price")} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
          </div>
          <textarea maxLength={2000} value={form.bio || ""} onChange={(event) => update("bio", event.target.value)} placeholder={t("bio")} rows={3} className="w-full resize-y rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <PremiumButton type="submit" disabled={saving} className="w-full sm:w-auto">
            {saving ? t("saving") : t("saveProfile")}
          </PremiumButton>
        </form>
      ) : <p role="alert" className="text-sm text-rose-300">{error || t("serviceUnavailable")}</p>}
    </GlassCard>
  );
}
