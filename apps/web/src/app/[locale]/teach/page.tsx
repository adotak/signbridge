import { getTranslations, setRequestLocale } from "next-intl/server";
import { Disclaimer } from "@signbridge/ui";
import { Link } from "@/i18n/navigation";
import { TeachSign } from "@/components/TeachSign";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "teach" });
  const c = await getTranslations({ locale, namespace: "common" });

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t("title")}</h1>
        <p className="mt-1 max-w-2xl text-lg text-[var(--sb-muted)]">{t("intro")}</p>
      </header>
      <TeachSign />
      <Link
        href="/collect"
        className="inline-flex min-h-11 w-fit items-center font-semibold text-[var(--sb-accent-strong)] underline"
      >
        {t("collectLink")}
      </Link>
      <Disclaimer>{c("disclaimer")}</Disclaimer>
    </div>
  );
}
