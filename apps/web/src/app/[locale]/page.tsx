import { getTranslations, setRequestLocale } from "next-intl/server";
import { Disclaimer } from "@signbridge/ui";
import { Link } from "@/i18n/navigation";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "home" });
  const c = await getTranslations({ locale, namespace: "common" });

  return (
    <div className="flex flex-col gap-8 py-2 sm:gap-10 sm:py-5">
      <section
        aria-labelledby="hero-title"
        className="relative isolate grid overflow-hidden rounded-[2rem] border border-[var(--sb-border)] bg-[var(--sb-surface)] p-6 shadow-[0_24px_70px_rgba(22,54,43,0.10)] sm:p-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-8 lg:p-12"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-24 -top-32 -z-10 h-96 w-96 rounded-full bg-[var(--sb-accent-soft)] blur-3xl"
        />
        <div className="flex flex-col items-start gap-5">
          <h1
            id="hero-title"
            className="max-w-[16ch] text-balance text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl"
          >
            {t("title")}
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-[var(--sb-muted)] sm:text-xl">
            {t("tagline")}
          </p>
          <div className="pt-1">
            <Link
              href="/hello-avatar"
              className="inline-flex min-h-12 items-center gap-3 rounded-full bg-[var(--sb-accent)] px-6 py-3 font-bold text-[var(--sb-on-accent)] shadow-md transition-transform hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-offset-4"
            >
              {t("cta")}
              <span aria-hidden="true" className="inline-block text-xl rtl:rotate-180">
                →
              </span>
            </Link>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="relative mx-auto mt-8 flex aspect-[1.2] w-full max-w-md items-center justify-center lg:mt-0"
        >
          <div className="absolute h-56 w-56 rounded-full bg-[var(--sb-accent-soft)] sm:h-72 sm:w-72" />
          <div className="absolute h-40 w-40 translate-x-20 -translate-y-16 rounded-full bg-[var(--sb-coral-soft)] sm:translate-x-28" />
          <div className="relative w-full max-w-xs rotate-[-3deg] rounded-[2rem] border border-[var(--sb-border)] bg-[var(--sb-surface)] p-6 shadow-[0_24px_60px_rgba(22,54,43,0.16)] sm:p-8">
            <div className="mb-6 flex items-center justify-between">
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--sb-coral-soft)] text-4xl">
                💬
              </span>
              <span className="text-3xl font-semibold text-[var(--sb-muted)]">↔</span>
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--sb-accent-soft)] text-4xl">
                🤟
              </span>
            </div>
            <div className="space-y-3">
              <div className="h-3 w-4/5 rounded-full bg-[var(--sb-surface-soft)]" />
              <div className="h-3 w-3/5 rounded-full bg-[var(--sb-surface-soft)]" />
              <div className="mt-5 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--sb-accent)]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--sb-coral)]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--sb-accent)] opacity-50" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <Disclaimer>{c("disclaimer")}</Disclaimer>

      <section aria-labelledby="principles-title">
        <h2 id="principles-title" className="mb-4 text-2xl font-extrabold tracking-tight sm:mb-5">
          {t("principlesTitle")}
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          <li className="rounded-3xl border border-[var(--sb-border)] bg-[var(--sb-surface)] p-5 shadow-sm sm:p-6">
            <span aria-hidden="true" className="mb-4 inline-flex text-3xl">
              🫶
            </span>
            <p className="font-medium leading-relaxed">{t("principles.community")}</p>
          </li>
          <li className="rounded-3xl border border-[var(--sb-border)] bg-[var(--sb-surface)] p-5 shadow-sm sm:p-6">
            <span aria-hidden="true" className="mb-4 inline-flex text-3xl">
              🤝
            </span>
            <p className="font-medium leading-relaxed">{t("principles.assistive")}</p>
          </li>
          <li className="rounded-3xl border border-[var(--sb-border)] bg-[var(--sb-surface)] p-5 shadow-sm sm:p-6">
            <span aria-hidden="true" className="mb-4 inline-flex text-3xl">
              🔒
            </span>
            <p className="font-medium leading-relaxed">{t("principles.privacy")}</p>
          </li>
        </ul>
      </section>

      <p className="rounded-2xl border border-dashed border-[var(--sb-border)] bg-[var(--sb-surface-soft)] p-4 text-sm text-[var(--sb-muted)]">
        {t("status")}
      </p>
    </div>
  );
}
