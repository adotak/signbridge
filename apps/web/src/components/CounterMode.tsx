"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { SignLang } from "@/lib/signData";
import { SignToText } from "./SignToText";
import { TextToSign } from "./TextToSign";
import { SignLangChoice } from "./Translator";

/** Two people, one screen: the signer on one side, the speaker on the other. */
export function CounterMode() {
  const t = useTranslations("counter");
  const [lang, setLang] = useState<SignLang>("PSL");
  return (
    <div className="flex flex-col gap-5">
      <SignLangChoice value={lang} onChange={setLang} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="signer-side" className="min-w-0">
          <h2 id="signer-side" className="mb-3 text-2xl font-bold">
            {t("signerSide")}
          </h2>
          <SignToText lang={lang} compact />
        </section>
        <section aria-labelledby="speaker-side" className="min-w-0">
          <h2 id="speaker-side" className="mb-3 text-2xl font-bold">
            {t("speakerSide")}
          </h2>
          <TextToSign lang={lang} compact />
        </section>
      </div>
    </div>
  );
}
