"use client";
import React, { useState } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { YandexMap } from "@/components/map/YandexMap";
import { Search, MapPin, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { features } from "@/lib/features";

export default function MapPage() {
  const t = useTranslations("MapPage");
  const [activeFilter, setActiveFilter] = useState("hospitals");
  const allFilterKeys = ["hospitals", "clinics", "pharmacies", "emergency", "laboratories", "dental"] as const;
  const filterKeys = features.emergencyMap
    ? allFilterKeys
    : ["hospitals", "clinics", "pharmacies", "laboratories", "dental"] as const;

  return (
    <MainLayout>
      <div className="flex flex-col gap-4 h-[calc(100vh-140px)]">
        <header className="flex flex-col items-center gap-3 px-2 text-center">
          <h1 className="text-xl font-bold flex items-center gap-2">
            <MapPin className="text-primary" size={20} /> {t("title")}
          </h1>
          <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar justify-start md:justify-center w-full px-4">
            {filterKeys.slice(0, 4).map((f) => (
              <button
                key={f}
                onClick={() => setActiveFilter(f)}
                className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap ${
                  activeFilter === f ? "bg-primary text-background shadow-[0_0_15px_rgba(0,212,255,0.3)]" : "bg-white/5 text-white/50 hover:bg-white/10"
                }`}
              >
                {t(f)}
              </button>
            ))}
          </div>
        </header>

        <GlassCard className="flex-grow p-0 overflow-hidden relative border-primary/20">
          <YandexMap />

          <div className="absolute top-4 left-4 right-4 flex gap-2">
            <div className="flex-grow relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={18} />
              <input 
                type="text" 
                placeholder={t("searchPlaceholder")}
                className="w-full bg-black/40 backdrop-blur-md border border-white/10 rounded-xl py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:border-primary/50 transition-all font-light"
              />
            </div>
          </div>

          {features.emergencyMap && (
            <a href="tel:103" aria-label={t("emergency")} className="absolute bottom-6 right-6 w-14 h-14 bg-emergency rounded-full flex items-center justify-center shadow-[0_0_20px_#FF1744] hover:scale-110 active:scale-95 transition-all group">
              <ShieldAlert className="text-white group-hover:animate-pulse" size={28} />
            </a>
          )}
        </GlassCard>
      </div>
    </MainLayout>
  );
}
