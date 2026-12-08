import { defineRouting } from "next-intl/routing";

export const LOCALES = ["en", "ur", "ps"] as const;
export type Locale = (typeof LOCALES)[number];
export const RTL_LOCALES: ReadonlySet<Locale> = new Set(["ur", "ps"]);

export function dirFor(locale: string): "rtl" | "ltr" {
  return RTL_LOCALES.has(locale as Locale) ? "rtl" : "ltr";
}

export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: "en",
});
