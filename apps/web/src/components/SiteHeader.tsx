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
    <header className="border-b-2 border-[var(--sb-fg)] bg-[var(--sb-surface)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="text-2xl font-bold">
          <span aria-hidden="true">🤟 </span>
          {t("appName")}
        </Link>
        <nav aria-label={t("nav.label")}>
          <ul className="flex gap-4">
            <li>
              <Link
                href="/"
                className="underline-offset-4 hover:underline"
                aria-current={pathname === "/" ? "page" : undefined}
              >
                {t("nav.home")}
              </Link>
            </li>
            <li>
              <Link
                href="/hello-avatar"
                className="underline-offset-4 hover:underline"
                aria-current={pathname === "/hello-avatar" ? "page" : undefined}
              >
                {t("nav.helloAvatar")}
              </Link>
            </li>
            <li>
              <Link
                href="/watch"
                className="underline-offset-4 hover:underline"
                aria-current={pathname === "/watch" ? "page" : undefined}
              >
                {t("nav.watch")}
              </Link>
            </li>
            <li>
              <Link
                href="/call"
                className="underline-offset-4 hover:underline"
                aria-current={pathname === "/call" ? "page" : undefined}
              >
                {t("nav.call")}
              </Link>
            </li>
            <li>
              <Link
                href="/counter"
                className="underline-offset-4 hover:underline"
                aria-current={pathname === "/counter" ? "page" : undefined}
              >
                {t("nav.counter")}
              </Link>
            </li>
          </ul>
        </nav>
        <label className="flex items-center gap-2">
          <span className="font-semibold">{t("language")}</span>
          <select
            value={locale}
            disabled={pending}
            onChange={(e) =>
              startTransition(() => router.replace(pathname, { locale: e.target.value }))
            }
            className="min-h-11 rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] px-2"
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
