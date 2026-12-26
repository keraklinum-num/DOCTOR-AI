import { logServerError } from "@/lib/server-log";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminServiceClient } from "@/lib/admin-server";
import { writeAuditLog } from "@/lib/audit-server";
import { TelegramWebhookSchema, UuidSchema } from "@/lib/api-schemas";
import { parseJsonBody } from "@/lib/api-validation";

function matchesSecret(received: string | null, expected: string): boolean {
  if (!received) return false;
  const receivedBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return receivedBytes.length === expectedBytes.length && timingSafeEqual(receivedBytes, expectedBytes);
}

export async function POST(request: Request) {
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("Telegram webhook secret is not configured.");
    return NextResponse.json({ ok: false }, { status: 503 });
  }
  if (!matchesSecret(request.headers.get("x-telegram-bot-api-secret-token"), webhookSecret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const client = createAdminServiceClient();
  if (!client) return NextResponse.json({ ok: false }, { status: 503 });

  try {
    const parsed = await parseJsonBody(request, TelegramWebhookSchema);
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const update = parsed.data;
    const message = update.message || update.edited_message;
    if (!message?.reply_to_message) return NextResponse.json({ ok: true });

    const originalText = message.reply_to_message.text || "";
    const replyText = message.text?.trim() || "";
    const consultationMatch = originalText.match(/#id:([a-f0-9-]{36})/i);
    const telegramMatch = originalText.match(/🆔 \*\*TG ID:\*\* (\d+)/);
    if (!consultationMatch || !UuidSchema.safeParse(consultationMatch[1]).success || !replyText || replyText.length > 10000) {
      return NextResponse.json({ ok: true });
    }

    const { data: consultation, error: consultationError } = await client
      .from("consultations")
      .select("id, profile_id")
      .eq("id", consultationMatch[1])
      .maybeSingle();
    if (consultationError) {
      logServerError("Telegram webhook consultation lookup failed", consultationError);
      return NextResponse.json({ ok: false }, { status: 503 });
    }
    if (!consultation) return NextResponse.json({ ok: true });
    const telegramActorId = message.from?.id;
    if (!telegramActorId) return NextResponse.json({ ok: true });
    const { data: actor, error: actorError } = await client
      .from("profiles")
      .select("id, role")
      .eq("telegram_id", telegramActorId)
      .in("role", ["admin", "doctor"])
      .maybeSingle();
    if (actorError) {
      logServerError("Telegram webhook actor lookup failed", actorError);
      return NextResponse.json({ ok: false }, { status: 503 });
    }
    if (!actor) return NextResponse.json({ ok: true });
    if (actor.role === "doctor") {
      const { data: doctor, error: doctorError } = await client
        .from("doctors")
        .select("id")
        .eq("user_id", actor.id)
        .eq("status", "verified")
        .maybeSingle();
      if (doctorError) {
        logServerError("Telegram webhook doctor verification failed", doctorError);
        return NextResponse.json({ ok: false }, { status: 503 });
      }
      if (!doctor) return NextResponse.json({ ok: true });
    }
    if (actor.role === "doctor" && !consultation.profile_id) return NextResponse.json({ ok: true });
    if (actor.role === "doctor" && consultation.profile_id) {
      const { data: assignment, error: assignmentError } = await client
        .from("doctor_patient_assignments")
        .select("id")
        .eq("doctor_id", actor.id)
        .eq("patient_id", consultation.profile_id)
        .maybeSingle();
      if (assignmentError) {
        logServerError("Telegram webhook assignment lookup failed", assignmentError);
        return NextResponse.json({ ok: false }, { status: 503 });
      }
      if (!assignment) return NextResponse.json({ ok: true });
    }

    const { data: savedMessage, error } = await client
      .from("messages")
      .insert({ consultation_id: consultation.id, role: "assistant", content: replyText })
      .select("id")
      .single();
    if (error) {
      logServerError("Telegram webhook reply insert failed", error);
      return NextResponse.json({ ok: false }, { status: 503 });
    }
    if (consultation.profile_id) {
      try {
        await writeAuditLog(client, {
          actorId: actor.id,
          action: "write",
          targetUserId: consultation.profile_id,
          resource: `messages:${savedMessage.id}`,
        });
      } catch {
        return NextResponse.json({ ok: false }, { status: 503 });
      }
    }

    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (telegramMatch && token) {
      const telegramResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: telegramMatch[1], text: replyText }),
      });
      if (!telegramResponse.ok) {
        logServerError("Telegram reply delivery failed", telegramResponse.status);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("Telegram webhook processing failed", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
