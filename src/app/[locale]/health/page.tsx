"use client";

import React from "react";
import { Activity, Calendar, ChevronRight, FileText, Pill, Upload, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { MainLayout } from "@/components/layout/MainLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";
import { Link, useRouter } from "@/i18n/routing";
import { features } from "@/lib/features";
import { getMedicalDocumentUrl, listMedicalDocuments, uploadMedicalDocument } from "@/lib/medical-documents";

type HealthProfile = {
  blood_type: string | null;
  allergies: string | null;
};

type MedicalDocument = {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: "pending" | "uploaded";
  created_at: string;
};

export default function HealthHub() {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("HealthPage");
  const common = useTranslations("Common");
  const [profile, setProfile] = React.useState<HealthProfile | null>(null);
  const [documents, setDocuments] = React.useState<MedicalDocument[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [documentError, setDocumentError] = React.useState("");
  const fileInput = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    let active = true;
    const profileRequest = fetch("/api/patient/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          if (response.status === 401) return null;
          throw new Error(t("serviceUnavailable"));
        }
        return await response.json() as HealthProfile;
      })
      .then((result) => { if (active) setProfile(result); })
      .catch((requestError: unknown) => {
        console.error("Health profile request failed:");
        if (active) setError(t("serviceUnavailable"));
      });
    const documentsRequest = listMedicalDocuments()
      .then((result) => {
        if (active) setDocuments(result.filter((document) => document.status === "uploaded"));
      })
      .catch((requestError: unknown) => {
        console.error("Medical record list request failed:");
        if (active) setDocumentError(requestError instanceof Error && requestError.message === "unauthorized"
          ? t("signInRequired")
          : t("serviceUnavailable"));
      });
    Promise.all([profileRequest, documentsRequest]).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [t]);

  const upload = async (file?: File) => {
    if (!file || uploading) return;
    setUploading(true);
    setDocumentError("");
    try {
      await uploadMedicalDocument(file);
      const updatedDocuments = await listMedicalDocuments();
      setDocuments(updatedDocuments.filter((document) => document.status === "uploaded"));
    } catch (uploadError) {
      console.error("Medical document upload failed:");
      setDocumentError(uploadError instanceof Error && uploadError.message === "invalid_document"
        ? t("invalidDocument")
        : uploadError instanceof Error && uploadError.message === "unauthorized"
          ? t("signInRequired")
          : t("serviceUnavailable"));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const openDocument = async (documentId: string) => {
    const newWindow = window.open("about:blank", "_blank");
    try {
      const url = await getMedicalDocumentUrl(documentId);
      if (newWindow) newWindow.location.href = url;
      else window.location.assign(url);
    } catch {
      newWindow?.close();
      console.error("Medical document open failed:");
      setDocumentError(t("serviceUnavailable"));
    }
  };

  const dateText = (value: string) => new Intl.DateTimeFormat(
    locale === "ru" ? "ru-RU" : locale === "en" ? "en-US" : "uz-UZ",
    { dateStyle: "medium", timeZone: "Asia/Tashkent" },
  ).format(new Date(value));

  const modules = [
    ...(features.telemedicine ? [{
      id: "tele",
      title: t("telemedicine"),
      desc: t("teleDesc"),
      icon: Video,
      color: "text-primary",
      bgColor: "bg-primary/10",
    }] : []),
    {
      id: "records",
      title: t("medicalRecords"),
      desc: t("recordsDesc"),
      icon: FileText,
      color: "text-accent",
      bgColor: "bg-accent/10",
    },
    {
      id: "appointments",
      title: t("appointments"),
      desc: t("appointmentsDesc"),
      icon: Calendar,
      color: "text-secondary",
      bgColor: "bg-secondary/10",
    },
    ...(features.pharmacyLocator && features.map ? [{
      id: "pharmacy",
      title: t("pharmacyLocator"),
      desc: t("pharmacyDesc"),
      icon: Pill,
      color: "text-emerald-400",
      bgColor: "bg-emerald-400/10",
    }] : []),
  ];

  const activateModule = (id: string) => {
    if (id === "appointments") router.push("/appointments");
    else if (id === "records") document.getElementById("medical-records")?.scrollIntoView({ behavior: "smooth" });
    else if (id === "tele") window.dispatchEvent(new Event("open-ai-assistant"));
    else if (id === "pharmacy" && features.map) router.push("/map");
  };

  return (
    <MainLayout>
      <div className="space-y-8">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="text-white/50">{t("subtitle")}</p>
        </header>
        <p role="note" className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {common("emergency")}
        </p>

        <GlassCard variant="blue" className="p-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10"><Activity size={80} /></div>
          <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-primary to-secondary p-1">
                <div className="flex h-full w-full items-center justify-center rounded-full bg-background text-lg font-bold">
                  {loading ? "…" : profile?.blood_type === "unknown" ? "?" : profile?.blood_type || "—"}
                </div>
              </div>
              <div>
                <h2 className="text-xl font-bold">{t("healthPassport")}</h2>
                <p className="mt-1 text-sm text-white/60">{t("bloodType")}: {profile?.blood_type === "unknown" ? t("unknown") : profile?.blood_type || t("notEntered")}</p>
                <p className="text-sm text-white/60">{t("allergies")}: {profile?.allergies || t("notEntered")}</p>
                {error && <p role="alert" className="mt-1 text-xs text-rose-300">{error}</p>}
              </div>
            </div>
            <Link href="/profile" className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white transition hover:bg-white/10">
              {t("editHealthData")}
            </Link>
          </div>
        </GlassCard>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {modules.map((mod) => (
            <button key={mod.id} type="button" onClick={() => activateModule(mod.id)} className="w-full text-left">
              <GlassCard hover className="group flex items-center gap-4 border-white/5 p-5">
                <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${mod.bgColor} ${mod.color}`}>
                  <mod.icon size={28} />
                </div>
                <div className="flex-grow">
                  <h3 className="text-lg font-bold">{mod.title}</h3>
                  <p className="text-sm text-white/50">{mod.desc}</p>
                </div>
                <ChevronRight className="text-white/30 transition-colors group-hover:text-primary" />
              </GlassCard>
            </button>
          ))}
        </div>

        <section id="medical-records" className="space-y-4 scroll-mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <FileText size={18} className="text-accent" />{t("recentRecords")}
            </h2>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              className="hidden"
              onChange={(event) => void upload(event.target.files?.[0])}
            />
            <PremiumButton type="button" size="sm" disabled={uploading} onClick={() => fileInput.current?.click()}>
              <Upload size={15} className="mr-2" />{uploading ? t("uploading") : t("addNew")}
            </PremiumButton>
          </div>
          {documentError && <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{documentError}</p>}
          {loading ? <p className="text-sm text-white/50">{t("loading")}</p> : documents.length ? (
            <div className="space-y-3">
              {documents.map((record) => (
                <button key={record.id} type="button" onClick={() => void openDocument(record.id)} className="flex w-full items-center gap-4 rounded-xl border border-white/5 bg-white/[0.03] p-3 text-left transition hover:border-white/15">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/5 text-[10px] font-bold text-white/50">
                    {record.mime_type === "application/pdf" ? "PDF" : "IMG"}
                  </div>
                  <div className="min-w-0 flex-grow">
                    <h3 className="truncate text-sm font-medium">{record.file_name}</h3>
                    <p className="text-xs text-white/40">{dateText(record.created_at)}</p>
                  </div>
                  <span className="text-xs text-primary">{t("openDocument")}</span>
                </button>
              ))}
            </div>
          ) : (
            <GlassCard className="border-white/5 p-5 text-sm text-white/55">
              {t("emptyRecords")}
            </GlassCard>
          )}
        </section>
      </div>
    </MainLayout>
  );
}
