"use client";

import { useTranslations } from "next-intl";
import type { useSignCamera } from "@/hooks/useSignCamera";
import { Icon, PillButton } from "./controls";

/** Mirrored camera picture with the tracked hands, a hint, and the on/off button. */
export function CameraView({ camera }: { camera: ReturnType<typeof useSignCamera> }) {
  const t = useTranslations("camera");
  const { videoRef, overlayRef, status, signing, start, stop } = camera;
  const on = status === "on" || status === "starting";
  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-[#14231f] text-white">
        <video
          ref={videoRef}
          muted
          playsInline
          aria-label={t("picture")}
          className={`h-full w-full -scale-x-100 object-cover ${on ? "" : "invisible"}`}
        />
        <canvas
          ref={overlayRef}
          aria-hidden="true"
          className={`absolute inset-0 h-full w-full -scale-x-100 object-cover ${on ? "" : "invisible"}`}
        />
        {!on ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
            <p className="max-w-xs font-semibold">
              {status === "blocked" || status === "failed" ? t(status) : t("off")}
            </p>
            <PillButton onClick={() => void start()}>
              <Icon name="camera" /> {t("start")}
            </PillButton>
            <p className="max-w-xs text-sm text-white/80">{t("privacy")}</p>
          </div>
        ) : (
          <p
            role="status"
            data-testid="camera-hint"
            className={`absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full px-4 py-1 font-bold ${
              signing === "signing" ? "bg-[#ffd34d] text-black" : "bg-black/75 text-white"
            }`}
          >
            {status === "starting" ? t("starting") : t(signing)}
          </p>
        )}
      </div>
      {on ? (
        <PillButton variant="secondary" onClick={stop}>
          {t("stop")}
        </PillButton>
      ) : null}
    </div>
  );
}
