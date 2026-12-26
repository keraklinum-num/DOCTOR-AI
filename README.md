# Full Web App

## Supabase setup

1. Copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. For a new Supabase project, initialize the tables with `supabase/schema.sql`.
4. Set `SUPABASE_SERVICE_ROLE_KEY` and a private, randomly generated `ADMIN_SESSION_SECRET` (at least 32 bytes). Keep both server-side and never expose them with a `NEXT_PUBLIC_` prefix.
5. For Telegram integration, set the server-only `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`. Configure Telegram's webhook to send the same webhook secret in its `X-Telegram-Bot-Api-Secret-Token` header.
6. Review and apply the SQL files in `supabase/migrations/` in order using the Supabase SQL editor. Do not execute migration files from the app.
7. Provision admin and doctor account roles and passwords through a trusted process. The security migration hashes existing admin/doctor passwords.
8. The data-privacy migration creates the private `medical-documents` bucket (10 MiB limit, PDF/JPEG/PNG) and access policies. It is intentionally not run by the app.
9. Restart the Next.js development server.
