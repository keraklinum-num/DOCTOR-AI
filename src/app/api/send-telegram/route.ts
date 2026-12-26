import { logServerError } from "@/lib/server-log";
import { NextResponse } from 'next/server';
import { getAdminIdentity } from '@/lib/admin-server';
import { TelegramSendSchema } from '@/lib/api-schemas';
import { parseJsonBody } from '@/lib/api-validation';

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const auth = await getAdminIdentity();
    if (auth.unavailable) return NextResponse.json({ error: "service_unavailable" }, { status: 503 });
    if (!auth.identity) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (auth.identity.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

    const parsed = await parseJsonBody(request, TelegramSendSchema);
    if (!parsed.success) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    const { text, chatId } = parsed.data;

    const token = process.env.TELEGRAM_BOT_TOKEN;
    const finalChatId = chatId ?? process.env.TELEGRAM_CHAT_ID;
    if (!token) {
      console.error("Telegram bot token is not configured.");
      return NextResponse.json({ error: "service_unavailable" }, { status: 503 });
    }
    if (!finalChatId) return NextResponse.json({ error: "service_unavailable" }, { status: 503 });

    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: finalChatId,
        text: text.trim()
      }),
    });
    
    const result = await response.json();
    
    if (!result.ok) {
      logServerError("Telegram API send failed", response.status);
      return NextResponse.json({ error: "telegram_delivery_failed" }, { status: 502 });
    }
    
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("Error sending Telegram message", error);
    return NextResponse.json({ error: "service_unavailable" }, { status: 503 });
  }
}
