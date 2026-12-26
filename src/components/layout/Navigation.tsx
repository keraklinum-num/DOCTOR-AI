"use client";
import React from "react";
import { Link, usePathname } from "@/i18n/routing";
import { Home, Map as MapIcon, User, MessageSquare, BriefcaseMedical, Stethoscope } from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { useTranslations } from "next-intl";
import { adminRequest } from "@/lib/admin-client";
import { features } from "@/lib/features";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const Navigation = () => {
  const pathname = usePathname();
  const t = useTranslations("Navigation");
  const [accessRole, setAccessRole] = React.useState<{ role: "admin" | "doctor"; isDoctor: boolean } | null>(null);

  React.useEffect(() => {
    const refreshAdminRole = () => {
      adminRequest<{ role: "admin" | "doctor"; isDoctor: boolean }>("session")
        .then(setAccessRole)
        .catch(() => setAccessRole(null));
    };

    refreshAdminRole();
    window.addEventListener("admin-auth-changed", refreshAdminRole);
    return () => window.removeEventListener("admin-auth-changed", refreshAdminRole);
  }, []);

  if (pathname.startsWith("/admin") || (pathname.startsWith("/doctor") && pathname !== "/doctor/apply")) return null;

  const navItems = [
    { icon: Home, label: t("home"), href: "/" },
    { icon: MapIcon, label: t("map"), href: "/map" },
    { icon: MessageSquare, label: t("aiDoc"), href: "/ai" },
    { icon: BriefcaseMedical, label: t("health"), href: "/health" },
    ...(accessRole ? [{
      icon: BriefcaseMedical,
      label: accessRole.role === "doctor" ? t("doctor") : t("admin"),
      href: accessRole.role === "doctor" ? "/doctor" : "/admin",
    }] : []),
    ...(accessRole?.role === "admin" && accessRole.isDoctor ? [{
      icon: Stethoscope,
      label: t("doctor"),
      href: "/doctor",
    }] : []),
    { icon: User, label: t("profile"), href: "/profile" },
  ].filter((item) =>
    (item.href !== "/map" || features.map)
    && ((item.href !== "/admin" && item.href !== "/doctor") || accessRole !== null),
  );

  return (
    <nav className="fixed bottom-6 left-1/2 -translate-x-1/2 w-[90%] max-w-md z-50">
      <div className="glass rounded-2xl flex items-center justify-around p-2 border border-white/10 shadow-2xl">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          
          if (item.href === "/ai") {
            return (
              <button
                key={item.href}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  window.dispatchEvent(new Event('open-ai-assistant'));
                }}
                className="flex flex-col items-center gap-1 p-2 rounded-xl transition-all duration-300 relative text-white/50 hover:text-white/80 active:scale-95"
              >
                <Icon size={20} strokeWidth={2} />
                <span className="text-[10px] font-medium">{item.label}</span>
              </button>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center gap-1 p-2 rounded-xl transition-all duration-300 relative",
                isActive ? "text-primary scale-110" : "text-white/50 hover:text-white/80"
              )}
            >
              <Icon size={20} strokeWidth={isActive ? 2.5 : 2} />
              <span className="text-[10px] font-medium">{item.label}</span>
              {isActive && (
                <div className="absolute -top-1 w-1 h-1 bg-primary rounded-full shadow-[0_0_8px_#00D4FF]" />
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
