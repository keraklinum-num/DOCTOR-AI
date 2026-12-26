"use client";
import React, { useState, useEffect } from "react";
import { GlassCard } from "../ui/GlassCard";
import { PremiumButton } from "../ui/Button";
import { motion, AnimatePresence } from "framer-motion";
import { User, Calendar, Phone, CheckCircle2, Sparkles, Activity, Lock, ShieldCheck, ArrowRight, MessageCircle } from "lucide-react";
import { Link } from "@/i18n/routing";
import { useTranslations } from "next-intl";

type PatientProfileResponse = {
  firstName?: string;
  lastName?: string;
  login?: string;
  age?: string | number;
  gender?: string;
  phone?: string;
  concerns?: string;
  telegram_id?: number;
  avatar_url?: string | null;
  theme?: string;
  notifications_enabled?: boolean;
  consentRequired?: boolean;
  role?: string;
};

type TelegramWebApp = {
  initData?: string;
  initDataUnsafe?: {
    user?: { first_name?: string; last_name?: string };
  };
  expand?: () => void;
};

function getTelegramWebApp(): TelegramWebApp | undefined {
  return (window as Window & { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
}

export const TelegramRegistration = () => {
  const t = useTranslations("PatientAuth");
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [consentRequired, setConsentRequired] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [step, setStep] = useState(1);
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    login: "",
    password: "",
    age: "",
    gender: "",
    phone: "",
    concerns: ""
  });

  useEffect(() => {
    const checkRegistration = async () => {
      localStorage.removeItem("user_profile");
      localStorage.removeItem("heallife_registered");
      const initData = getTelegramWebApp()?.initData || "";
      try {
        const response = await fetch("/api/patient/session", { cache: "no-store" });
        if (response.ok) {
          const profile = await response.json() as PatientProfileResponse;
          if (profile.role !== "patient") {
            setIsOpen(false);
            return;
          }
          if (profile.consentRequired) {
            setConsentRequired(true);
            setIsOpen(true);
          } else {
            setIsOpen(false);
          }
          return;
        }
        if (initData) {
          const telegramResponse = await fetch("/api/patient/telegram", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ initData }),
          });
          if (telegramResponse.ok) {
            const profile = await telegramResponse.json() as PatientProfileResponse;
            if (profile.consentRequired) {
              setConsentRequired(true);
              setIsOpen(true);
            }
            getTelegramWebApp()?.expand?.();
            return;
          }
        }
      } catch (error) {
        console.error("Could not verify the patient session:");
      }

      const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
      if (tgUser) {
        setFormData((previous) => ({
          ...previous,
          firstName: tgUser.first_name || "",
          lastName: tgUser.last_name || "",
        }));
      }
      setIsOpen(true);
    };

    void checkRegistration();
  }, []);

  useEffect(() => {
    const handleOpenLogin = () => {
      setIsLoginMode(true);
      setLoginError("");
      setIsOpen(true);
    };

    window.addEventListener("open-user-login", handleOpenLogin);
    return () => window.removeEventListener("open-user-login", handleOpenLogin);
  }, []);

  const handleLogin = async () => {
    if (!loginUsername.trim() || !loginPassword) {
      setLoginError("Iltimos, login va parolni kiriting.");
      return;
    }
    setLoading(true);
    setLoginError("");

    try {
      const response = await fetch("/api/patient/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: loginUsername.trim(), password: loginPassword }),
      });
      if (!response.ok) {
        setLoginError(response.status === 401 ? t("invalidCredentials") : t("serviceUnavailable"));
        return;
      }
      const profile = await response.json() as PatientProfileResponse;
      if (profile.consentRequired) {
        setConsentRequired(true);
        setIsOpen(true);
        return;
      }
      getTelegramWebApp()?.expand?.();
      setIsOpen(false);
    } catch {
      console.error("Login request failed:");
      setLoginError(t("serviceUnavailable"));
    } finally {
      setLoading(false);
    }
  };

  const handleComplete = async () => {
    setLoading(true);
    setLoginError("");
    const fullPhone = `+998${formData.phone}`;
    try {
      const response = await fetch("/api/patient/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          phone: fullPhone,
          age: formData.age ? parseInt(formData.age, 10) : null,
          initData: getTelegramWebApp()?.initData || "",
          consent: consentAccepted,
        }),
      });
      if (!response.ok) {
        setLoginError(response.status === 409
          ? t("registrationFailed")
          : response.status === 400 ? t("consentRequired") : t("serviceUnavailable"));
        return;
      }
      getTelegramWebApp()?.expand?.();
      setIsOpen(false);
    } catch {
      console.error("Error saving profile:");
      setLoginError(t("serviceUnavailable"));
    } finally {
      setLoading(false);
    }
  };

  const acceptExistingConsent = async () => {
    if (!consentAccepted || loading) return;
    setLoading(true);
    setLoginError("");
    try {
      const response = await fetch("/api/patient/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted: true }),
      });
      if (!response.ok) {
        setLoginError(t("serviceUnavailable"));
        return;
      }
      setConsentRequired(false);
      setIsOpen(false);
    } catch (error) {
      console.error("Could not save renewed consent:");
      setLoginError(t("serviceUnavailable"));
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] bg-background/80 backdrop-blur-xl flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      >
        <GlassCard className={`w-full p-0 border-primary/30 shadow-[0_30px_100px_rgba(0,212,255,0.2)] rounded-t-2xl sm:rounded-2xl ${
          consentRequired
            ? "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-md"
            : isLoginMode
            ? "max-w-5xl max-h-[calc(100dvh-1rem)] grid grid-cols-1 overflow-y-auto md:grid-cols-[0.9fr_1.1fr]"
            : "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-md"
        }`}>
          {isLoginMode && !consentRequired && (
            <section className="relative isolate flex flex-col justify-between overflow-hidden border-b border-primary/15 bg-[radial-gradient(ellipse_at_0%_0%,rgba(0,212,255,0.16),transparent_52%),radial-gradient(ellipse_at_100%_100%,rgba(217,70,239,0.12),transparent_48%),rgba(3,12,23,0.76)] p-6 sm:p-8 md:border-b-0 md:border-r">
              <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
              <div className="relative z-10">
                <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.06] px-3 py-2 text-[9px] font-bold uppercase tracking-[0.18em] text-cyan-100/80">
                  <Activity size={14} className="text-primary" />
                  Urolog Doctor · Admin
                </div>
                <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary shadow-[0_0_26px_rgba(0,212,255,0.18)]">
                  <ShieldCheck size={28} />
                </div>
                <h2 className="text-3xl font-black uppercase italic tracking-tight text-white sm:text-4xl">
                  Admin <span className="bg-gradient-to-r from-cyan-200 to-fuchsia-300 bg-clip-text text-transparent">Panel</span>
                </h2>
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-300/75">
                  Konsultatsiyalar va bemorlar faoliyatini boshqarish uchun alohida bo‘lim.
                </p>
                <div className="mt-6 grid gap-2">
                  <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs font-semibold text-slate-200">
                    <MessageCircle size={16} className="text-cyan-300" />
                    Konsultatsiyalar nazorati
                  </div>
                  <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs font-semibold text-slate-200">
                    <User size={16} className="text-fuchsia-300" />
                    Bemorlar boshqaruvi
                  </div>
                </div>
              </div>
              <div className="relative z-10 mt-6">
                <Link
                  href="/admin"
                  onClick={() => setIsOpen(false)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm font-bold text-cyan-100 transition hover:border-primary/60 hover:bg-primary/15"
                >
                  Admin panelga kirish
                  <ArrowRight size={16} />
                </Link>
                <p className="mt-3 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">
                  Faqat administratorlar uchun
                </p>
              </div>
            </section>
          )}
          <div className="min-w-0 p-4 sm:p-6 md:p-8">
          <div className="space-y-4 sm:space-y-6">
            
            {consentRequired ? (
              <div className="space-y-5">
                <div className="text-center">
                  <h2 className="text-xl font-bold">{t("consentTitle")}</h2>
                  <p className="mt-2 text-sm text-white/60">{t("consentDescription")}</p>
                </div>
                <ConsentAgreement
                  checked={consentAccepted}
                  onChange={setConsentAccepted}
                  consentText={t("consentText")}
                  termsText={t("termsLink")}
                  privacyText={t("privacyLink")}
                />
                {loginError && <p className="text-center text-xs text-red-500" role="alert">{loginError}</p>}
                <PremiumButton
                  variant="primary"
                  disabled={!consentAccepted || loading}
                  onClick={acceptExistingConsent}
                  className="w-full"
                >
                  {loading ? t("savingConsent") : t("acceptConsent")}
                </PremiumButton>
              </div>
            ) : isLoginMode ? (
              /* LOGIN VIEW */
              <div className="space-y-5">
                {/* Header */}
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 sm:w-16 sm:h-16 bg-primary/10 rounded-xl sm:rounded-2xl flex items-center justify-center mx-auto text-primary shadow-[0_0_20px_rgba(0,212,255,0.25)]">
                    <Lock size={24} className="sm:w-8 sm:h-8" />
                  </div>
                  <h2 className="text-lg sm:text-xl md:text-2xl font-black italic tracking-tighter uppercase">
                    Urolog Doctor <span className="text-primary truncate">Kirish</span>
                  </h2>
                  <p className="text-[10px] sm:text-xs text-white/40 uppercase tracking-widest font-bold">Muloqot qilish uchun tizimga kiring</p>
                </div>

                {/* Login Inputs */}
                <div className="space-y-4">
                  {/* Login (Username / Phone) Input */}
                  <div className="space-y-2">
                    <label className="text-[10px] uppercase font-bold text-white/40 ml-1">
                      Login
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                      <input 
                        type="text" 
                        placeholder="firdavs123"
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:border-primary outline-none transition-all"
                      />
                    </div>
                  </div>

                  {/* Password Input */}
                  <div className="space-y-2">
                    <label className="text-[10px] uppercase font-bold text-white/40 ml-1">
                      Parol
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                      <input 
                        type="password" 
                        placeholder="••••••••"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && handleLogin()}
                        className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:border-primary outline-none transition-all"
                      />
                    </div>
                  </div>

                  {loginError && (
                    <p className="text-xs text-red-500 font-semibold text-center mt-2 animate-pulse">
                      {loginError}
                    </p>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="space-y-4">
                  <PremiumButton 
                    variant="primary"
                    glow
                    disabled={loading || !loginUsername.trim() || !loginPassword}
                    onClick={handleLogin}
                    className="w-full py-4 text-sm font-bold shadow-[0_0_20px_rgba(30,170,255,0.3)]"
                  >
                    {loading ? "Yuklanmoqda..." : "Tizimga kirish"} <Sparkles size={16} className="ml-2" />
                  </PremiumButton>

                  <div className="text-center pt-2">
                    <button 
                      onClick={() => {
                        setIsLoginMode(false);
                        setLoginUsername("");
                        setLoginPassword("");
                        setLoginError("");
                      }}
                      className="text-xs text-primary hover:underline hover:text-white transition-colors"
                    >
                      Tizimda hisobingiz yo'qmi? Ro'yxatdan o'ting
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* REGISTRATION VIEW */
              <div className="space-y-4 sm:space-y-6">
                {/* Header */}
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 sm:w-16 sm:h-16 bg-primary/10 rounded-xl sm:rounded-2xl flex items-center justify-center mx-auto text-primary">
                    <Activity size={24} className="sm:w-8 sm:h-8" />
                  </div>
                  <h2 className="text-lg sm:text-xl md:text-2xl font-black italic tracking-tighter uppercase">
                    Urolog Doctor <span className="text-primary truncate">Verification</span>
                  </h2>
                  <p className="text-[10px] sm:text-xs text-white/40 uppercase tracking-widest font-bold">Urologiya xizmatlari uchun ro'yxatdan o'ting</p>
                </div>

                {/* Steps Progress */}
                <div className="flex gap-2 justify-center">
                  {[1, 2].map((s) => (
                    <div 
                      key={s} 
                      className={`h-1.5 rounded-full transition-all duration-500 ${step >= s ? "w-8 bg-primary" : "w-2 bg-white/10"}`} 
                    />
                  ))}
                </div>

                {/* Form Steps */}
                <div className="min-h-[220px]">
                  {step === 1 && (
                    <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="space-y-4 animate-fadeIn">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase font-bold text-white/40 ml-1">Ism</label>
                          <div className="relative">
                            <User className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                            <input 
                              type="text" 
                              placeholder="Firdavs"
                              value={formData.firstName}
                              onChange={(e) => {
                                setFormData({ ...formData, firstName: e.target.value });
                              }}
                              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:border-primary outline-none transition-all"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase font-bold text-white/40 ml-1">Familiya</label>
                          <div className="relative">
                            <User className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                            <input 
                              type="text" 
                              placeholder="Ilhomov"
                              value={formData.lastName}
                              onChange={(e) => {
                                setFormData({ ...formData, lastName: e.target.value });
                              }}
                              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:border-primary outline-none transition-all"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase font-bold text-white/40 ml-1">Yosh</label>
                          <div className="relative">
                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                            <input 
                              type="number" 
                              min="1"
                              max="100"
                              placeholder="25"
                              value={formData.age}
                              onChange={(e) => {
                                const val = parseInt(e.target.value);
                                if (isNaN(val)) {
                                  setFormData({ ...formData, age: "" });
                                } else if (val >= 0 && val <= 100) {
                                  setFormData({ ...formData, age: val.toString() });
                                }
                              }}
                              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:border-primary outline-none transition-all"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase font-bold text-white/40 ml-1">Jins</label>
                          <select 
                            value={formData.gender}
                            onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-sm focus:border-primary outline-none transition-all appearance-none"
                          >
                            <option value="" className="bg-black">Tanlang</option>
                            <option value="Erkak" className="bg-black">Erkak</option>
                            <option value="Ayol" className="bg-black">Ayol</option>
                          </select>
                        </div>
                      </div>

                      {/* Login Username Input */}
                      <div className="space-y-2">
                        <label className="text-[10px] uppercase font-bold text-white/40 ml-1">
                          Login (Foydalanuvchi nomi)
                        </label>
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                          <input 
                            type="text" 
                            placeholder="firdavs123"
                            value={formData.login}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^a-zA-Z0-9_]/g, '');
                              setFormData({ ...formData, login: val });
                            }}
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:border-primary outline-none transition-all"
                          />
                        </div>
                      </div>

                      {/* Phone Input */}
                      {(() => {
                        const namesFilled = !!(formData.firstName?.trim() && formData.lastName?.trim() && formData.login?.trim());
                        return (
                          <div className={`space-y-2 transition-all duration-300 ${!namesFilled ? 'opacity-40 pointer-events-none' : 'opacity-100'}`}>
                            <label className="text-[10px] uppercase font-bold text-white/40 ml-1">
                              Telefon raqam {!namesFilled && <span className="text-primary italic font-normal lowercase">(avval ism, familiya va loginni kiriting)</span>}
                            </label>
                            <div className="relative flex">
                              <div className="flex items-center gap-2 bg-white/10 border border-white/10 border-r-0 rounded-l-xl px-3 text-sm text-white/60 font-medium">
                                <Phone size={16} className="text-white/20" />
                                +998
                              </div>
                              <input 
                                type="tel" 
                                placeholder="91 045 12 22"
                                value={formData.phone}
                                disabled={!namesFilled}
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
                                  setFormData({ ...formData, phone: digits });
                                }}
                                className="w-full bg-white/5 border border-white/10 border-l-0 rounded-r-xl py-3 px-4 text-sm focus:border-primary outline-none transition-all disabled:cursor-not-allowed"
                              />
                            </div>
                          </div>
                        );
                      })()}

                      {/* Password Input (Visible only when phone number is written) */}
                      {formData.phone.length === 9 && (
                        <div className="space-y-2 animate-fadeIn duration-300">
                          <label className="text-[10px] uppercase font-bold text-white/40 ml-1">
                            Parol yarating <span className="text-primary normal-case font-normal">({t("passwordMinimum")})</span>
                          </label>
                          <div className="relative">
                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                            <input 
                              type="password" 
                              placeholder="••••••••"
                              value={formData.password}
                              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:border-primary outline-none transition-all"
                            />
                          </div>
                        </div>
                      )}

                      <ConsentAgreement
                        checked={consentAccepted}
                        onChange={setConsentAccepted}
                        consentText={t("consentText")}
                        termsText={t("termsLink")}
                        privacyText={t("privacyLink")}
                      />
                    </motion.div>
                  )}

                  {step === 2 && (
                    <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center py-8 space-y-4">
                      <div className="w-20 h-20 bg-primary/20 rounded-full flex items-center justify-center mx-auto text-primary">
                        <CheckCircle2 size={48} />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-xl font-bold">Tayyormisiz?</h3>
                        <p className="text-xs text-white/40">Ma'lumotlaringiz shifokorlar uchun maxfiy saqlanadi va urologiya mutaxassislari bilan bog'lanishda yordam beradi.</p>
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* Footer Buttons */}
                <div className="space-y-4">
                  {loginError && (
                    <p className="text-center text-xs font-semibold text-red-500" role="alert">
                      {loginError}
                    </p>
                  )}
                  <div className="flex gap-4">
                    {step > 1 && (
                      <PremiumButton 
                        variant="ghost" 
                        onClick={() => setStep(step - 1)}
                        className="flex-grow border-white/10"
                      >
                        Orqaga
                      </PremiumButton>
                    )}
                    {(() => {
                      const isStepValid = () => {
                        if (step === 1) return !!(formData.firstName.trim() && formData.lastName.trim() && formData.age && formData.gender && formData.login.trim().length >= 3 && formData.phone.length === 9 && formData.password.trim().length >= 8 && consentAccepted);
                        return true;
                      };
                      const isValid = isStepValid();
                      
                      return (
                        <PremiumButton 
                          variant={isValid ? "primary" : "ghost"}
                          glow={isValid}
                          onClick={() => {
                            if (isValid) {
                              step < 2 ? setStep(step + 1) : handleComplete();
                            }
                          }}
                          className={`flex-grow transition-all duration-300 ${!isValid ? "opacity-40 grayscale" : "shadow-[0_0_20px_rgba(30,170,255,0.3)]"}`}
                          disabled={!isValid || loading}
                        >
                          {loading ? "Yuklanmoqda..." : (step === 2 ? "Tasdiqlash" : "Keyingisi")} <Sparkles size={16} className="ml-2" />
                        </PremiumButton>
                      );
                    })()}
                  </div>

                  {step === 1 && (
                    <div className="text-center">
                      <button 
                        onClick={() => {
                          setIsLoginMode(true);
                          setFormData({
                            firstName: "",
                            lastName: "",
                            login: "",
                            password: "",
                            age: "",
                            gender: "",
                            phone: "",
                            concerns: ""
                          });
                        }}
                        className="text-xs text-primary hover:underline hover:text-white transition-colors"
                      >
                        Sizda allaqachon hisob bormi? Kirish
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          </div>
        </GlassCard>
      </motion.div>
    </AnimatePresence>
  );
};

function ConsentAgreement({
  checked,
  onChange,
  consentText,
  termsText,
  privacyText,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  consentText: string;
  termsText: string;
  privacyText: string;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
      <label className="flex items-start gap-2 text-white/80">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 accent-cyan-400"
        />
        <span>{consentText}</span>
      </label>
      <div className="flex gap-3 pl-6 text-cyan-300 underline">
        <Link href="/terms">{termsText}</Link>
        <Link href="/privacy">{privacyText}</Link>
      </div>
    </div>
  );
}
