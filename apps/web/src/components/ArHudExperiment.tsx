"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@signbridge/ui";

export function ArHudExperiment() {
  const t = useTranslations("ar");
  const [xrSupported, setXrSupported] = useState<boolean | null>(null);
  const [hudActive, setHudActive] = useState(false);

  useEffect(() => {
    const nav = navigator as unknown as {
      xr?: { isSessionSupported?: (mode: string) => Promise<boolean> };
    };
    if (!nav.xr?.isSessionSupported) {
      setXrSupported(false);
      return;
    }
    void nav.xr
      .isSessionSupported("immersive-ar")
      .then(setXrSupported)
      .catch(() => setXrSupported(false));
  }, []);

  return (
    <div className="flex flex-col gap-5 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-5">
      <p role="status" className="font-semibold">
        {xrSupported === null ? t("checking") : xrSupported ? t("xrSupported") : t("xrFallback")}
      </p>
      <div className="flex gap-3">
        <Button onClick={() => setHudActive((v) => !v)} pressed={hudActive}>
          {hudActive ? t("stopHud") : t("startHud")}
        </Button>
      </div>
      {hudActive ? (
        <div className="rounded-xl border-2 border-yellow-400 bg-black p-6 text-yellow-200">
          <p className="text-sm font-bold">PSL: TOMORROW YOU COME CLASS</p>
          <p className="mt-2 text-2xl font-bold">Are you coming to class tomorrow?</p>
        </div>
      ) : null}
    </div>
  );
}
