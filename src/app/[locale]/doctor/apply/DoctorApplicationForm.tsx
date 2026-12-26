"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { MainLayout } from "@/components/layout/MainLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";
import { supabase } from "@/lib/supabase";

const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const maxFileSize = 10 * 1024 * 1024;

export default function DoctorApplicationForm() {
  const t = useTranslations("DoctorPage");
  const [fullName, setFullName] = React.useState("");
  const [specialty, setSpecialty] = React.useState("");
  const [experienceYears, setExperienceYears] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [bio, setBio] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = React.useState("");
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    fetch("/api/doctor/application", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(t("serviceUnavailable"));
        const application = await response.json();
        if (application) {
          setStatus(application.status);
          setRejectionReason(application.rejection_reason || "");
          setFullName("");
          setSpecialty(application.specialty || "");
          setExperienceYears(String(application.experience_years ?? ""));
          setPrice(String(application.price ?? ""));
          setBio(application.bio || "");
        }
      })
      .catch((requestError: unknown) => {
        console.error("Doctor application status request failed:");
        setError(t("serviceUnavailable"));
      });
  }, [t]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    if (!file || !allowedTypes.has(file.type) || file.size < 1 || file.size > maxFileSize) {
      setError(t("invalidFile"));
      return;
    }
    if (!supabase) {
      setError(t("serviceUnavailable"));
      return;
    }

    setLoading(true);
    setError("");
    try {
      const uploadResponse = await fetch("/api/doctor/application", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upload-url",
          mimeType: file.type,
          sizeBytes: file.size,
        }),
      });
      if (!uploadResponse.ok) throw new Error(t("serviceUnavailable"));
      const upload = await uploadResponse.json() as { path: string; token: string };
      const { error: uploadError } = await supabase.storage
        .from("doctor-licenses")
        .uploadToSignedUrl(upload.path, upload.token, file, {
          contentType: file.type,
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const response = await fetch("/api/doctor/application", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          fullName,
          specialty,
          experienceYears: Number(experienceYears),
          price: Number(price),
          bio,
          licensePath: upload.path,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error === "application_exists" ? t("applicationExists") : t("serviceUnavailable"));
      setStatus(result.status);
    } catch (submitError) {
      console.error("Doctor application submission failed:");
      setError(submitError instanceof Error ? submitError.message : t("serviceUnavailable"));
    } finally {
      setLoading(false);
    }
  };

  const statusLabel = status === "pending" ? t("status_pending")
    : status === "verified" ? t("status_verified")
      : status === "rejected" ? t("status_rejected")
        : status === "blocked" ? t("status_blocked") : "";

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-2xl pb-6">
        <GlassCard className="space-y-5 rounded-3xl border border-cyan-300/20 bg-[#030d18]/90 p-5 sm:p-8">
          <div>
            <h1 className="text-2xl font-black text-white">{t("applicationTitle")}</h1>
            <p className="mt-2 text-sm text-slate-400">{t("applicationDescription")}</p>
          </div>
          {status ? (
            <div className="rounded-2xl border border-cyan-300/20 bg-cyan-300/5 p-4 text-sm text-cyan-100">
              {t("applicationStatus", { status: statusLabel })}
              {rejectionReason && <p className="mt-2 text-rose-200">{t("rejectionReason")}: {rejectionReason}</p>}
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <input required maxLength={160} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder={t("fullName")} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
              <input required maxLength={120} value={specialty} onChange={(event) => setSpecialty(event.target.value)} placeholder={t("specialty")} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
              <div className="grid gap-3 sm:grid-cols-2">
                <input required type="number" min="0" max="80" step="1" value={experienceYears} onChange={(event) => setExperienceYears(event.target.value)} placeholder={t("experienceYears")} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
                <input required type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} placeholder={t("price")} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
              </div>
              <textarea maxLength={2000} value={bio} onChange={(event) => setBio(event.target.value)} placeholder={t("bio")} rows={4} className="w-full resize-y rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/60" />
              <label className="block space-y-2 text-sm text-slate-300">
                <span>{t("licenseFile")}</span>
                <input required type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setFile(event.target.files?.[0] || null)} className="block w-full text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-300/10 file:px-3 file:py-2 file:text-cyan-100" />
                <span className="block text-xs text-slate-500">{t("licenseLimits")}</span>
              </label>
              {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
              <PremiumButton type="submit" disabled={loading} className="w-full">
                {loading ? t("submitting") : t("submitApplication")}
              </PremiumButton>
            </form>
          )}
        </GlassCard>
      </div>
    </MainLayout>
  );
}
