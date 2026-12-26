import { getTranslations } from "next-intl/server";
import { MainLayout } from "@/components/layout/MainLayout";

export default async function ForbiddenAdmin() {
  const t = await getTranslations("AdminPage");

  return (
    <MainLayout>
      <div className="flex min-h-[70vh] items-center justify-center">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
          <h1 className="text-xl font-bold text-white">{t("forbiddenTitle")}</h1>
          <p className="mt-2 text-sm text-slate-400">{t("forbiddenDescription")}</p>
        </div>
      </div>
    </MainLayout>
  );
}
