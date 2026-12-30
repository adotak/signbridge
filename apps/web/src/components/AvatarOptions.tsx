"use client";

import { useTranslations } from "next-intl";
import { Toggle } from "@signbridge/ui";
import {
  changeLook,
  DEFAULT_LOOK,
  PEOPLE,
  SKINS,
  useAvatarLook,
  type Skin,
} from "@/lib/avatarLook";
import { Segmented } from "./controls";

/** Choose who signs, their skin tone, and whether hands are outlined. */
export function AvatarOptions() {
  const look = useAvatarLook() ?? DEFAULT_LOOK;
  const t = useTranslations("stage");
  return (
    <>
      <Segmented
        label={t("signer")}
        value={look.person}
        onChange={(person) => changeLook({ person })}
        options={PEOPLE.map((p) => ({ value: p, label: t(`people.${p}`) }))}
      />
      <fieldset>
        <legend className="mb-2 font-semibold">{t("skinTone")}</legend>
        <div className="flex gap-2">
          {(Object.keys(SKINS) as Skin[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-label={t(`skins.${k}`)}
              aria-pressed={look.skin === k}
              onClick={() => changeLook({ skin: k })}
              style={{ backgroundColor: SKINS[k] }}
              className={`h-11 w-11 rounded-full border-4 ${look.skin === k ? "border-[var(--sb-accent)]" : "border-[var(--sb-surface)]"}`}
            />
          ))}
        </div>
      </fieldset>
      <Toggle
        label={t("highlightHands")}
        checked={look.highlightHands}
        onChange={(highlightHands) => changeLook({ highlightHands })}
      />
    </>
  );
}
