import { getTranslations, setRequestLocale } from "next-intl/server";
import { Disclaimer } from "@signbridge/ui";
import { HelloAvatar } from "@/components/HelloAvatar";

export default async function HelloAvatarPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "avatar" });
  const c = await getTranslations({ locale, namespace: "common" });
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-[var(--sb-muted)]">{t("intro")}</p>
      </header>
      <HelloAvatar />
      <Disclaimer>{c("disclaimer")}</Disclaimer>
    </div>
  );
}
