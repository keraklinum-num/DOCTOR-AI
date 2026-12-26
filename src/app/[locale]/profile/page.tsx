"use client";
import React from "react";
import { MainLayout } from "../../../components/layout/MainLayout";
import { GlassCard } from "../../../components/ui/GlassCard";
import { PremiumButton } from "../../../components/ui/Button";
import { 
  Settings, 
  ShieldCheck, 
  LogOut, 
  ChevronRight,
  X,
  Lock,
  Activity,
  CalendarDays,
  Clock3,
  Headphones,
  HeartPulse,
  Monitor,
  Phone,
  Send,
  FileText,
  type LucideIcon
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "../../../i18n/routing";
import { adminRequest } from "../../../lib/admin-client";

type DeviceData = {
  id: string;
  name: string;
  version: string;
  ip: string;
  status: "Hozir kirilgan" | "Offline";
  lastSeenAt: string;
  type: string;
  browser: string;
  createdAt: string;
  details: string;
};

export default function ProfilePage() {
  const t = useTranslations("ProfilePage");
  const patientAuth = useTranslations("PatientAuth");
  const [profile, setProfile] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [isEditing, setIsEditing] = React.useState(false);
  const [notifsEnabled, setNotifsEnabled] = React.useState(true);
  const [isPaymentOpen, setIsPaymentOpen] = React.useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = React.useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = React.useState("");
  const [deleteLoading, setDeleteLoading] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState("");
  const [isDarkMode, setIsDarkMode] = React.useState(true);
  const [avatar, setAvatar] = React.useState<string | null>(null);
  const [deviceInfo, setDeviceInfo] = React.useState({
    name: "",
    version: "",
    ip: "",
    status: "offline",
  });
  const [currentDevice, setCurrentDevice] = React.useState<DeviceData | null>(null);
  const [devicePanelOpen, setDevicePanelOpen] = React.useState(false);
  const [lastSeenAt, setLastSeenAt] = React.useState<Date | null>(null);
  const [imgError, setImgError] = React.useState(false);
  const [staffAccess, setStaffAccess] = React.useState<{ role: "admin" | "doctor"; isDoctor: boolean } | null>(null);
  const router = useRouter();

  const deleteAccount = async () => {
    if (deleteConfirmation !== "DELETE" || deleteLoading) return;
    setDeleteLoading(true);
    setDeleteError("");
    try {
      const response = await fetch("/api/patient/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: deleteConfirmation }),
      });
      if (!response.ok) {
        setDeleteError(patientAuth("deleteFailed"));
        return;
      }
      localStorage.removeItem("user_profile");
      localStorage.removeItem("heallife_registered");
      router.push("/");
    } catch (error) {
      console.error("Could not delete the patient account:");
      setDeleteError(patientAuth("deleteFailed"));
    } finally {
      setDeleteLoading(false);
    }
  };

  React.useEffect(() => {
    async function fetchProfile() {
      try {
        const response = await fetch("/api/patient/session", { cache: "no-store" });
        if (!response.ok) {
          localStorage.removeItem("user_profile");
          localStorage.removeItem("heallife_registered");
          return;
        }
        const patientProfile = await response.json();
        if (patientProfile.role !== "patient") {
          localStorage.removeItem("user_profile");
          localStorage.removeItem("heallife_registered");
          return;
        }
        setProfile(patientProfile);
        if (patientProfile.avatar_url) setAvatar(patientProfile.avatar_url);
        setNotifsEnabled(patientProfile.notifications_enabled ?? true);
        if (patientProfile.theme === "light") {
          setIsDarkMode(false);
          document.documentElement.classList.add("light");
        }
      } catch (error) {
        console.error("Could not load the patient profile:");
      } finally {
        setLoading(false);
      }
    }
    fetchProfile();
  }, []);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateAdmin = () => {
      adminRequest<{ role: "admin" | "doctor"; isDoctor: boolean }>("session")
        .then(setStaffAccess)
        .catch(() => setStaffAccess(null));
    };

    updateAdmin();
    window.addEventListener('admin-auth-changed', updateAdmin);
    return () => window.removeEventListener('admin-auth-changed', updateAdmin);
  }, []);

  React.useEffect(() => {
    setImgError(false);
  }, [avatar, profile?.gender]);

  const formatDeviceTime = (iso: string) => new Date(iso).toLocaleString('uz-UZ', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const getRelativeTime = (iso: string) => {
    const diffMs = Date.now() - new Date(iso).getTime();
    if (diffMs < 60000) return 'Yaqinda';
    if (diffMs < 3600000) return `${Math.floor(diffMs / 60000)} minut oldin`;
    if (diffMs < 86400000) return `${Math.floor(diffMs / 3600000)} soat oldin`;
    return `${Math.floor(diffMs / 86400000)} kun oldin`;
  };

  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    const uaData = (navigator as any).userAgentData;
    const name = uaData?.platform || navigator.platform || 'Unknown qurilma';
    const version = uaData?.brands?.[0]?.version || navigator.appVersion || 'N/A';
    const browser = uaData?.brands?.map((item: any) => item.brand).join(', ') || navigator.appName || 'Noma\'lum brauzer';
    const deviceType = uaData?.platform || navigator.platform || 'Noma\'lum';
    const nowIso = new Date().toISOString();

    const currentDevice: DeviceData = {
      id: 'current',
      name,
      version,
      ip: '',
      status: 'Hozir kirilgan',
      lastSeenAt: nowIso,
      type: deviceType,
      browser,
      createdAt: nowIso,
      details: "Sizning hozirgi faol qurilmangiz.",
    };

    setDeviceInfo(prev => ({ ...prev, name, version, status: 'Hozir kirilgan' }));
    setCurrentDevice(currentDevice);

    const loadIp = async () => {
      try {
        const response = await fetch('https://api.ipify.org?format=json');
        const result = await response.json();
        if (result?.ip) {
          setDeviceInfo(prev => ({ ...prev, ip: result.ip }));
          setCurrentDevice(prev => prev ? { ...prev, ip: result.ip } : prev);
        }
      } catch {
        // ignore network errors
      }
    };
    loadIp();

    const storedLastSeen = localStorage.getItem('user_device_last_seen');
    if (storedLastSeen) {
      setLastSeenAt(new Date(storedLastSeen));
    }

    const updateLastSeen = () => {
      const now = new Date();
      setLastSeenAt(now);
      localStorage.setItem('user_device_last_seen', now.toISOString());
      setDeviceInfo(prev => ({ ...prev, status: 'Hozir kirilgan' }));
      setCurrentDevice(prev => prev ? { ...prev, status: 'Hozir kirilgan', lastSeenAt: now.toISOString() } : prev);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        const now = new Date();
        localStorage.setItem('user_device_last_seen', now.toISOString());
        setLastSeenAt(now);
        setDeviceInfo(prev => ({ ...prev, status: 'Offline' }));
        setCurrentDevice(prev => prev ? { ...prev, status: 'Offline', lastSeenAt: now.toISOString() } : prev);
      } else {
        updateLastSeen();
      }
    };

    const handleBeforeUnload = () => {
      localStorage.setItem('user_device_last_seen', new Date().toISOString());
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    updateLastSeen();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const getLastSeenText = () => {
    if (!lastSeenAt) return "Ma'lumot mavjud emas";
    const diffMs = Date.now() - lastSeenAt.getTime();
    if (diffMs < 60000) return 'Hozir kirilgan';
    const minutes = Math.floor(diffMs / 60000);
    return `${minutes} minut oldin`;
  };

  const selectedDevice = currentDevice;

  const toggleNotifications = async () => {
    const newVal = !notifsEnabled;
    try {
      const response = await fetch("/api/patient/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notifications_enabled: newVal }),
      });
      if (!response.ok) throw new Error("Could not update notification preference.");
      const updatedProfile = await response.json();
      setNotifsEnabled(newVal);
      setProfile(updatedProfile);
    } catch (error) {
      console.error("Could not update notification preference:");
    }
  };

  const toggleTheme = async () => {
    const newVal = !isDarkMode;
    try {
      const response = await fetch("/api/patient/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: newVal ? "dark" : "light" }),
      });
      if (!response.ok) throw new Error("Could not update profile theme.");
      const updatedProfile = await response.json();
      setIsDarkMode(newVal);
      document.documentElement.classList.toggle("light", !newVal);
      setProfile(updatedProfile);
    } catch (error) {
      console.error("Could not update profile theme:");
    }
  };

  const menuItems = [
    { icon: ShieldCheck, title: t("personalInfo"), onClick: () => setIsEditing(true) },
    { icon: CalendarDays, title: t("billing"), onClick: () => setIsPaymentOpen(true) },
    { icon: FileText, title: t("appSettings"), onClick: () => setIsSettingsOpen(true) },
    { icon: Headphones, title: t("helpSupport"), onClick: () => window.open('https://t.me/urolog_firdavs', '_blank') },
    ...(staffAccess ? [{
      icon: Lock,
      title: staffAccess.role === "doctor" ? t("doctorCabinet") : t("adminPanel"),
      onClick: () => router.push(staffAccess.role === "doctor" ? "/doctor" : "/admin"),
    }] : []),
    ...(staffAccess?.role === "admin" && staffAccess.isDoctor ? [{
      icon: Lock,
      title: t("doctorCabinet"),
      onClick: () => router.push("/doctor"),
    }] : []),
    ...(profile?.role === "patient" ? [{
      icon: ShieldCheck,
      title: t("doctorApplication"),
      onClick: () => router.push("/doctor/apply"),
    }] : []),
  ];

  const getAvatarSrc = () => {
    if (avatar || profile?.avatar_url) return avatar || profile.avatar_url;
    if (profile?.gender === 'Erkak') return '/images/avatars/boy-default.svg';
    if (profile?.gender === 'Ayol') return '/images/avatars/girl-default.svg';
    return '/images/avatars/default-profile.svg';
  };

  const renderAvatar = () => {
    const src = imgError ? '/images/avatars/default-profile.svg' : getAvatarSrc();

    return (
      <div className="w-full h-full rounded-full bg-background overflow-hidden flex items-center justify-center p-2">
        <img 
          src={src} 
          alt="User Avatar" 
          className="w-full h-full object-contain"
          onError={() => setImgError(true)}
        />
      </div>
    );
  };





  return (
    <MainLayout>
      <div className="relative mx-auto w-full max-w-4xl space-y-4 pb-2 sm:space-y-5">
        <section className="relative overflow-hidden rounded-[28px] border border-cyan-300/30 bg-[radial-gradient(ellipse_at_18%_0%,rgba(0,212,255,0.18),transparent_44%),radial-gradient(ellipse_at_100%_70%,rgba(217,70,239,0.12),transparent_42%),linear-gradient(130deg,#041321,#06101f_60%,#0a0c20)] px-5 py-6 text-center shadow-[0_0_45px_rgba(0,212,255,0.08)] sm:rounded-[34px] sm:px-8 sm:py-7">
          <Activity className="pointer-events-none absolute -left-7 top-1 h-36 w-36 text-cyan-300/10" strokeWidth={1} />
          <HeartPulse className="pointer-events-none absolute -right-7 top-0 h-40 w-40 text-pink-400/10" strokeWidth={1} />
          <div className="relative mx-auto flex max-w-xl flex-col items-center gap-3">
            <div className="relative">
              <div className="h-20 w-20 rounded-full bg-gradient-to-br from-cyan-300 via-blue-500 to-pink-500 p-[2px] shadow-[0_0_30px_rgba(0,212,255,0.25)] sm:h-24 sm:w-24">
                {renderAvatar()}
              </div>
              <div className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full border-[3px] border-[#071321] bg-emerald-400 text-[#03131d] shadow-[0_0_12px_rgba(52,211,153,0.8)]">
                <ShieldCheck size={12} />
              </div>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.3em] text-cyan-200/60">Shaxsiy profil</p>
              <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                {profile ? `${profile.firstName} ${profile.lastName}` : t("guest")}
              </h1>
              <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2 text-xs text-slate-300/75 sm:text-sm">
                <Phone size={14} className="text-cyan-300" />
                <span>{profile?.phone || t("notSpecified")}</span>
                <span className="text-pink-400">•</span>
                <span>{profile?.age ? `${profile.age} ${t("years")}` : profile?.gender || t("notSpecified")}</span>
              </p>
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden rounded-2xl border border-cyan-300/50 bg-[linear-gradient(105deg,rgba(0,212,255,0.13),rgba(4,17,31,0.9)_55%,rgba(217,70,239,0.12))] p-4 shadow-[0_0_28px_rgba(0,212,255,0.06)] sm:rounded-[22px] sm:px-5">
          <HeartPulse className="pointer-events-none absolute right-20 top-1/2 h-16 w-16 -translate-y-1/2 text-cyan-200/10" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-300/40 bg-cyan-300/10 text-cyan-300 shadow-[0_0_15px_rgba(0,212,255,0.12)]">
                <Send size={21} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white sm:text-base">{t("telegramNotifications")}</h2>
                <p className="mt-0.5 text-[10px] text-slate-300/70 sm:text-xs">
                  {notifsEnabled ? "Bildirishnomalar yoqilgan" : "Bildirishnomalar o'chirilgan"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleNotifications}
              aria-label={t("telegramNotifications")}
              aria-pressed={notifsEnabled}
              className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-300 ${notifsEnabled ? 'border-cyan-300 bg-cyan-400 shadow-[0_0_15px_rgba(0,212,255,0.4)]' : 'border-slate-500/50 bg-slate-700'}`}
            >
              <span className={`absolute top-1 h-[18px] w-[18px] rounded-full bg-white shadow transition-all duration-300 ${notifsEnabled ? 'right-1' : 'left-1'}`} />
            </button>
          </div>
        </section>

        <section className="rounded-[24px] bg-gradient-to-r from-cyan-400 via-blue-500 to-pink-500 p-[1px] shadow-[0_0_28px_rgba(0,212,255,0.09)]">
          <div className="rounded-[23px] bg-[#050f1d]/95 p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-300">
                  <Monitor size={21} />
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-slate-400">Qurilmalar</p>
                  <h2 className="text-sm font-bold text-white sm:text-base">Faol qurilma ma&apos;lumotlari</h2>
                </div>
              </div>
              <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide ${deviceInfo.status === 'Hozir kirilgan' ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300' : 'border-slate-400/20 bg-slate-400/10 text-slate-300'}`}>
                <span className={`h-2 w-2 rounded-full ${deviceInfo.status === 'Hozir kirilgan' ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-slate-400'}`} />
                {deviceInfo.status === 'Hozir kirilgan' ? 'Hozir kirilgan' : getLastSeenText()}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setDevicePanelOpen((previous) => !previous)}
              aria-expanded={devicePanelOpen}
              className="w-full rounded-2xl border border-cyan-300/25 bg-[linear-gradient(120deg,rgba(0,212,255,0.06),rgba(4,14,28,0.8)_45%,rgba(217,70,239,0.06))] p-4 text-left transition hover:border-cyan-200/50"
            >
              <p className="text-[9px] font-semibold uppercase tracking-[0.28em] text-slate-400">Tanlangan qurilma</p>
              <div className="mt-3 flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-cyan-300/20 bg-cyan-300/10 text-cyan-300">
                  <Monitor size={26} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold text-white">{selectedDevice?.name || "Noma'lum qurilma"}</h3>
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">{selectedDevice?.browser || ''}</p>
                  <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-300/70">
                    <Clock3 size={13} className="text-cyan-300" />
                    {selectedDevice ? `${formatDeviceTime(selectedDevice.lastSeenAt)} · ${getRelativeTime(selectedDevice.lastSeenAt)}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-3">
                  <span className={`rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase ${selectedDevice?.status === 'Hozir kirilgan' ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300' : 'border-slate-400/20 bg-slate-400/10 text-slate-300'}`}>
                    {selectedDevice?.status === 'Hozir kirilgan' ? '● Onlayn' : getRelativeTime(selectedDevice?.lastSeenAt || '')}
                  </span>
                  <span className="text-[10px] font-semibold text-cyan-300">{devicePanelOpen ? 'Yopish' : 'Ko‘proq maʼlumot'} →</span>
                </div>
              </div>
            </button>

            {devicePanelOpen && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  ["Qurilma turi", selectedDevice?.type || "Noma'lum"],
                  ["Versiya", selectedDevice?.version || "Noma'lum"],
                  ["IP manzili", selectedDevice?.ip || 'Yuklanmoqda...'],
                  ["So‘nggi kirish", selectedDevice ? `${formatDeviceTime(selectedDevice.lastSeenAt)} · ${getRelativeTime(selectedDevice.lastSeenAt)}` : "Noma'lum"]
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <p className="text-[9px] uppercase tracking-wider text-slate-400">{label}</p>
                    <p className="mt-1 break-words text-xs font-semibold text-slate-100">{value}</p>
                  </div>
                ))}
                <p className="col-span-2 px-1 pt-1 text-[11px] leading-relaxed text-slate-400">
                  {selectedDevice?.details || "Qurilma haqida qo‘shimcha ma'lumot mavjud emas."}
                </p>
              </div>
            )}
          </div>
        </section>

        <div className="space-y-2.5">
          {menuItems.map((item, index) => (
            <MenuItem key={index} {...item} />
          ))}
        </div>

        {/* Payment Modal */}
        <AnimatePresence>
          {isPaymentOpen && (
            <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-md flex items-end md:items-center justify-center p-0 md:p-6">
              <motion.div 
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                className="w-full max-w-sm"
              >
                <GlassCard className="w-full p-6 space-y-6 rounded-t-[32px] md:rounded-[32px] border-foreground/10 shadow-[0_-20px_50px_rgba(0,0,0,0.5)]">
                  <div className="flex flex-col items-center gap-4">
                    <div className="w-12 h-1.5 bg-white/20 rounded-full mb-2 md:hidden" />
                    <h3 className="text-xl font-bold">{t("billing")}</h3>
                    <div className="w-full rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-foreground/50">
                      {t("noPaymentMethods")}
                    </div>
                  </div>

                  <button 
                    onClick={() => setIsPaymentOpen(false)}
                    className="w-full text-foreground/30 text-xs font-medium py-2 hover:text-foreground/50 transition-colors"
                  >
                    Yopish
                  </button>
                </GlassCard>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* App Settings Modal */}
        <AnimatePresence>
          {isSettingsOpen && (
            <div className="fixed inset-0 z-[120] bg-background/80 backdrop-blur-xl flex items-center justify-center p-6">
              <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="w-full max-w-sm">
                <GlassCard className="p-6 space-y-6 border-foreground/10">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold">Ilova sozlamalari</h2>
                    <button onClick={() => setIsSettingsOpen(false)} className="text-foreground/40"><X size={20} /></button>
                  </div>

                  <div className="space-y-4">
                    {/* Theme Toggle */}
                    <div className="flex items-center justify-between p-4 bg-foreground/5 rounded-2xl border border-foreground/5">
                       <div className="flex items-center gap-3">
                         {isDarkMode ? <LogOut size={18} className="text-primary" /> : <Settings size={18} className="text-amber-500" />}
                         <div>
                           <p className="text-sm font-bold">{isDarkMode ? "Tungi rejim" : "Kunduzgi rejim"}</p>
                           <p className="text-[10px] text-foreground/40">Interfeys ko'rinishini o'zgartirish</p>
                         </div>
                       </div>
                       <button onClick={toggleTheme} className={`w-12 h-6 rounded-full relative transition-colors ${isDarkMode ? 'bg-primary' : 'bg-amber-500'}`}>
                         <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${isDarkMode ? 'right-1' : 'left-1'}`} />
                       </button>
                    </div>

                    <div className="flex flex-col gap-2 px-1 text-sm text-cyan-300 underline">
                       <Link href="/terms">{t("termsLink")}</Link>
                       <Link href="/privacy">{t("privacyLink")}</Link>
                    </div>

                    <button
                       type="button"
                       onClick={() => {
                         setDeleteConfirmation("");
                         setDeleteError("");
                         setIsDeleteConfirmOpen(true);
                       }}
                       className="w-full rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-left text-sm font-semibold text-red-300 transition hover:bg-red-500/15"
                    >
                       {t("deleteAccount")}
                    </button>

                    {/* Logout Button */}
                    <button 
                      onClick={async () => {
                        try {
                          const response = await fetch("/api/patient/session", { method: "DELETE" });
                          if (!response.ok) {
                            alert(patientAuth("serviceUnavailable"));
                            return;
                          }
                        } catch (error) {
                          console.error("Could not end the patient session:");
                          alert(patientAuth("serviceUnavailable"));
                          return;
                        }
                        localStorage.removeItem("user_profile");
                        localStorage.removeItem("heallife_registered");
                        window.location.reload();
                      }}
                      className="flex items-center gap-3 w-full p-4 bg-red-500/10 hover:bg-red-500/20 rounded-2xl border border-red-500/20 transition-all group"
                    >
                      <div className="w-8 h-8 rounded-lg bg-red-500/20 flex items-center justify-center text-red-400 group-hover:text-red-300 transition-colors">
                        <LogOut size={18} />
                      </div>
                      <div className="text-left">
                        <p className="text-sm font-bold text-red-400 group-hover:text-red-300 transition-colors">Tizimdan chiqish</p>
                        <p className="text-[10px] text-foreground/40">Hisobdan chiqib, qaytadan ro'yxatdan o'tish</p>
                      </div>
                    </button>
                  </div>

                  <PremiumButton onClick={() => setIsSettingsOpen(false)} glow className="w-full">Yopish</PremiumButton>
                </GlassCard>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {isDeleteConfirmOpen && (
            <div className="fixed inset-0 z-[140] flex items-center justify-center bg-background/90 p-6 backdrop-blur-xl">
              <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="w-full max-w-sm">
                <GlassCard className="space-y-5 border-red-500/30 p-6">
                  <h2 className="text-xl font-bold text-red-300">{t("deleteConfirmTitle")}</h2>
                  <p className="text-sm text-white/60">{t("deleteConfirmDescription")}</p>
                  <label className="block space-y-2 text-sm text-white/80">
                    <span>{t("deleteConfirmPrompt")}</span>
                    <input
                      type="text"
                      value={deleteConfirmation}
                      onChange={(event) => setDeleteConfirmation(event.target.value)}
                      autoComplete="off"
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-3 outline-none focus:border-red-400"
                    />
                  </label>
                  {deleteError && <p role="alert" className="text-sm text-red-300">{deleteError}</p>}
                  <div className="flex gap-3">
                    <PremiumButton
                      variant="ghost"
                      disabled={deleteLoading}
                      onClick={() => setIsDeleteConfirmOpen(false)}
                      className="flex-1"
                    >
                      {t("cancel")}
                    </PremiumButton>
                    <PremiumButton
                      disabled={deleteConfirmation !== "DELETE" || deleteLoading}
                      onClick={deleteAccount}
                      className="flex-1 bg-red-600"
                    >
                      {deleteLoading ? t("deletingAccount") : t("confirmDelete")}
                    </PremiumButton>
                  </div>
                </GlassCard>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Edit Profile Logic Placeholder */}
        {isEditing && (
          <div className="fixed inset-0 z-[110] bg-background/90 backdrop-blur-md flex items-center justify-center p-6">
            <GlassCard className="w-full max-w-sm max-h-[90vh] overflow-y-auto p-6 space-y-4">
              <h2 className="text-xl font-bold underline decoration-primary text-center">Ma'lumotlarni tahrirlash</h2>
              
              <div className="flex flex-col items-center gap-4 py-4">
                <div className="relative group cursor-pointer" onClick={() => document.getElementById('avatar-upload')?.click()}>
                  <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-primary/50 relative">
                    <img 
                      src={getAvatarSrc()} 
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <p className="text-[8px] font-bold text-white uppercase">O'zgartirish</p>
                    </div>
                  </div>

                  <input 
                    id="avatar-upload"
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          setAvatar(reader.result as string);
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                  />
                </div>
              </div>

              <div className="space-y-3">
                 <input 
                   id="edit-firstname"
                   className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl text-sm outline-none focus:border-primary/50" 
                   placeholder="Ism" 
                   defaultValue={profile?.firstName} 
                 />
                 <input 
                   id="edit-lastname"
                   className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl text-sm outline-none focus:border-primary/50" 
                   placeholder="Familiya" 
                   defaultValue={profile?.lastName} 
                 />
                 <select 
                   id="edit-gender"
                   className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl text-sm outline-none focus:border-primary/50 appearance-none text-white/60"
                   defaultValue={profile?.gender}
                 >
                   <option value="" className="bg-black">Jinsni tanlang</option>
                   <option value="Erkak" className="bg-black">Erkak</option>
                   <option value="Ayol" className="bg-black">Ayol</option>
                 </select>
                 <label className="block space-y-1 text-xs text-white/60">
                   <span>{t("bloodType")}</span>
                   <select
                     id="edit-blood-type"
                     className="w-full bg-foreground/5 border border-foreground/10 p-3 rounded-xl text-sm outline-none focus:border-primary/50 appearance-none text-white/80"
                     defaultValue={profile?.blood_type || ""}
                   >
                     <option value="" className="bg-black">{t("notSpecified")}</option>
                     {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((bloodType) => (
                       <option key={bloodType} value={bloodType} className="bg-black">{bloodType}</option>
                     ))}
                     <option value="unknown" className="bg-black">{t("unknown")}</option>
                   </select>
                 </label>
                 <label className="block space-y-1 text-xs text-white/60">
                   <span>{t("allergies")}</span>
                   <textarea
                     id="edit-allergies"
                     rows={2}
                     maxLength={1000}
                     className="w-full resize-y bg-foreground/5 border border-foreground/10 p-3 rounded-xl text-sm outline-none focus:border-primary/50"
                     placeholder={t("allergies")}
                     defaultValue={profile?.allergies || ""}
                   />
                 </label>
              </div>
              <div className="flex gap-2">
                <PremiumButton onClick={() => setIsEditing(false)} variant="ghost" className="flex-grow">Bekor qilish</PremiumButton>
                <PremiumButton 
                  onClick={async () => {
                    const firstName = (document.getElementById('edit-firstname') as HTMLInputElement).value;
                    const lastName = (document.getElementById('edit-lastname') as HTMLInputElement).value;
                    const gender = (document.getElementById('edit-gender') as HTMLSelectElement).value;
                    const bloodType = (document.getElementById('edit-blood-type') as HTMLSelectElement).value;
                    const allergies = (document.getElementById('edit-allergies') as HTMLTextAreaElement).value;
                    
                    if (!firstName?.trim() || !lastName?.trim() || !gender) {
                      alert("Iltimos, barcha maydonlarni to'ldiring");
                      return;
                    }

                    try {
                      const response = await fetch("/api/patient/profile", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          first_name: firstName,
                          last_name: lastName,
                          gender,
                          avatar_url: avatar,
                          blood_type: bloodType || null,
                          allergies,
                        }),
                      });
                      if (!response.ok) throw new Error("Could not save profile changes.");
                      const updatedProfile = await response.json();
                      setProfile(updatedProfile);
                      setIsEditing(false);
                    } catch (error) {
                      console.error("Could not save profile changes:");
                    }
                  }} 
                  glow 
                  className="flex-grow"
                >
                  Saqlash
                </PremiumButton>
              </div>
            </GlassCard>
          </div>
        )}

        <div className="pt-3 text-center">
          <div className="mb-3 flex items-center justify-center gap-2 text-cyan-300/80">
            <span className="h-px w-16 bg-gradient-to-r from-transparent to-cyan-300/60" />
            <ShieldCheck size={19} />
            <span className="h-px w-16 bg-gradient-to-l from-transparent to-pink-400/60" />
          </div>
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-cyan-100/60">Urolog Doctor v1.0.0</p>
          <p className="mt-1 text-[9px] text-slate-400">{t("designedFor")}</p>
        </div>
      </div>
    </MainLayout>
  );
}

const MenuItem = ({ icon: Icon, title, onClick }: { icon: LucideIcon, title: string, onClick?: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="group flex w-full items-center justify-between rounded-2xl border border-cyan-300/25 bg-[linear-gradient(105deg,rgba(0,212,255,0.07),rgba(4,14,28,0.86)_55%,rgba(217,70,239,0.07))] px-3 py-2.5 text-left transition hover:border-pink-400/50 hover:shadow-[0_0_22px_rgba(0,212,255,0.08)] sm:px-4"
  >
    <span className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-300/25 bg-cyan-300/[0.07] text-cyan-300 transition group-hover:border-pink-400/40 group-hover:text-pink-300">
        <Icon size={18} />
      </span>
      <span className="text-xs font-semibold text-slate-100 sm:text-sm">{title}</span>
    </span>
    <ChevronRight size={18} className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-pink-300" />
  </button>
);
