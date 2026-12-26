"use client";
import React, { useState, useEffect, useCallback } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";
import { 
  Users, 
  MessageCircle,
  Send,
  ArrowLeft,
  Clock,
  Loader2,
  Lock,
  MoreHorizontal,
  Activity,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  type LucideIcon
} from "lucide-react";
import { useTranslations } from "next-intl";
import { AdminApiError, adminRequest } from "@/lib/admin-client";
import { Link } from "@/i18n/routing";
import DoctorProfileEditor from "../doctor/DoctorProfileEditor";
import DoctorScheduleEditor from "../doctor/DoctorScheduleEditor";
import DoctorAppointmentList from "../doctor/DoctorAppointmentList";

interface Consultation {
  id: string;
  user_phone: string;
  symptoms: { reason?: string } | null;
  summary: string;
  status: string;
  created_at: string;
  profile?: {
    first_name: string;
    last_name: string;
  };
}

interface AdminProfile {
  id: string;
  phone: string | null;
  first_name: string | null;
  last_name: string | null;
  age: number | null;
  gender: string | null;
  concerns: string | null;
  telegram_id: number | null;
  created_at: string;
  login: string | null;
  avatar_url: string | null;
  is_doctor_mode: boolean;
  role: "patient" | "doctor" | "admin";
}

interface AdminMessage {
  id: string;
  consultation_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

interface ProfileEditForm {
  first_name?: string;
  last_name?: string;
  phone?: string;
  age?: string | null;
  gender?: string;
  login?: string;
  concerns?: string;
  avatar_url?: string | null;
  is_doctor_mode?: boolean;
  updated_at?: string;
}

interface DoctorApplication {
  id: string;
  full_name: string;
  specialty: string;
  experience_years: number | null;
  price: number | null;
  bio: string | null;
  status: "pending" | "verified" | "rejected" | "blocked";
  rejection_reason: string | null;
  has_license: boolean;
  created_at: string;
  applicant: { first_name: string | null; last_name: string | null; phone: string | null } | null;
}

export function AdminDashboard({ authorized = false, doctorMode = false }: { authorized?: boolean; doctorMode?: boolean }) {
  const t = useTranslations("AdminPage");
  const [isAuthenticated, setIsAuthenticated] = useState(authorized);
  const [usernameInput, setUsernameInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState("");

  const [activeTab, setActiveTab] = useState<"consultations" | "users" | "doctors">("consultations");
  const [accessRole, setAccessRole] = useState<"admin" | "doctor" | null>(null);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [profiles, setProfiles] = useState<AdminProfile[]>([]);
  const [doctorApplications, setDoctorApplications] = useState<DoctorApplication[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [editingProfile, setEditingProfile] = React.useState<AdminProfile | null>(null);
  const [editForm, setEditForm] = React.useState<ProfileEditForm>({});
  const [selectedConsultation, setSelectedConsultation] = useState<Consultation | null>(null);
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [replyText, setReplyText] = useState("");
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [sending, setSending] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [editingMessageText, setEditingMessageText] = useState("");
  const [editingMessageSaving, setEditingMessageSaving] = useState(false);

  const fetchConsultations = useCallback(async () => {
    try {
      const data = await adminRequest<Consultation[]>(
        doctorMode ? "consultations?doctorView=true" : "consultations",
      );
      setConsultations(data);
      setServiceUnavailable(false);
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 503) setServiceUnavailable(true);
      if (error instanceof AdminApiError && (error.status === 401 || error.status === 403)) setIsAuthenticated(false);
      const errorDetails = error instanceof AdminApiError
        ? `HTTP ${error.status}: ${error.code}`
        : error instanceof Error
          ? `${error.name}: ${error.message || "no message"}`
          : `Unexpected rejection (${typeof error}): ${JSON.stringify(error) ?? String(error)}`;
      console.error(`Admin consultations request failed: ${errorDetails}`);
    } finally {
      setLoading(false);
    }
  }, [doctorMode]);

  const fetchProfiles = useCallback(async () => {
    if (doctorMode) return;
    try {
      const data = await adminRequest<AdminProfile[]>("profiles");
      setProfiles(data);
      setServiceUnavailable(false);
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 503) setServiceUnavailable(true);
      if (error instanceof AdminApiError && (error.status === 401 || error.status === 403)) setIsAuthenticated(false);
      console.error("Admin profiles request failed:");
    } finally {
      setLoadingProfiles(false);
    }
  }, [doctorMode]);

  const fetchDoctorApplications = useCallback(async () => {
    if (doctorMode) return;
    try {
      const data = await adminRequest<DoctorApplication[]>("doctors");
      setDoctorApplications(data);
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 503) setServiceUnavailable(true);
      if (error instanceof AdminApiError && (error.status === 401 || error.status === 403)) setIsAuthenticated(false);
      console.error("Admin doctor applications request failed:");
    } finally {
      setLoadingDoctors(false);
    }
  }, [doctorMode]);

  const fetchMessages = useCallback(async (consultationId: string) => {
    try {
      const data = await adminRequest<AdminMessage[]>(`consultations/${consultationId}/messages`);
      setMessages(data);
    } catch (error) {
      if (error instanceof AdminApiError && (error.status === 401 || error.status === 403)) setIsAuthenticated(false);
      console.error("Admin messages request failed:");
    }
  }, []);

