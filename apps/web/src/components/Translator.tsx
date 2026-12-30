"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { SignLang } from "@/lib/signData";
import { Icon, Segmented } from "./controls";
import { SignToText } from "./SignToText";
import { TextToSign } from "./TextToSign";

type Direction = "toSign" | "toText";

export function SignLangChoice({
  value,
  onChange,
}: {
  value: SignLang;
  onChange: (v: SignLang) => void;
}) {
  const t = useTranslations("translator");
  return (
    <Segmented<SignLang>
      label={t("signLanguage")}
      value={value}
      onChange={onChange}
      options={[
        { value: "PSL", label: t("psl") },
        { value: "ASL", label: t("asl") },
      ]}
    />
  );
}

export function Translator() {
  const t = useTranslations("translator");
  const [direction, setDirection] = useState<Direction>("toSign");
  const [lang, setLang] = useState<SignLang>("PSL");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<Direction>
          large
          label={t("direction")}
          value={direction}
          onChange={setDirection}
          options={[
            {
              value: "toSign",
              label: (
                <>
                  <Icon name="mic" /> {t("toSign")}
                </>
              ),
            },
            {
              value: "toText",
              label: (
                <>
                  <Icon name="camera" /> {t("toText")}
                </>
              ),
            },
          ]}
        />
        <SignLangChoice value={lang} onChange={setLang} />
      </div>
      {direction === "toSign" ? <TextToSign lang={lang} /> : <SignToText lang={lang} />}
    </div>
  );
}
