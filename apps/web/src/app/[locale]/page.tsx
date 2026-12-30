import { getTranslations, setRequestLocale } from "next-intl/server";
import { Disclaimer } from "@signbridge/ui";
import { Translator } from "@/components/Translator";

const RECORDED_SIGNS = 775;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "home" });
  const c = await getTranslations({ locale, namespace: "common" });

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="max-w-3xl text-balance text-3xl font-extrabold tracking-tight sm:text-4xl">
          {t("title")}
        </h1>
        <p className="mt-2 max-w-2xl text-lg text-[var(--sb-muted)]">{t("tagline")}</p>
      </header>
      <Translator />
      <Disclaimer>{c("disclaimer")}</Disclaimer>
      <section aria-labelledby="about-signs" className="max-w-3xl">
        <h2 id="about-signs" className="mb-2 text-xl font-bold">
          {t("about")}
        </h2>
        <div className="flex flex-col gap-2 text-[var(--sb-muted)]">
          <p>{t("source", { count: RECORDED_SIGNS })}</p>
          <p>{t("limits")}</p>
          <p>{t("privacy")}</p>
        </div>
      </section>
    </div>
  );
}
