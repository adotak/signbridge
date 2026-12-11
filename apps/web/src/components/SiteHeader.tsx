"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

const LOCALE_NAMES: Record<string, string> = { en: "English", ur: "اردو", ps: "پښتو" };

export function SiteHeader() {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--sb-border)] bg-[var(--sb-surface)]/90 shadow-sm backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-5 gap-y-2 px-4 py-3">
        <Link
          href="/"
          className="order-1 inline-flex min-h-11 items-center gap-2 rounded-full pe-3 text-xl font-extrabold tracking-tight text-[var(--sb-accent-strong)] focus-visible:outline-offset-4 sm:text-2xl"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--sb-accent-soft)] text-xl"
          >
            🤟
          </span>
          {t("appName")}
        </Link>
        <nav
          aria-label={t("nav.label")}
          className="order-3 w-full pb-1 md:order-2 md:w-auto md:max-w-[58%]"
        >
          <ul className="flex flex-wrap gap-1">
            <li>
              <Link
                href="/"
                className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium transition-colors hover:bg-[var(--sb-accent-soft)] focus-visible:outline-offset-1 ${
                  pathname === "/"
                    ? "bg-[var(--sb-accent-soft)] font-bold text-[var(--sb-accent-strong)]"
                    : "text-[var(--sb-muted)]"
                }`}
                aria-current={pathname === "/" ? "page" : undefined}
              >
                {t("nav.home")}
              </Link>
            </li>
            <li>
              <Link
                href="/hello-avatar"
                className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium transition-colors hover:bg-[var(--sb-accent-soft)] focus-visible:outline-offset-1 ${
                  pathname === "/hello-avatar"
                    ? "bg-[var(--sb-accent-soft)] font-bold text-[var(--sb-accent-strong)]"
                    : "text-[var(--sb-muted)]"
                }`}
                aria-current={pathname === "/hello-avatar" ? "page" : undefined}
              >
                {t("nav.helloAvatar")}
              </Link>
            </li>
            <li>
              <Link
                href="/watch"
                className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium transition-colors hover:bg-[var(--sb-accent-soft)] focus-visible:outline-offset-1 ${
                  pathname === "/watch"
                    ? "bg-[var(--sb-accent-soft)] font-bold text-[var(--sb-accent-strong)]"
                    : "text-[var(--sb-muted)]"
                }`}
                aria-current={pathname === "/watch" ? "page" : undefined}
              >
                {t("nav.watch")}
              </Link>
            </li>
            <li>
              <Link
                href="/call"
                className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium transition-colors hover:bg-[var(--sb-accent-soft)] focus-visible:outline-offset-1 ${
                  pathname === "/call"
                    ? "bg-[var(--sb-accent-soft)] font-bold text-[var(--sb-accent-strong)]"
                    : "text-[var(--sb-muted)]"
                }`}
                aria-current={pathname === "/call" ? "page" : undefined}
              >
                {t("nav.call")}
              </Link>
            </li>
            <li>
              <Link
                href="/counter"
                className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium transition-colors hover:bg-[var(--sb-accent-soft)] focus-visible:outline-offset-1 ${
                  pathname === "/counter"
                    ? "bg-[var(--sb-accent-soft)] font-bold text-[var(--sb-accent-strong)]"
                    : "text-[var(--sb-muted)]"
                }`}
                aria-current={pathname === "/counter" ? "page" : undefined}
              >
                {t("nav.counter")}
              </Link>
            </li>
          </ul>
        </nav>
        <label className="order-2 flex min-h-11 items-center gap-2 rounded-full border border-[var(--sb-border)] bg-[var(--sb-surface)] px-3 text-sm md:order-3">
          <span className="font-semibold text-[var(--sb-muted)]">{t("language")}</span>
          <select
            value={locale}
            disabled={pending}
            onChange={(e) =>
              startTransition(() => router.replace(pathname, { locale: e.target.value }))
            }
            className="min-h-11 cursor-pointer bg-transparent font-semibold text-[var(--sb-fg)] outline-none"
          >
            {routing.locales.map((l) => (
              <option key={l} value={l} lang={l}>
                {LOCALE_NAMES[l]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </header>
  );
}
