"use client";
import React from "react";
import { MainLayout } from "../../components/layout/MainLayout";
import { 
  Activity,
  ArrowUpRight,
  Brain,
  FlaskConical,
  Heart,
  Pill,
  Stethoscope,
  type LucideIcon
} from "lucide-react";
import { useTranslations } from "next-intl";
import { motion } from "framer-motion";
import { useRouter } from "@/i18n/routing";

export default function HomePage() {
  const t = useTranslations("HomePage");
  const router = useRouter();

  const stickers: {
    icon: LucideIcon;
    color: string;
    position: string;
    delay: number;
    rotate: number;
    hideOnSmall?: boolean;
  }[] = [
    { icon: FlaskConical, color: "text-amber-300", position: "left-[8%] top-[18%] sm:left-[13%]", delay: 0.1, rotate: -12 },
    { icon: Heart, color: "text-rose-400", position: "right-[8%] top-[18%] sm:right-[13%]", delay: 0.25, rotate: 12 },
    { icon: Stethoscope, color: "text-cyan-300", position: "left-[3%] top-1/2 -translate-y-1/2", delay: 0.35, rotate: -8, hideOnSmall: true },
    { icon: Brain, color: "text-fuchsia-400", position: "right-[3%] top-1/2 -translate-y-1/2", delay: 0.45, rotate: 9, hideOnSmall: true },
    { icon: Pill, color: "text-yellow-300", position: "bottom-[9%] left-[7%] sm:left-[11%]", delay: 0.55, rotate: -18, hideOnSmall: true },
    { icon: Activity, color: "text-emerald-300", position: "bottom-[9%] right-[7%] sm:right-[11%]", delay: 0.65, rotate: 10, hideOnSmall: true },
  ];

  return (
    <MainLayout>
      <div className="-mx-2 flex min-h-[calc(100svh-190px)] w-[calc(100%+1rem)] max-w-7xl items-center justify-center py-4 sm:-mx-4 sm:w-[calc(100%+2rem)] md:-mx-6 md:w-[calc(100%+3rem)] lg:-mx-8 lg:w-[calc(100%+4rem)]">
        <section className="relative isolate flex min-h-[500px] w-full items-center justify-center overflow-hidden rounded-[32px] border border-cyan-300/15 bg-[radial-gradient(ellipse_at_50%_48%,rgba(0,212,255,0.12),transparent_35%),radial-gradient(ellipse_at_15%_0%,rgba(0,212,255,0.09),transparent_38%),radial-gradient(ellipse_at_100%_100%,rgba(217,70,239,0.1),transparent_38%),linear-gradient(145deg,#041321,#020a13_52%,#090a1b)] shadow-[inset_0_0_60px_rgba(0,212,255,0.025),0_0_60px_rgba(0,212,255,0.05)] sm:min-h-[600px]">
          <div className="pointer-events-none absolute inset-0 opacity-30 [background-image:linear-gradient(rgba(99,212,255,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(99,212,255,0.06)_1px,transparent_1px)] [background-size:42px_42px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300/10 sm:h-[440px] sm:w-[440px]" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-[390px] w-[390px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-fuchsia-300/10 sm:h-[560px] sm:w-[560px]" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-[280px] w-[280px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-400/10 blur-[90px] sm:h-[420px] sm:w-[420px]" />

          <div className="pointer-events-none absolute left-0 top-0 h-px w-1/3 bg-gradient-to-r from-cyan-300/0 via-cyan-300/80 to-cyan-300/0" />
          <div className="pointer-events-none absolute bottom-0 right-0 h-px w-1/3 bg-gradient-to-r from-fuchsia-400/0 via-fuchsia-400/80 to-fuchsia-400/0" />

          {stickers.map((sticker, index) => {
            const Icon = sticker.icon;
            return (
              <motion.div
                key={index}
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.65 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: [0, -8, 0],
                  rotate: [sticker.rotate - 4, sticker.rotate + 4, sticker.rotate - 4]
                }}
                transition={{
                  delay: sticker.delay,
                  opacity: { duration: 0.5 },
                  scale: { duration: 0.65, type: "spring" },
                  y: { duration: 5 + index % 4, repeat: Infinity, ease: "easeInOut" },
                  rotate: { duration: 7 + index % 3, repeat: Infinity, ease: "easeInOut" }
                }}
                className={`absolute z-10 ${sticker.position} ${sticker.hideOnSmall ? "hidden sm:flex" : "flex"} h-14 w-14 items-center justify-center rounded-[20px] border border-white/10 bg-[#071725]/75 shadow-[0_12px_35px_rgba(0,0,0,0.28)] backdrop-blur-xl sm:h-[68px] sm:w-[68px] sm:rounded-[22px]`}
              >
                <Icon className={`h-6 w-6 drop-shadow-[0_0_12px_currentColor] sm:h-8 sm:w-8 ${sticker.color}`} strokeWidth={1.8} />
                <span className={`pointer-events-none absolute inset-0 rounded-[inherit] border border-current opacity-20 blur-[1px] ${sticker.color}`} />
              </motion.div>
            );
          })}

          <div className="relative z-20 mx-auto flex w-full max-w-4xl flex-col items-center px-5 py-8 text-center sm:px-10 sm:py-12">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-300/[0.06] px-3 py-2 text-[9px] font-bold uppercase tracking-[0.16em] text-cyan-100/80 shadow-[0_0_24px_rgba(0,212,255,0.08)] sm:mb-6 sm:px-4 sm:text-[10px] sm:tracking-[0.24em]"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
              </span>
              Urolog Doctor <span className="text-cyan-300">•</span> Salomatlik platformasi
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, type: "spring" }}
              className="mb-4 flex h-14 w-14 items-center justify-center rounded-[20px] border border-cyan-200/30 bg-[linear-gradient(145deg,rgba(0,212,255,0.16),rgba(217,70,239,0.1))] text-cyan-200 shadow-[0_0_35px_rgba(0,212,255,0.16)] sm:mb-6 sm:h-[68px] sm:w-[68px] sm:rounded-[24px]"
            >
              <Stethoscope size={30} strokeWidth={1.6} className="drop-shadow-[0_0_10px_rgba(0,212,255,0.8)] sm:h-[34px] sm:w-[34px]" />
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, type: "spring", delay: 0.08 }}
              className="max-w-5xl bg-gradient-to-r from-white via-cyan-100 to-fuchsia-300 bg-clip-text text-3xl font-black uppercase italic leading-[1.02] tracking-[-0.055em] text-transparent drop-shadow-[0_0_24px_rgba(0,212,255,0.2)] sm:text-5xl sm:leading-[0.98] md:text-5xl lg:text-6xl"
            >
              {t("title")}
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.25 }}
              className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300/70 sm:mt-6 sm:text-base md:text-lg"
            >
              {t("description")}
            </motion.p>

            <div className="mt-6 flex flex-wrap justify-center gap-3 sm:mt-8">
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.4 }}
                whileHover={{ scale: 1.035, boxShadow: "0 0 35px rgba(0,212,255,0.3)" }}
                whileTap={{ scale: 0.98 }}
                onClick={() => router.push("/doctors")}
                className="pointer-events-auto inline-flex items-center gap-3 rounded-full border border-cyan-100/60 bg-gradient-to-r from-cyan-300 to-cyan-400 px-6 py-3.5 text-sm font-bold text-[#02111c] shadow-[0_0_28px_rgba(0,212,255,0.2)] transition sm:px-8"
              >
                {t("findDoctors")}
                <ArrowUpRight size={18} />
              </motion.button>
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.5 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => router.push("/appointments")}
                className="pointer-events-auto inline-flex items-center gap-3 rounded-full border border-cyan-100/25 bg-white/[0.04] px-6 py-3.5 text-sm font-semibold text-cyan-50 transition hover:border-cyan-100/50 hover:bg-white/[0.08] sm:px-8"
              >
                {t("bookAppointment")}
              </motion.button>
            </div>
            <p className="mt-4 max-w-2xl text-xs leading-relaxed text-slate-400">{t("aiDisclaimer")}</p>
          </div>
        </section>
      </div>
    </MainLayout>
  );
}
