import { getTranslations } from "next-intl/server";
import { MainLayout } from "@/components/layout/MainLayout";
import { GlassCard } from "@/components/ui/GlassCard";

type LegalNamespace = "LegalTerms" | "LegalPrivacy";
const sections = ["service", "medical", "data", "purpose", "access", "retention", "rights", "contact"] as const;

// Yurist tomonidan ko'rib chiqilishi kerak
export async function LegalDocumentPage({ namespace }: { namespace: LegalNamespace }) {
  const t = await getTranslations(namespace);

  return (
    <MainLayout>
      <main className="mx-auto w-full max-w-4xl space-y-5 pb-8">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="text-sm text-white/50">{t("updated")}</p>
          <p className="text-white/70">{t("intro")}</p>
        </header>
        {sections.map((section) => (
          <GlassCard key={section} className="space-y-2 p-5">
            <h2 className="text-lg font-semibold">{t(`${section}Title`)}</h2>
            <p className="whitespace-pre-line text-sm leading-6 text-white/70">{t(`${section}Text`)}</p>
          </GlassCard>
        ))}
      </main>
    </MainLayout>
  );
}
