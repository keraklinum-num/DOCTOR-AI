import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();

const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").origin;
  } catch {
    return "";
  }
})();

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline' https://telegram.org https://*.telegram.org https://api-maps.yandex.ru https://*.yandex.ru https://*.yandex.net https://*.yandex.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.yandex.ru https://*.yandex.net",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${supabaseOrigin} https://*.supabase.co https://*.telegram.org https://*.yandex.ru https://*.yandex.net https://*.yandex.com`,
  `connect-src 'self' ${supabaseOrigin} wss://*.supabase.co https://*.supabase.co https://api.telegram.org https://telegram.org https://*.telegram.org https://api-maps.yandex.ru https://*.yandex.ru https://*.yandex.net https://*.yandex.com`,
  `frame-src 'self' ${supabaseOrigin} https://web.telegram.org https://*.telegram.org https://*.supabase.co`,
  "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  allowedDevOrigins: ["192.168.100.224"],
  experimental: {
    authInterrupts: true,
  },
  async headers() {
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
    ];
    if (process.env.NODE_ENV === "production") {
      securityHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      });
    }

    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default withNextIntl(nextConfig);
