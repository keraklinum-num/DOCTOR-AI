"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { GlassCard } from "@/components/ui/GlassCard";
import { PremiumButton } from "@/components/ui/Button";

type Schedule = {
  id?: string;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
};

const weekdayKeys = [
  "weekday0", "weekday1", "weekday2", "weekday3", "weekday4", "weekday5", "weekday6",
] as const;

export default function DoctorScheduleEditor() {
  const t = useTranslations("DoctorPage");
  const [schedules, setSchedules] = React.useState<Schedule[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    fetch("/api/doctor/schedules", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(t("serviceUnavailable"));
        const data = await response.json() as Schedule[];
        if (active) setSchedules(data);
      })
      .catch((loadError: unknown) => {
        console.error("Doctor schedule request failed:");
        if (active) setError(t("serviceUnavailable"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t]);

  const update = (index: number, field: keyof Schedule, value: string) => {
    setSchedules((current) => current.map((schedule, scheduleIndex) => {
      if (scheduleIndex !== index) return schedule;
      return {
        ...schedule,
        [field]: field === "weekday" || field === "slot_minutes" ? Number(value) : value,
      };
    }));
    setSaved(false);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch("/api/doctor/schedules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schedules: schedules.map(({ weekday, start_time, end_time, slot_minutes }) => ({
            weekday, start_time, end_time, slot_minutes,
          })),
        }),
      });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error === "schedule_overlap" ? t("scheduleOverlap") : t("serviceUnavailable"));
      }
      setSchedules(await response.json() as Schedule[]);
      setSaved(true);
    } catch (saveError) {
      console.error("Doctor schedule update failed:");
      setError(saveError instanceof Error ? saveError.message : t("serviceUnavailable"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassCard className="mb-5 rounded-3xl border border-cyan-300/20 bg-[#030d18]/90 p-5 sm:p-7">
      <div className="mb-4">
        <h2 className="text-xl font-bold text-white">{t("scheduleTitle")}</h2>
        <p className="mt-1 text-sm text-cyan-200/80">{t("scheduleDescription")}</p>
      </div>
      {loading ? <p className="text-sm text-slate-400">{t("loading")}</p> : (
        <form onSubmit={save} className="space-y-4">
          {schedules.map((schedule, index) => (
            <div key={schedule.id || `schedule-${index}`} className="grid gap-3 rounded-2xl border border-cyan-200/10 bg-[#020a13]/60 p-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="space-y-1 text-xs text-slate-300">
                <span>{t("weekday")}</span>
                <select value={schedule.weekday} onChange={(event) => update(index, "weekday", event.target.value)} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13] px-3 py-2.5 text-sm text-white">
                  {weekdayKeys.map((key, weekday) => <option key={key} value={weekday}>{t(key)}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs text-slate-300">
                <span>{t("scheduleStart")}</span>
                <input required type="time" value={schedule.start_time.slice(0, 5)} onChange={(event) => update(index, "start_time", event.target.value)} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13] px-3 py-2.5 text-sm text-white" />
              </label>
              <label className="space-y-1 text-xs text-slate-300">
                <span>{t("scheduleEnd")}</span>
                <input required type="time" value={schedule.end_time.slice(0, 5)} onChange={(event) => update(index, "end_time", event.target.value)} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13] px-3 py-2.5 text-sm text-white" />
              </label>
              <label className="space-y-1 text-xs text-slate-300">
                <span>{t("slotMinutes")}</span>
                <input required type="number" min="5" max="240" step="1" value={schedule.slot_minutes} onChange={(event) => update(index, "slot_minutes", event.target.value)} className="w-full rounded-xl border border-cyan-200/15 bg-[#020a13] px-3 py-2.5 text-sm text-white" />
              </label>
              <button type="button" onClick={() => setSchedules((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={t("removeSchedule")} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-300/15 px-3 py-2 text-sm text-rose-200 transition hover:bg-rose-400/10">
                <Trash2 size={16} />{t("removeSchedule")}
              </button>
            </div>
          ))}
          <div className="flex flex-wrap gap-3">
            <PremiumButton type="button" variant="ghost" onClick={() => setSchedules((current) => [
              ...current,
              { weekday: 1, start_time: "09:00", end_time: "17:00", slot_minutes: 30 },
            ])}>
              <Plus size={16} className="mr-2" />{t("addSchedule")}
            </PremiumButton>
            <PremiumButton type="submit" disabled={saving}>
              {saving ? t("saving") : t("saveSchedule")}
            </PremiumButton>
          </div>
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          {saved && <p role="status" className="text-sm text-emerald-300">{t("scheduleSaved")}</p>}
        </form>
      )}
    </GlassCard>
  );
}
