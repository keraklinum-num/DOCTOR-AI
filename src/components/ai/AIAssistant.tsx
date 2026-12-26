"use client";

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CalendarDays,
  FileText,
  HeartPulse,
  Loader2,
  MessageCircle,
  Phone,
  SendHorizontal,
  Stethoscope,
  X,
  type LucideIcon
} from "lucide-react";
import { GlassCard } from "../ui/GlassCard";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";

type ChatMessage = {
  id?: string;
  role: "user" | "ai";
  text: string;
};

type VerifiedDoctor = {
  id: string;
  full_name: string;
  specialty: string;
  experience_years?: number | null;
};

const quickActions: { icon: LucideIcon; label: string; message: string }[] = [
  {
    icon: MessageCircle,
    label: "Maslahat olish",
    message: "Maslahat olish bo'yicha shifokor bilan bog'lanmoqchiman."
  },
  {
    icon: CalendarDays,
    label: "Qabulga yozilish",
    message: "Qabulga yozilish bo'yicha ma'lumot olmoqchiman."
  },
  {
    icon: FileText,
    label: "Tahlil natijasi",
    message: "Tahlil natijalarim bo'yicha shifokor bilan maslahatlashmoqchiman."
  },
  {
    icon: Phone,
    label: "Shifokor bilan bog'lanish",
    message: "Iltimos, shifokor men bilan bog'lansin."
  }
];

