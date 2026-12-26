import type { Metadata } from "next";
import "../globals.css";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "../../i18n/routing";
import Script from "next/script";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const descriptions = {
    uz: "Tasdiqlangan urologlar bilan maslahat va qabulga yozilish.",
    ru: "Консультации и запись к подтверждённым урологам.",
    en: "Consultations and appointments with verified urologists.",
  };
  return {
    title: "Urolog Doctor",
    description: descriptions[locale as keyof typeof descriptions] || descriptions.en,
  };
}

import { TelegramRegistration } from "../../components/auth/TelegramRegistration";

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as any)) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html
      lang={locale}
      className="h-full antialiased dark"
      suppressHydrationWarning
    >
      <head>
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="afterInteractive"
        />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground" suppressHydrationWarning>
        <NextIntlClientProvider messages={messages}>
          <TelegramRegistration />
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
