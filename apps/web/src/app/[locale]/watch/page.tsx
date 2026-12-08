import { getTranslations, setRequestLocale } from "next-intl/server";
import { Disclaimer } from "@signbridge/ui";
import { VideoSignPlayer } from "@/components/VideoSignPlayer";

export default async function WatchPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "watch" });
  const c = await getTranslations({ locale, namespace: "common" });

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-[var(--sb-muted)]">{t("intro")}</p>
      </header>
      <VideoSignPlayer />
      <Disclaimer>{c("disclaimer")}</Disclaimer>
    </div>
  );
}