export const AIAssistant = () => {
  const t = useTranslations("AIAssistant");
  const common = useTranslations("Common");
  const welcomeMessage = t("welcome");
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "ai", text: welcomeMessage }
  ]);
  const [input, setInput] = useState("");
  const [consultationId, setConsultationId] = useState<string | null>(null);
  const [doctors, setDoctors] = useState<VerifiedDoctor[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [assignedDoctorId, setAssignedDoctorId] = useState("");
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/doctors", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Verified doctor list request failed (HTTP ${response.status}).`);
        }
        setDoctors(await response.json() as VerifiedDoctor[]);
      })
      .catch((error: unknown) => {
        console.error("Could not load verified doctors:", error);
      })
      .finally(() => setLoadingDoctors(false));
  }, []);

  useEffect(() => {
    const loadActiveConsultation = async () => {
      setLoadingHistory(true);
      try {
        const response = await fetch("/api/patient/consultations/active", { cache: "no-store" });
        if (response.status === 401) return;
        if (!response.ok) {
          throw new Error(`Consultation history request failed (HTTP ${response.status}).`);
        }
        const result = await response.json();
        if (!result.consultation) return;
        setConsultationId(result.consultation.id);
        const doctor = result.consultation.doctor as VerifiedDoctor | null;
        if (doctor) {
          setAssignedDoctorId(doctor.id);
          setSelectedDoctorId(doctor.id);
        }
        setMessages([
          { role: "ai", text: welcomeMessage },
          ...(result.messages || []).map((message: { id: string; role: string; content: string }) => ({
            id: message.id,
            role: message.role === "user" ? "user" as const : "ai" as const,
            text: message.content,
          })),
        ]);
      } catch (error) {
        console.error("Error loading active doctor consultation:", error);
        setSendError("Murojaat tarixini yuklashda xatolik yuz berdi.");
      } finally {
        setLoadingHistory(false);
      }
    };

    void loadActiveConsultation();
  }, [welcomeMessage]);

  useEffect(() => {
    if (!consultationId || !isOpen) return;
    const refreshMessages = async () => {
      try {
        const response = await fetch("/api/patient/consultations/active", { cache: "no-store" });
        if (!response.ok) return;
        const result = await response.json();
        if (result.consultation?.id !== consultationId) return;
        const doctor = result.consultation.doctor as VerifiedDoctor | null;
        if (doctor) {
          setAssignedDoctorId(doctor.id);
          setSelectedDoctorId(doctor.id);
        } else {
          setAssignedDoctorId("");
          setSelectedDoctorId("");
        }
        setMessages([
          { role: "ai", text: welcomeMessage },
          ...(result.messages || []).map((message: { id: string; role: string; content: string }) => ({
            id: message.id,
            role: message.role === "user" ? "user" as const : "ai" as const,
            text: message.content,
          })),
        ]);
      } catch (error) {
        console.error("Error refreshing doctor consultation messages:", error);
      }
    };
    const intervalId = window.setInterval(refreshMessages, 15000);
    return () => window.clearInterval(intervalId);
  }, [consultationId, isOpen, welcomeMessage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener("open-ai-assistant", handleOpen);
    return () => window.removeEventListener("open-ai-assistant", handleOpen);
  }, []);

  const handleSend = async (message = input) => {
    const content = message.trim();
    if (!content || sending) return;
    if (!selectedDoctorId && !assignedDoctorId) {
      setSendError(t("selectDoctor"));
      return;
    }
    setSending(true);
    setSendError("");
    try {
      const response = await fetch("/api/patient/consultations/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, doctorId: selectedDoctorId }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(response.status === 401
          ? "Xabar yuborish uchun avval profilingizga kiring."
          : "Xabar yuborilmadi. Qayta urinib ko'ring.");
      }
      setConsultationId(result.consultationId);
      if (result.doctor?.id) {
        setAssignedDoctorId(result.doctor.id);
        setSelectedDoctorId(result.doctor.id);
      }
      const sentMessage = result.message;

      setMessages((previous) => {
        if (previous.some((message) => message.id === sentMessage.id)) return previous;
        return [...previous, {
          id: sentMessage.id,
          role: "user",
          text: sentMessage.content
        }];
      });
      setInput("");
    } catch (error) {
      console.error("Error sending doctor consultation message:", error);
      setSendError(error instanceof Error ? error.message : "Xabar yuborilmadi. Qayta urinib ko'ring.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="fixed bottom-24 right-4 sm:right-6 lg:bottom-10 lg:right-10 z-[60]">
        <motion.button 
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => setIsOpen(!isOpen)}
          aria-label="Doctor bilan bog'lanish"
          className="w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 bg-gradient-to-tr from-cyan-400 to-pink-500 rounded-full flex items-center justify-center shadow-[0_0_30px_rgba(0,212,255,0.4)] group relative"
        >
          {isOpen ? <X className="text-white" size={24} /> : <Stethoscope className="text-white" size={24} />}
        </motion.button>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 lg:p-10 bg-background/80 backdrop-blur-xl pointer-events-auto"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full sm:max-w-3xl h-full sm:h-[min(780px,90vh)] flex flex-col relative"
            >
              <GlassCard className="relative flex flex-grow flex-col overflow-hidden rounded-none border border-cyan-300/40 bg-[#020b14]/95 p-0 shadow-[0_0_70px_rgba(0,212,255,0.12),0_0_110px_rgba(236,72,153,0.08)] sm:rounded-[30px]">
                <header className="relative shrink-0 overflow-hidden border-b border-cyan-300/30 bg-[radial-gradient(ellipse_at_15%_0%,rgba(0,212,255,0.18),transparent_55%),linear-gradient(110deg,rgba(0,212,255,0.06),rgba(2,11,20,0.96)_55%,rgba(236,72,153,0.12))] px-5 py-5 sm:px-7 sm:py-6">
                  <HeartPulse className="pointer-events-none absolute -right-3 -top-7 h-36 w-36 text-cyan-300/10 sm:h-48 sm:w-48" strokeWidth={1} />
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Yopish"
                    className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-pink-400/30 bg-[#061321]/70 text-white/80 transition hover:border-pink-300 hover:text-pink-200"
                  >
                    <X size={20} />
                  </button>

                  <div className="relative flex items-center gap-4 pr-11 sm:gap-5">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-cyan-300/50 bg-[#061a2a]/90 text-cyan-300 shadow-[0_0_28px_rgba(0,212,255,0.2)] sm:h-[76px] sm:w-[76px]">
                      <Stethoscope className="h-8 w-8 sm:h-10 sm:w-10" strokeWidth={1.6} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-lg font-black italic uppercase leading-tight tracking-tight text-white sm:text-2xl">
                        Urologga <span className="text-pink-400">bog&apos;lanish</span>
                      </h2>
                      <div className="mt-2 flex items-center gap-2 text-xs font-medium text-slate-300 sm:text-sm">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
                        {t("chatServiceLabel")}
                      </div>
                    </div>
                  </div>
                  <div className="relative mt-4 flex items-center gap-2 pl-1 text-[11px] text-cyan-100/70 sm:ml-[96px] sm:mt-2">
                    <MessageCircle size={14} className="text-cyan-300" />
                    <span>{t("messageSentToDoctor")}</span>
                  </div>
                </header>

                <div className="flex-grow space-y-5 overflow-y-auto bg-[radial-gradient(ellipse_at_50%_0%,rgba(0,212,255,0.035),transparent_65%)] px-4 py-5 sm:px-6 sm:py-7">
                  {messages.map((message, index) => (
                    <div
                      key={message.id || index}
                      className={`flex items-start gap-3 sm:gap-4 ${message.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      {message.role === "ai" && (
                        <div className="relative mt-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-cyan-400 bg-gradient-to-br from-cyan-300/20 to-[#061321] text-cyan-200 shadow-[0_0_18px_rgba(0,212,255,0.25)] sm:h-14 sm:w-14">
                          <Stethoscope size={24} />
                          <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#061321] bg-emerald-400" />
                        </div>
                      )}
                      <div className={`max-w-[88%] rounded-[22px] border p-4 sm:max-w-[78%] sm:p-5 ${
                        message.role === "user"
                          ? "rounded-tr-md border-cyan-300/30 bg-gradient-to-br from-cyan-400/20 to-blue-500/10 text-cyan-50"
                          : "rounded-tl-md border-cyan-300/20 bg-gradient-to-br from-[#0b1c2d] to-[#071421] text-slate-100 shadow-[0_8px_30px_rgba(0,0,0,0.2)]"
                      }`}>
                        <p className="whitespace-pre-wrap text-[13px] leading-relaxed sm:text-sm">{message.text}</p>
                        {message.role === "ai" && index === 0 && messages.length === 1 && (
                          <div className="mt-4 grid grid-cols-1 gap-2 border-t border-cyan-200/10 pt-3 sm:grid-cols-2">
                            {quickActions.map((action, actionIndex) => {
                              const Icon = action.icon;
                              return (
                                <button
                                  key={action.label}
                                  type="button"
                                  disabled={actionIndex !== 1 && (sending || loadingHistory || loadingDoctors || (!assignedDoctorId && !selectedDoctorId))}
                                  onClick={() => actionIndex === 1 ? router.push("/appointments") : void handleSend(action.message)}
                                  className="group flex min-h-11 items-center gap-2 rounded-full border border-cyan-400/25 bg-[#071b2c]/80 px-3 py-2 text-left text-[11px] font-medium text-slate-100 transition hover:border-pink-400/60 hover:bg-cyan-300/10 disabled:cursor-not-allowed disabled:opacity-50 sm:gap-2.5 sm:text-xs"
                                >
                                  <Icon
                                    size={17}
                                    className={actionIndex % 2 === 0 ? "shrink-0 text-cyan-300" : "shrink-0 text-pink-400"}
                                  />
                                  <span className="min-w-0 flex-1">{actionIndex === 1 ? t("bookAppointment") : action.label}</span>
                                  <span className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-pink-300">›</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {loadingHistory && (
                    <div className="flex justify-center py-2">
                      <Loader2 className="animate-spin text-cyan-300" size={20} />
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                <footer className="shrink-0 border-t border-cyan-300/20 bg-[#030d18]/95 px-4 pb-4 pt-3 sm:px-6 sm:pb-5">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="flex items-center gap-2 text-[10px] font-medium text-cyan-200/80 sm:text-xs">
                      <MessageCircle size={16} className="shrink-0 text-cyan-300" />
                      Xabar shifokor paneliga yuboriladi
                    </p>
                    <HeartPulse size={25} className="shrink-0 text-pink-400/80" />
                  </div>
                  {!assignedDoctorId ? (
                    <label className="mb-3 block space-y-1 text-[10px] text-slate-400">
                      <span>{t("chooseDoctor")}</span>
                      <select
                        value={selectedDoctorId}
                        onChange={(event) => setSelectedDoctorId(event.target.value)}
                        disabled={loadingDoctors || sending}
                        className="w-full rounded-xl border border-cyan-300/20 bg-[#071321] px-3 py-2 text-xs text-white outline-none focus:border-cyan-300/60 disabled:opacity-50"
                      >
                        <option value="">{loadingDoctors ? t("loadingDoctors") : t("chooseDoctor")}</option>
                        {doctors.map((doctor) => (
                          <option key={doctor.id} value={doctor.id}>
                            {doctor.full_name} · {doctor.specialty} · {doctor.experience_years ?? 0} · {t("verifiedBadge")}
                          </option>
                        ))}
                      </select>
                      {!loadingDoctors && doctors.length === 0 && (
                        <span className="block text-rose-300">{t("noVerifiedDoctors")}</span>
                      )}
                    </label>
                  ) : (
                    <p className="mb-3 text-[10px] text-cyan-100/70">
                      {t("assignedDoctor")}: {doctors.find((doctor) => doctor.id === assignedDoctorId)?.full_name || t("assignedDoctorUnknown")}
                    </p>
                  )}
                  <p className="mb-3 text-[10px] leading-relaxed text-cyan-100/70">{t("disclaimer")}</p>
                  <p className="mb-3 text-[10px] text-rose-300/80">{common("emergency")}</p>
                  {sendError && (
                    <p role="alert" className="mb-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{sendError}</p>
                  )}
                  <div className="flex items-center gap-3 rounded-full border border-cyan-400/50 bg-[#020912] p-1.5 pl-4 shadow-[0_0_22px_rgba(0,212,255,0.08)] transition focus-within:border-cyan-300 focus-within:shadow-[0_0_24px_rgba(0,212,255,0.18)]">
                    <MessageCircle size={17} className="shrink-0 text-cyan-300/80" />
                    <input
                      type="text"
                      value={input}
                      onChange={(event) => setInput(event.target.value)}
                      onKeyDown={(event) => event.key === "Enter" && void handleSend()}
                      placeholder={t("placeholder")}
                      disabled={sending || loadingHistory || loadingDoctors || (!assignedDoctorId && (!selectedDoctorId || doctors.length === 0))}
                      className="min-w-0 flex-grow bg-transparent py-3 text-sm text-white outline-none placeholder:text-slate-400 disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSend()}
                      disabled={sending || loadingHistory || loadingDoctors || !input.trim() || (!assignedDoctorId && !selectedDoctorId)}
                      aria-label="Xabarni yuborish"
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-cyan-500 text-[#03111d] shadow-[0_0_20px_rgba(0,212,255,0.28)] transition hover:scale-105 hover:from-cyan-300 hover:to-pink-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sending ? <Loader2 className="animate-spin" size={20} /> : <SendHorizontal size={21} />}
                    </button>
                  </div>
                </footer>
              </GlassCard>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