  useEffect(() => {
    adminRequest<{ role: "admin" | "doctor"; isDoctor: boolean }>("session")
      .then(({ role }) => {
        setAccessRole(role);
        setIsAuthenticated(true);
      })
      .catch((error: unknown) => {
        if (error instanceof AdminApiError && error.status === 503) {
          setServiceUnavailable(true);
        }
        setLoading(false);
        setLoadingProfiles(false);
      });
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;

    let active = true;
    const refresh = () => {
      if (!active) return;
      void fetchConsultations();
      if (!doctorMode) {
        void fetchProfiles();
        if (accessRole === "admin") void fetchDoctorApplications();
      }
    };
    const initialRefresh = window.setTimeout(refresh, 0);
    const refreshInterval = window.setInterval(() => {
      if (active) {
        void fetchConsultations();
        if (!doctorMode) {
          void fetchProfiles();
          if (accessRole === "admin") void fetchDoctorApplications();
        }
      }
    }, 30000);
    return () => {
      active = false;
      window.clearTimeout(initialRefresh);
      window.clearInterval(refreshInterval);
    };
  }, [accessRole, doctorMode, fetchConsultations, fetchDoctorApplications, fetchProfiles, isAuthenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    const username = usernameInput.trim();
    const password = passwordInput;

    if (!username || !password) {
      setLoginError(t("invalidCredentials"));
      return;
    }

    setLoginLoading(true);
    setLoginError("");
    setServiceUnavailable(false);
    try {
      const session = await adminRequest<{ role: "admin" | "doctor"; isDoctor: boolean }>("login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      setAccessRole(session.role);
      setLoading(true);
      setLoadingProfiles(true);
      setIsAuthenticated(true);
      setPasswordInput("");
      window.dispatchEvent(new Event("admin-auth-changed"));
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 429) {
        setLoginError(t("rateLimited"));
      } else if (error instanceof AdminApiError && error.status === 503) {
        setServiceUnavailable(true);
        setLoginError(t("serviceUnavailable"));
      } else {
        setLoginError(t("invalidCredentials"));
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const selectedConsultationId = selectedConsultation?.id;
  useEffect(() => {
    if (isAuthenticated && selectedConsultationId) {
      let active = true;
      const request = window.setTimeout(() => {
        if (active) void fetchMessages(selectedConsultationId);
      }, 0);
      const refreshMessages = window.setInterval(() => {
        if (active) void fetchMessages(selectedConsultationId);
      }, 5000);
      return () => {
        active = false;
        window.clearTimeout(request);
        window.clearInterval(refreshMessages);
      };
    }
  }, [fetchMessages, isAuthenticated, selectedConsultationId]);

  const handleSelectConsultation = (consultation: Consultation) => {
    setSelectedConsultation(consultation);
  };

  const handleSendReply = async () => {
    if (!replyText.trim() || !selectedConsultation) return;
    
    setSending(true);
    try {
      const data = await adminRequest<AdminMessage>("messages", {
        method: "POST",
        body: JSON.stringify({
          consultation_id: selectedConsultation.id,
          content: replyText,
        }),
      });
      setReplyText("");
      setMessages((previous) => previous.some((message) => message.id === data.id)
        ? previous
        : [...previous, data]);
    } catch {
      console.error("Error sending reply:");
      alert(t("serviceUnavailable"));
    } finally {
      setSending(false);
    }
  };

  const handleDeleteConsultation = async () => {
    if (!selectedConsultation) return;
    try {
      await adminRequest(`consultations/${selectedConsultation.id}`, { method: "DELETE" });
    } catch (error) {
      console.error("Admin consultation delete failed:");
      alert(t("serviceUnavailable"));
      return;
    }

    setConsultations((prev) => prev.filter((item) => item.id !== selectedConsultation.id));
    setSelectedConsultation(null);
    setMessages([]);
    setChatMenuOpen(false);
  };

  const isChatClosed = selectedConsultation?.status === 'reviewed';

  const handleBroadcastToAllPatients = async () => {
    if (!selectedConsultation) return;
    if (!window.confirm('Ushbu murojaatni barcha bemorlarga qo‘shmoqchimisiz?')) return;

    try {
      await adminRequest("broadcast", {
        method: "POST",
        body: JSON.stringify({ consultation_id: selectedConsultation.id }),
      });
    } catch (error) {
      console.error("Admin broadcast failed:");
      alert(t("serviceUnavailable"));
      return;
    }

    await fetchConsultations();
    setChatMenuOpen(false);
    alert('Murojaat barcha bemorlarga qo‘shildi.');
  };

  const reviewDoctor = async (application: DoctorApplication, status: "verified" | "rejected" | "blocked") => {
    let reason: string | undefined;
    if (status === "rejected") {
      const input = window.prompt(t("doctorRejectionPrompt"));
      if (input === null) return;
      reason = input.trim();
      if (!reason) {
        alert(t("doctorRejectionRequired"));
        return;
      }
    } else if (status === "blocked" && !window.confirm(t("doctorBlockConfirm"))) {
      return;
    }

    try {
      await adminRequest(`doctors/${application.id}/status`, {
        method: "POST",
        body: JSON.stringify({ status, reason }),
      });
      await fetchDoctorApplications();
    } catch (error) {
      console.error("Doctor application review failed:");
      alert(t("serviceUnavailable"));
    }
  };

  const openDoctorLicense = async (application: DoctorApplication) => {
    const newWindow = window.open("about:blank", "_blank");
    try {
      const result = await adminRequest<{ url: string }>(`doctors/${application.id}/license`);
      if (newWindow) newWindow.location.href = result.url;
      else window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      newWindow?.close();
      console.error("Doctor license view failed:");
      alert(t("serviceUnavailable"));
    }
  };

  if (!isAuthenticated) {
    return (
      <MainLayout>
        <div className="flex min-h-[70vh] w-full items-center justify-center py-4">
          <div className="w-full max-w-5xl">
            <Link
              href="/profile"
              className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-[#061522]/80 px-4 py-2 text-xs font-bold text-cyan-100/80 transition hover:border-cyan-300/50 hover:bg-cyan-300/10 hover:text-white"
            >
              <ArrowLeft size={15} />
              Ortga qaytish
            </Link>
            <div className="grid w-full overflow-hidden rounded-[30px] border border-cyan-300/20 bg-[linear-gradient(135deg,rgba(0,212,255,0.06),rgba(3,12,23,0.97)_44%,rgba(217,70,239,0.05))] shadow-[0_0_60px_rgba(0,212,255,0.1)] md:grid-cols-[1.05fr_0.95fr]">
              <section className="relative isolate flex min-h-[250px] flex-col justify-between overflow-hidden border-b border-cyan-300/15 p-6 sm:p-9 md:min-h-[590px] md:border-b-0 md:border-r">
              <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan-300/10 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-fuchsia-400/10 blur-3xl" />
              <div className="pointer-events-none absolute right-8 top-1/2 hidden h-64 w-64 -translate-y-1/2 rounded-full border border-dashed border-cyan-300/10 md:block" />
              <div className="relative z-10">
                <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/[0.06] px-3 py-2 text-[9px] font-bold uppercase tracking-[0.2em] text-cyan-100/80">
                  <Activity size={14} className="text-cyan-300" />
                  Urolog Doctor · Control Center
                </div>
                <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-200/30 bg-cyan-300/10 text-cyan-200 shadow-[0_0_32px_rgba(0,212,255,0.18)] sm:h-16 sm:w-16">
                  <ShieldCheck size={30} />
                </div>
                <h1 className="text-3xl font-black uppercase italic tracking-tight text-white sm:text-4xl">
                  Admin <span className="bg-gradient-to-r from-cyan-200 to-fuchsia-300 bg-clip-text text-transparent">Panel</span>
                </h1>
                <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300/75 sm:text-base">
                  Bemorlar murojaatlari va konsultatsiyalarni yagona boshqaruv markazidan kuzating.
                </p>
                <div className="mt-7 grid gap-3 sm:grid-cols-2 md:grid-cols-1">
                  <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                    <MessageCircle size={18} className="shrink-0 text-cyan-300" />
                    <span className="text-xs font-semibold text-slate-200">Konsultatsiyalarni boshqarish</span>
                  </div>
                  <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                    <Users size={18} className="shrink-0 text-fuchsia-300" />
                    <span className="text-xs font-semibold text-slate-200">Bemorlar faoliyatini kuzatish</span>
                  </div>
                </div>
              </div>
              <div className="relative z-10 mt-6 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                <Lock size={13} className="text-emerald-300" />
                Ruxsat berilgan administratorlar uchun
              </div>
            </section>

            <div className="relative flex items-center p-4 sm:p-8 md:p-10">
              <GlassCard style={{ borderColor: "rgba(0, 212, 255, 0.12)" }} className="relative w-full overflow-hidden rounded-[24px] border bg-[radial-gradient(ellipse_at_100%_0%,rgba(0,212,255,0.1),transparent_45%),rgba(3,12,23,0.72)] p-5 shadow-[0_0_36px_rgba(0,212,255,0.06)] sm:p-8">
                <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-cyan-300/10 blur-3xl" />
                <div className="relative space-y-6">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-300">
                      <Lock size={14} />
                      Admin kirish
                    </div>
                    <h2 className="text-2xl font-black text-white sm:text-3xl">Tizimga kirish</h2>
                    <p className="text-sm leading-relaxed text-slate-400">
                      Administrator hisob ma’lumotlaringizni kiriting.
                    </p>
                  </div>

                  {serviceUnavailable && (
                    <div className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-4 text-sm text-rose-200">
                      {t("serviceUnavailable")}
                    </div>
                  )}
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div className="space-y-2">
                      <label className="ml-1 text-[10px] font-bold uppercase text-slate-400">Login</label>
                      <input
                        type="text"
                        required
                        placeholder={t("loginPlaceholder")}
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/60 focus:shadow-[0_0_18px_rgba(0,212,255,0.12)]"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="ml-1 text-[10px] font-bold uppercase text-slate-400">Parol</label>
                      <input
                        type="password"
                        required
                        placeholder="••••••••"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13]/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/60 focus:shadow-[0_0_18px_rgba(0,212,255,0.12)]"
                      />
                    </div>

                    <PremiumButton
                      type="submit"
                      glow
                      disabled={loginLoading}
                      className="mt-2 w-full bg-gradient-to-r from-cyan-400 to-cyan-300 py-4 text-sm font-bold text-[#02111c] shadow-[0_0_24px_rgba(0,212,255,0.25)] hover:from-cyan-300 hover:to-pink-300"
                    >
                      {loginLoading ? "Tekshirilmoqda..." : "Tizimga kirish"}
                    </PremiumButton>

                    {loginError && (
                      <p className="mt-2 text-center text-xs font-semibold text-rose-300">
                        {loginError}
                      </p>
                    )}
                  </form>
                </div>
              </GlassCard>
            </div>
          </div>
        </div>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="relative mx-auto w-full max-w-[1400px] space-y-5 pb-2 sm:space-y-6">
        <div className="pointer-events-none absolute -left-20 top-0 h-56 w-56 rounded-full bg-cyan-400/[0.04] blur-3xl" />
        <div className="pointer-events-none absolute -right-20 top-48 h-64 w-64 rounded-full bg-fuchsia-500/[0.04] blur-3xl" />
        <header className="relative flex flex-col gap-4 rounded-[26px] border border-cyan-300/20 bg-[linear-gradient(105deg,rgba(0,212,255,0.07),rgba(3,12,23,0.8)_55%,rgba(217,70,239,0.07))] p-5 shadow-[0_0_30px_rgba(0,212,255,0.05)] md:flex-row md:items-center md:justify-between sm:p-6">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.3em] text-cyan-300/70">
              <Activity size={14} className="text-cyan-300" />
              Doctor Control Center
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
              {doctorMode ? t("doctorCabinetTitle") : "Admin Console"}
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              {doctorMode ? t("doctorCabinetDescription") : "Bemorlarni kuzatish va konsultatsiyalarga javob berish"}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <button 
              onClick={() => setActiveTab("consultations")}
              className={`flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-bold transition-all ${
                activeTab === "consultations" 
                  ? "border-cyan-200 bg-cyan-300 text-[#03131d] shadow-[0_0_22px_rgba(0,212,255,0.3)]" 
                  : "border-white/10 bg-[#071321]/80 text-slate-300 hover:border-cyan-300/40 hover:text-white"
              }`}
            >
              <MessageCircle size={14} /> Konsultatsiyalar ({consultations.length})
            </button>
            {!doctorMode && (
              <button 
                onClick={() => setActiveTab("users")}
                className={`flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-bold transition-all ${
                  activeTab === "users" 
                    ? "border-cyan-200 bg-cyan-300 text-[#03131d] shadow-[0_0_22px_rgba(0,212,255,0.3)]" 
                    : "border-white/10 bg-[#071321]/80 text-slate-300 hover:border-cyan-300/40 hover:text-white"
                }`}
              >
                <Users size={14} /> {t("allPatients")} ({profiles.length})
              </button>
            )}
            {!doctorMode && accessRole === "admin" && (
              <button
                onClick={() => setActiveTab("doctors")}
                className={`flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-bold transition-all ${
                  activeTab === "doctors"
                    ? "border-cyan-200 bg-cyan-300 text-[#03131d] shadow-[0_0_22px_rgba(0,212,255,0.3)]"
                    : "border-white/10 bg-[#071321]/80 text-slate-300 hover:border-cyan-300/40 hover:text-white"
                }`}
              >
                <Stethoscope size={14} /> {t("doctors")} ({doctorApplications.filter((item) => item.status === "pending").length})
              </button>
            )}
          </div>
          <PremiumButton
            type="button"
            variant="ghost"
            onClick={async () => {
              await adminRequest("session", { method: "DELETE" }).catch((error: unknown) => {
                console.error("Admin logout failed:");
              });
              window.dispatchEvent(new Event('admin-auth-changed'));
              setAccessRole(null);
              setIsAuthenticated(false);
            }}
            className="rounded-full border border-pink-300/20 bg-pink-400/5 px-4 py-2.5 text-xs font-bold text-pink-100/80 hover:border-pink-300/50 hover:bg-pink-400/10"
          >
            {doctorMode ? t("doctorSignOut") : t("adminSignOut")}
          </PremiumButton>
        </div>
      </header>

        {/* Stats Section */}
        {doctorMode && (
          <>
            <DoctorProfileEditor />
            <DoctorScheduleEditor />
            <DoctorAppointmentList />
          </>
        )}

        <div className={`relative grid grid-cols-1 gap-4 ${doctorMode ? "" : "md:grid-cols-2"}`}>
          {!doctorMode && <StatCard 
            icon={Users} 
            label="Ro'yxatdan o'tganlar" 
            value={profiles.length.toString()} 
            trend="Barcha bemorlar profili" 
          />}
          <StatCard 
            icon={MessageCircle} 
            label="Murojaatlar" 
            value={consultations.length.toString()} 
            trend={t("consultationTrend")}
          />
        </div>

        {serviceUnavailable && (
          <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-300/20 bg-amber-400/[0.06] px-4 py-3 text-xs leading-relaxed text-amber-100/80">
            <Activity size={17} className="mt-0.5 shrink-0 text-amber-300" />
            <p>{t("serviceUnavailable")}</p>
          </div>
        )}

        {activeTab === "consultations" ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Consultations List */}
            <GlassCard style={{ borderColor: "rgba(0, 212, 255, 0.24)" }} className="overflow-hidden rounded-[24px] border border-cyan-300/25 bg-[#030d18]/90 p-0 shadow-[0_0_32px_rgba(0,212,255,0.06)]">
              <div className="flex items-center justify-between border-b border-cyan-200/10 bg-[linear-gradient(100deg,rgba(0,212,255,0.08),transparent)] p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <MessageCircle size={16} className="text-cyan-300" /> 
                  Konsultatsiyalar ({consultations.length})
                </h3>
                <button 
                  onClick={fetchConsultations}
                  className="rounded-full border border-cyan-300/20 px-3 py-1.5 text-[10px] font-semibold text-cyan-200 transition hover:border-cyan-200/60 hover:bg-cyan-300/10"
                >
                  Yangilash
                </button>
              </div>
              <div className="max-h-[600px] divide-y divide-cyan-100/[0.06] overflow-y-auto animate-fadeIn">
                {loading ? (
                  <div className="flex items-center justify-center p-8">
                    <Loader2 className="animate-spin text-cyan-300" />
                  </div>
                ) : consultations.length === 0 ? (
                  <div className="flex min-h-48 flex-col items-center justify-center gap-3 p-8 text-center text-sm text-slate-400">
                    <MessageCircle size={28} className="text-cyan-300/40" />
                    Konsultatsiyalar yo&apos;q
                  </div>
                ) : (
                  consultations.map((consultation) => (
                    <div 
                      key={consultation.id}
                      onClick={() => handleSelectConsultation(consultation)}
                      className={`cursor-pointer border-l-2 p-4 transition-colors hover:bg-cyan-300/[0.04] ${
                        selectedConsultation?.id === consultation.id ? 'border-cyan-300 bg-cyan-300/[0.08]' : 'border-transparent'
                      }`}
                    >
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <span className="text-xs font-bold text-white">
                            {consultation.profile?.first_name} {consultation.profile?.last_name || 'Noma\'lum'}
                          </span>
                          <span className="ml-2 text-[10px] text-slate-400">{consultation.user_phone}</span>
                        </div>
                        <span className={`rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase ${
                          consultation.status === 'pending' ? 'border-amber-300/20 bg-amber-400/10 text-amber-300' :
                          consultation.status === 'reviewed' ? 'border-cyan-300/20 bg-cyan-400/10 text-cyan-200' :
                          'border-emerald-300/20 bg-emerald-400/10 text-emerald-300'
                        }`}>
                          {consultation.status}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-slate-300/65">
                        {consultation.symptoms?.reason || 'Ma\'lumot yo\'q'}
                      </p>
                      <div className="mt-2 flex items-center gap-1.5 text-[9px] text-slate-500">
                        <Clock size={11} className="text-cyan-300/70" />
                        {new Date(consultation.created_at).toLocaleString('uz-UZ')}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </GlassCard>

            {/* Chat View */}
            <GlassCard style={{ borderColor: "rgba(217, 70, 239, 0.2)" }} className="flex h-[min(520px,calc(100dvh-520px))] min-h-[360px] flex-col overflow-hidden rounded-[24px] border border-fuchsia-300/20 bg-[#030d18]/90 p-0 shadow-[0_0_32px_rgba(217,70,239,0.05)]">
              {selectedConsultation ? (
                <>
                  <div className="relative border-b border-cyan-200/10 bg-[linear-gradient(100deg,rgba(0,212,255,0.07),transparent_60%,rgba(217,70,239,0.06))] p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-300/10 text-cyan-200">
                        <Users size={18} />
                      </div>
                      <div>
                      <h3 className="text-sm font-bold text-white">
                        {selectedConsultation.profile?.first_name} {selectedConsultation.profile?.last_name}
                      </h3>
                      <p className="mt-1 text-[10px] text-slate-400">{selectedConsultation.user_phone}</p>
                      </div>
                    </div>
                    {!doctorMode && (
                      <button
                        type="button"
                        onClick={() => setChatMenuOpen((prev) => !prev)}
                        aria-label="Chat amallari"
                        className="rounded-full border border-white/10 bg-white/[0.04] p-2 text-white/80 transition hover:border-pink-300/40 hover:bg-pink-300/10"
                      >
                        <MoreHorizontal size={18} />
                      </button>
                    )}
                  </div>

                  {!doctorMode && chatMenuOpen && (
                    <div className="absolute right-4 top-14 z-20 w-[220px] rounded-2xl border border-cyan-300/25 bg-[#071321]/[0.98] shadow-[0_0_35px_rgba(0,0,0,0.65)]">
                      <button
                        type="button"
                        onClick={handleDeleteConsultation}
                        className="w-full px-4 py-3 text-left text-sm text-white/90 transition hover:bg-cyan-300/10"
                      >
                        Chatni ochirish
                      </button>
                      <button
                        type="button"
                        onClick={handleBroadcastToAllPatients}
                        className="w-full px-4 py-3 text-left text-sm text-white/90 transition hover:bg-cyan-300/10"
                      >
                        Barcha bemorlarga qo&apos;shish
                      </button>
                    </div>
                  )}
                </div>
                  
                  <div className="flex-grow space-y-3 overflow-y-auto bg-[radial-gradient(ellipse_at_50%_0%,rgba(0,212,255,0.035),transparent_65%)] p-4">
                    {selectedConsultation.summary && (
                      <div className="rounded-xl border border-cyan-300/15 bg-cyan-300/[0.05] p-3 text-xs leading-relaxed text-slate-200/80 whitespace-pre-wrap">
                        {selectedConsultation.summary}
                      </div>
                    )}
                    
                    {messages.map((msg) => (
                      <div 
                        key={msg.id}
                        className={`max-w-[85%] rounded-2xl border p-3 text-xs leading-relaxed ${
                          msg.role === 'user' 
                            ? 'ml-auto rounded-tr-md border-cyan-300/25 bg-cyan-300/10 text-cyan-50 shadow-[0_0_18px_rgba(0,212,255,0.05)]' 
                            : 'rounded-tl-md border-fuchsia-300/15 bg-fuchsia-300/[0.06] text-white/90'
                        }`}
                      >
                        {editingMessageId === msg.id ? (
                          <div className="flex flex-col gap-2">
                            <input
                              value={editingMessageText}
                              onChange={(e) => setEditingMessageText(e.target.value)}
                              className="w-full rounded-xl border border-cyan-300/30 bg-[#020a13] p-2 text-sm text-white outline-none focus:border-cyan-200"
                            />
                            <div className="flex gap-2">
                              <PremiumButton
                                onClick={async () => {
                                  setEditingMessageSaving(true);
                                  try {
                                    await adminRequest(`messages/${editingMessageId}`, {
                                      method: "PATCH",
                                      body: JSON.stringify({ content: editingMessageText }),
                                    });
                                    setMessages(prev => prev.map(m => m.id === editingMessageId ? { ...m, content: editingMessageText } : m));
                                    setEditingMessageId(null);
                                    setEditingMessageText('');
                                  } catch {
                                    console.error("Client operation failed");
                                    alert(t("serviceUnavailable"));
                                  } finally {
                                    setEditingMessageSaving(false);
                                  }
                                }}
                                disabled={editingMessageSaving}
                                className="px-3"
                              >
                                Saqlash
                              </PremiumButton>
                              <PremiumButton onClick={() => { setEditingMessageId(null); setEditingMessageText(''); }} variant="ghost" className="px-3">Bekor</PremiumButton>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">{msg.content}</div>
                            {msg.role === 'assistant' && (
                              <button
                                onClick={() => { setEditingMessageId(msg.id); setEditingMessageText(msg.content); }}
                                className="ml-3 text-[10px] font-semibold text-cyan-300 hover:text-pink-300"
                              >
                                Tahrirlash
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  
                  <div className="border-t border-cyan-200/10 bg-[#020a13]/70 p-4">
                    <div className="flex gap-2">
                      <input 
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && handleSendReply()}
                        placeholder={isChatClosed ? "Ushbu chat yopilgan." : "Javob yozing..."}
                        className="flex-grow rounded-xl border border-cyan-300/20 bg-[#071321] px-4 py-2.5 text-sm text-white outline-none transition focus:border-cyan-300/60 focus:shadow-[0_0_16px_rgba(0,212,255,0.1)]"
                        disabled={isChatClosed}
                      />
                      <PremiumButton 
                        onClick={handleSendReply}
                        disabled={sending || !replyText.trim() || isChatClosed}
                        size="sm"
                        className="border border-cyan-200/20 bg-cyan-300 px-4 text-[#03131d] shadow-[0_0_16px_rgba(0,212,255,0.14)] hover:bg-cyan-200"
                      >
                        {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                      </PremiumButton>
                    </div>
                    {isChatClosed && (
                      <p className="mt-2 text-xs text-slate-400">Chat holati: Murojatlar qabul qilindi. Endi aloqa to‘xtatilgan.</p>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-grow flex-col items-center justify-center gap-3 text-sm text-slate-500">
                  <MessageCircle size={30} className="text-cyan-300/30" />
                  Konsultatsiyani tanlang
                </div>
              )}
            </GlassCard>
          </div>
        ) : activeTab === "users" ? (
          /* Barcha Bemorlar List (Table) */
          <GlassCard style={{ borderColor: "rgba(0, 212, 255, 0.24)" }} className="animate-fadeIn overflow-hidden rounded-[24px] border border-cyan-300/25 bg-[#030d18]/90 p-0 shadow-[0_0_32px_rgba(0,212,255,0.06)]">
            <div className="flex items-center justify-between border-b border-cyan-200/10 bg-[linear-gradient(100deg,rgba(0,212,255,0.08),transparent)] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Users size={16} className="text-cyan-300" />
                Sistemedagi barcha ro&apos;yxatdan o&apos;tgan bemorlar ({profiles.length})
              </h3>
              <button 
                onClick={fetchProfiles}
                className="rounded-full border border-cyan-300/20 px-3 py-1.5 text-[10px] font-semibold text-cyan-200 transition hover:border-cyan-200/60 hover:bg-cyan-300/10"
              >
                Yangilash
              </button>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-cyan-200/10 bg-cyan-300/[0.03] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="p-4 font-bold">Ism va Familiya</th>
                    <th className="p-4 font-bold">Telefon</th>
                    <th className="p-4 font-bold">Yosh/Jins</th>
                    <th className="p-4 font-bold">Dastlabki shikoyat / Urologik muammo</th>
                    <th className="p-4 font-bold">Telegram ID</th>
                    <th className="p-4 font-bold">Ro&apos;yxatdan o&apos;tgan vaqti</th>
                    <th className="p-4 font-bold">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-100/[0.06] text-xs text-slate-200/80">
                  {loadingProfiles ? (
                    <tr>
                      <td colSpan={7} className="p-12 text-center">
                      <Loader2 className="mx-auto animate-spin text-cyan-300" />
                      </td>
                    </tr>
                  ) : profiles.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        Hozircha birorta ham ro&apos;yxatdan o&apos;tgan bemor topilmadi.
                      </td>
                    </tr>
                  ) : (
                    profiles.map((profile) => (
                      <tr key={profile.id} className="transition-colors hover:bg-cyan-300/[0.035]">
                        <td className="p-4 font-bold text-white">
                          {profile.first_name} {profile.last_name || ''}
                        </td>
                        <td className="select-all p-4 font-medium text-cyan-300">
                          {profile.phone}
                        </td>
                        <td className="p-4">
                          {profile.age ? `${profile.age} yosh` : 'Noma\'lum'} / {profile.gender || 'Noma\'lum'}
                        </td>
                        <td className="max-w-xs truncate p-4 text-slate-400" title={profile.concerns ?? undefined}>
                          {profile.concerns || <span className="italic text-white/20">Murojaat kiritilmagan</span>}
                        </td>
                        <td className="p-4 font-mono text-[10px] text-slate-400">
                          {profile.telegram_id || <span className="italic text-white/25">Mavjud emas</span>}
                        </td>
                        <td className="p-4 text-[10px] text-slate-400">
                          {new Date(profile.created_at).toLocaleString('uz-UZ')}
                        </td>
                        <td className="p-4">
                          <button
                            onClick={async () => {
                              if (profile.role === "admin") {
                                alert('Ushbu foydalanuvchini o‘chirib bo‘lmaydi.');
                                return;
                              }
                              try {
                                await adminRequest(`profiles/${profile.id}`, { method: "DELETE" });
                              } catch (error) {
                                console.error("Admin profile delete failed:");
                                alert(t("serviceUnavailable"));
                                return;
                              }
                              setProfiles((prev) => prev.filter((item) => item.id !== profile.id));
                            }}
                            className={`rounded-lg border px-3 py-1 text-xs font-medium transition ${profile.role === "admin" ? 'cursor-not-allowed border-white/10 bg-white/5 text-white/40' : 'border-rose-300/20 bg-rose-500/15 text-rose-200 hover:bg-rose-500/30'}`}
                            disabled={profile.role === "admin"}
                          >
                            O&apos;chirish
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {/* Edit Profile Modal */}
            {editingProfile && (
              <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-md flex items-center justify-center p-6">
                <div className="w-full max-w-md">
                  <GlassCard className="space-y-4 rounded-3xl border border-cyan-300/25 bg-[#071321] p-6 shadow-[0_0_50px_rgba(0,212,255,0.12)]">
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-bold">Profilni tahrirlash</h3>
                      <button onClick={() => setEditingProfile(null)} className="text-white/40">Bekor</button>
                    </div>

                    <div className="space-y-2">
                      <input value={editForm.first_name} onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })} className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl" placeholder="Ism" />
                      <input value={editForm.last_name} onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })} className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl" placeholder="Familiya" />
                      <input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl" placeholder="Telefon" />
                      <div className="grid grid-cols-2 gap-2">
                        <input value={editForm.age ?? ""} onChange={(e) => setEditForm({ ...editForm, age: e.target.value })} className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl" placeholder="Yosh" />
                        <select value={editForm.gender} onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })} className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl">
                          <option value="">Jinsni tanlang</option>
                          <option value="Erkak">Erkak</option>
                          <option value="Ayol">Ayol</option>
                        </select>
                      </div>
                      <input value={editForm.login} onChange={(e) => setEditForm({ ...editForm, login: e.target.value })} className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl" placeholder="Login" />
                      <input value={editForm.concerns} onChange={(e) => setEditForm({ ...editForm, concerns: e.target.value })} className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl" placeholder="Dastlabki shikoyat" />
                    </div>

                    <div className="flex gap-2">
                      <PremiumButton onClick={async () => {
                        if (!editingProfile) return;
                        const updatePayload: ProfileEditForm = {
                          first_name: editForm.first_name,
                          last_name: editForm.last_name,
                          phone: editForm.phone,
                          age: editForm.age || null,
                          gender: editForm.gender,
                          login: editForm.login,
                          concerns: editForm.concerns,
                          avatar_url: editForm.avatar_url,
                          is_doctor_mode: editForm.is_doctor_mode,
                          updated_at: new Date().toISOString()
                        };
                        try {
                          await adminRequest(`profiles/${editingProfile.id}`, {
                            method: "PATCH",
                            body: JSON.stringify(updatePayload),
                          });
                          setEditingProfile(null);
                          fetchProfiles();
                        } catch (error) {
                          console.error("Admin profile update failed:");
                          alert(t("serviceUnavailable"));
                        }
                      }} className="flex-grow">Saqlash</PremiumButton>
                      <PremiumButton onClick={() => setEditingProfile(null)} variant="ghost" className="flex-grow">Bekor qilish</PremiumButton>
                    </div>
                  </GlassCard>
                </div>
              </div>
            )}
          </GlassCard>
        ) : (
          <GlassCard style={{ borderColor: "rgba(0, 212, 255, 0.24)" }} className="overflow-hidden rounded-[24px] border border-cyan-300/25 bg-[#030d18]/90 p-0 shadow-[0_0_32px_rgba(0,212,255,0.06)]">
            <div className="flex items-center justify-between border-b border-cyan-200/10 bg-[linear-gradient(100deg,rgba(0,212,255,0.08),transparent)] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Stethoscope size={16} className="text-cyan-300" />
                {t("doctorApplications")}
              </h3>
              <button onClick={fetchDoctorApplications} className="rounded-full border border-cyan-300/20 px-3 py-1.5 text-[10px] font-semibold text-cyan-200 transition hover:border-cyan-200/60 hover:bg-cyan-300/10">
                {t("refresh")}
              </button>
            </div>
            {loadingDoctors ? (
              <div className="flex justify-center p-8"><Loader2 className="animate-spin text-cyan-300" /></div>
            ) : doctorApplications.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">{t("noDoctorApplications")}</p>
            ) : (
              <div className="divide-y divide-cyan-100/[0.06]">
                {doctorApplications.map((application) => (
                  <article key={application.id} className="space-y-4 p-4 sm:p-5">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div>
                        <h4 className="font-bold text-white">{application.full_name}</h4>
                        <p className="mt-1 text-xs text-cyan-100/80">{application.specialty} · {application.experience_years ?? 0} {t("years")} · {application.price ?? 0}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          {application.applicant?.first_name} {application.applicant?.last_name} · {application.applicant?.phone}
                        </p>
                        {application.bio && <p className="mt-2 max-w-3xl whitespace-pre-wrap text-xs text-slate-300/80">{application.bio}</p>}
                        {application.rejection_reason && <p className="mt-2 text-xs text-rose-300">{application.rejection_reason}</p>}
                      </div>
                      <span className="w-fit rounded-full border border-cyan-300/20 bg-cyan-300/5 px-3 py-1 text-[10px] font-bold uppercase text-cyan-100">
                        {application.status === "pending" ? t("doctorStatusPending")
                          : application.status === "verified" ? t("doctorStatusVerified")
                            : application.status === "rejected" ? t("doctorStatusRejected") : t("doctorStatusBlocked")}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {application.has_license && (
                        <button onClick={() => void openDoctorLicense(application)} className="rounded-full border border-cyan-300/25 px-3 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/10">
                          {t("viewLicense")}
                        </button>
                      )}
                      {application.status === "pending" && (
                        <>
                          <button onClick={() => void reviewDoctor(application, "verified")} className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-400/20">
                            {t("verifyDoctor")}
                          </button>
                          <button onClick={() => void reviewDoctor(application, "rejected")} className="rounded-full border border-rose-300/25 bg-rose-400/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-400/20">
                            {t("rejectDoctor")}
                          </button>
                        </>
                      )}
                      {application.status === "verified" && (
                        <button onClick={() => void reviewDoctor(application, "blocked")} className="rounded-full border border-rose-300/25 bg-rose-400/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-400/20">
                          {t("blockDoctor")}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </GlassCard>
        )}
      </div>
    </MainLayout>
  );
}

const StatCard = ({ icon: Icon, label, value, trend }: { icon: LucideIcon, label: string, value: string, trend: string }) => (
  <GlassCard style={{ borderColor: "rgba(0, 212, 255, 0.22)" }} className="group relative overflow-hidden rounded-2xl border border-cyan-300/20 bg-[linear-gradient(110deg,rgba(0,212,255,0.08),rgba(3,12,23,0.88)_58%,rgba(217,70,239,0.06))] p-4 shadow-[0_0_24px_rgba(0,212,255,0.04)] transition hover:border-cyan-200/40">
    <div className="absolute -right-3 -top-5 text-cyan-200/[0.06] transition group-hover:text-cyan-200/10">
       <Icon size={88} strokeWidth={1} />
    </div>
    <div className="relative flex items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-300/25 bg-cyan-300/[0.08] text-cyan-300 shadow-[0_0_18px_rgba(0,212,255,0.08)]">
        <Icon size={21} />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">{label}</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-2xl font-black text-white">{value}</span>
          <span className="text-[10px] font-medium text-cyan-200/80">{trend}</span>
        </div>
      </div>
      <Sparkles size={15} className="ml-auto self-start text-pink-300/50" />
    </div>
  </GlassCard>
);
