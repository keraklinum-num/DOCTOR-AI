import "server-only";
import { logServerError } from "@/lib/server-log";
import type { SupabaseClient } from "@supabase/supabase-js";

type AppointmentNotice = {
  id: string;
  patient_id: string;
  doctor_id: string;
  starts_at: string;
  notification_locale: "uz" | "ru" | "en";
};

const notices = {
  uz: {
    booked: (time: string) => `Qabul tasdiqlandi. Vaqt: ${time} (Toshkent vaqti).`,
    cancelled: (time: string) => `Qabul bekor qilindi. Vaqt: ${time} (Toshkent vaqti).`,
    reminder: (time: string) => `Eslatma: qabulingizga 1 soat qoldi. Vaqt: ${time} (Toshkent vaqti).`,
  },
  ru: {
    booked: (time: string) => `Запись подтверждена. Время: ${time} (время Ташкента).`,
    cancelled: (time: string) => `Запись отменена. Время: ${time} (время Ташкента).`,
    reminder: (time: string) => `Напоминание: до приёма остался 1 час. Время: ${time} (время Ташкента).`,
  },
  en: {
    booked: (time: string) => `Appointment confirmed. Time: ${time} (Tashkent time).`,
    cancelled: (time: string) => `Appointment cancelled. Time: ${time} (Tashkent time).`,
    reminder: (time: string) => `Reminder: your appointment is in 1 hour. Time: ${time} (Tashkent time).`,
  },
};

function formatTashkentTime(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export async function notifyAppointmentParticipants(
  client: SupabaseClient,
  appointment: AppointmentNotice,
  kind: "booked" | "cancelled" | "reminder",
): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error("Appointment Telegram notification skipped: bot token is not configured.");
    return;
  }

  const { data: profiles, error } = await client
    .from("profiles")
    .select("id, telegram_id, notifications_enabled")
    .in("id", [appointment.patient_id, appointment.doctor_id]);
  if (error) {
    logServerError("Appointment notification recipients lookup failed", error);
    return;
  }

  const text = notices[appointment.notification_locale][kind](formatTashkentTime(appointment.starts_at));
  for (const profile of profiles || []) {
    if (!profile.notifications_enabled || !profile.telegram_id) continue;
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: profile.telegram_id, text }),
      });
      const result = await response.json() as { ok?: boolean; description?: string };
      if (!response.ok || !result.ok) {
        logServerError("Appointment Telegram notification failed", { status: response.status });
      }
    } catch (sendError) {
      logServerError("Appointment Telegram notification request failed", sendError);
    }
  }
}
