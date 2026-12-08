import { getTranslations, setRequestLocale } from "next-intl/server";
import { Disclaimer } from "@signbridge/ui";
import { Link } from "@/i18n/navigation";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "home" });
  const c = await getTranslations({ locale, namespace: "common" });

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="hero-title" className="flex flex-col gap-4">
        <h1 id="hero-title" className="text-4xl font-bold">
          {t("title")}
        </h1>
        <p className="max-w-3xl text-lg text-[var(--sb-muted)]">{t("tagline")}</p>
        <div>
          <Link
            href="/hello-avatar"
            className="inline-flex min-h-11 items-center rounded-lg bg-[var(--sb-accent)] px-5 py-2 font-semibold text-[var(--sb-on-accent)]"
          >
            {t("cta")}
          </Link>
        </div>
      </section>

      <Disclaimer>{c("disclaimer")}</Disclaimer>

      <section aria-labelledby="principles-title">
        <h2 id="principles-title" className="mb-3 text-2xl font-bold">
          {t("principlesTitle")}
        </h2>
        <ul className="list-disc space-y-2 ps-6">
          <li>{t("principles.community")}</li>
          <li>{t("principles.assistive")}</li>
          <li>{t("principles.privacy")}</li>
        </ul>
      </section>

      <p className="rounded-lg border-2 border-dashed border-[var(--sb-muted)] p-3 text-sm">
        {t("status")}
      </p>
    </div>
  );
}
