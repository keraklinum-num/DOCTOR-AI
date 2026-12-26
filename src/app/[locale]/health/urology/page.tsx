"use client";
import React from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";
import { 
  ArrowLeft, 
  Droplets, 
  ShieldCheck, 
  Activity, 
  Sparkles, 
  ClipboardCheck,
  Stethoscope
} from "lucide-react";
import { motion } from "framer-motion";
import { useRouter } from "@/i18n/routing";
import { useTranslations } from "next-intl";

export default function UrologyPage() {
  const router = useRouter();
  const t = useTranslations("Urology");

  const services = [
    { 
      title: t("kidneyHealth"), 
      desc: t("kidneyDesc"), 
      icon: Activity, 
      color: "text-blue-400" 
    },
    { 
      title: t("prostateCare"), 
      desc: t("prostateDesc"), 
      icon: ShieldCheck, 
      color: "text-primary" 
    },
    { 
      title: t("bladderHealth"), 
      desc: t("bladderDesc"), 
      icon: Droplets, 
      color: "text-accent" 
    }
  ];

  return (
    <MainLayout>
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* Header */}
        <header className="flex items-center gap-4">
          <button 
            onClick={() => router.back()}
            className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center hover:bg-white/10 transition-colors"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold">{t("title")}</h1>
            <p className="text-white/40 text-xs">{t("subtitle")}</p>
          </div>
        </header>

        {/* Hero Section */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <GlassCard variant="blue" className="p-8 relative overflow-hidden border-primary/20">
            <div className="absolute top-[-20%] right-[-10%] w-64 h-64 bg-primary/20 blur-[100px] rounded-full" />
            <div className="relative z-10 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/20 border border-primary/30 text-primary text-[10px] font-bold uppercase tracking-wider">
                <Sparkles size={12} /> {t("platformInfo")}
              </div>
              <p className="text-lg md:text-xl font-light leading-relaxed text-white/90">
                {t("description")}
              </p>
              <div className="flex flex-wrap gap-4 pt-2">
                <PremiumButton glow className="gap-2" onClick={() => router.push("/appointments")}>
                  <ClipboardCheck size={18} /> {t("bookConsultation")}
                </PremiumButton>
                <PremiumButton
                  variant="ghost" 
                  className="gap-2"
                  onClick={() => window.dispatchEvent(new Event('open-ai-assistant'))}
                >
                  <Stethoscope size={18} /> {t("aiAnalysis")}
                </PremiumButton>
              </div>
            </div>
          </GlassCard>
        </motion.div>

        {/* Services Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {services.map((service, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.1 }}
            >
              <GlassCard hover className="p-6 h-full flex flex-col gap-4 border-white/5 group">
                <div className={`w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center ${service.color} group-hover:scale-110 transition-transform`}>
                  <service.icon size={24} />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold">{service.title}</h3>
                  <p className="text-xs text-white/40 leading-relaxed">{service.desc}</p>
                </div>
              </GlassCard>
            </motion.div>
          ))}
        </div>

        {/* Information Section */}
        <GlassCard className="p-6 border-white/5 space-y-4">
          <h3 className="text-lg font-bold flex items-center gap-2">
             <Activity className="text-secondary" /> {t("whyMatters")}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-white/60 leading-relaxed">
            <p>
              {t("info1")}
            </p>
            <p>
              {t("info2")}
            </p>
          </div>
        </GlassCard>

        {/* Footer CTA */}
        <div className="text-center py-8 opacity-40">
           <p className="text-[10px] uppercase tracking-[0.2em]">Urolog Doctor</p>
        </div>
      </div>
    </MainLayout>
  );
}
