import { getTranslations, setRequestLocale } from "next-intl/server";
import { Disclaimer } from "@signbridge/ui";
import { SignDictionary } from "@/components/SignDictionary";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "dictionary" });
  const c = await getTranslations({ locale, namespace: "common" });

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t("title")}</h1>
        <p className="mt-1 max-w-2xl text-lg text-[var(--sb-muted)]">{t("intro")}</p>
      </header>
      <SignDictionary />
      <Disclaimer>{c("disclaimer")}</Disclaimer>
    </div>
  );
}
