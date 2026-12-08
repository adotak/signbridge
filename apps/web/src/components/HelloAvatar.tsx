"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { LiveRegion, Select, Slider, Toggle, Button } from "@signbridge/ui";
import type { AvatarRenderer, PosePreset } from "@signbridge/avatar";
import { SKIN_TONES } from "@signbridge/avatar";

const BACKGROUNDS = { cream: "#f4f1e8", dark: "#1c1f26", blue: "#dcecff" } as const;
type BgKey = keyof typeof BACKGROUNDS;
type SkinKey = keyof typeof SKIN_TONES;

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function HelloAvatar() {
  const t = useTranslations("avatar");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<AvatarRenderer | null>(null);

  const [supported, setSupported] = useState<boolean | null>(null);
  const [pose, setPose] = useState<PosePreset>("t-pose");
  const [bg, setBg] = useState<BgKey>("cream");
  const [skin, setSkin] = useState<SkinKey>("medium");
  const [highlight, setHighlight] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [brows, setBrows] = useState(0);
  const [fps, setFps] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");

  // Create the WebGL renderer once, client-side only.
  useEffect(() => {
    if (!webglAvailable()) {
      setSupported(false);
      return;
    }
    setSupported(true);
    let disposed = false;
    let ro: ResizeObserver | undefined;
    void import("@signbridge/avatar").then(({ createAvatarRenderer }) => {
      if (disposed || !canvasRef.current || !wrapRef.current) return;
      const r = createAvatarRenderer(canvasRef.current, {
        background: BACKGROUNDS.cream,
        pose: "t-pose",
        onFps: setFps,
      });
      rendererRef.current = r;
      const wrap = wrapRef.current;
      const resize = () => r.resize(wrap.clientWidth, wrap.clientHeight);
      resize();
      ro = new ResizeObserver(resize);
      ro.observe(wrap);
      setAnnouncement(t("ready", { pose: t("poses.t-pose") }));
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => rendererRef.current?.setPose(pose), [pose]);
  useEffect(() => rendererRef.current?.setBackground(BACKGROUNDS[bg]), [bg]);
  useEffect(() => rendererRef.current?.setAppearance({ skinTone: SKIN_TONES[skin] }), [skin]);
  useEffect(() => rendererRef.current?.setAppearance({ highlightHands: highlight }), [highlight]);
  useEffect(() => rendererRef.current?.setZoom(zoom), [zoom]);
  useEffect(() => rendererRef.current?.avatar.face.setBrows(brows), [brows]);

  const poseLabel = t(`poses.${pose}`);

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">
        <div
          ref={wrapRef}
          className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border-2 border-[var(--sb-fg)]"
        >
          {supported === false ? (
            <p role="alert" className="p-6">
              {t("webglUnavailable")}
            </p>
          ) : (
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={t("canvasLabel", { pose: poseLabel })}
              data-testid="avatar-canvas"
              className="block h-full w-full"
            />
          )}
        </div>
        <p className="text-sm text-[var(--sb-muted)]" aria-hidden="true">
          {fps !== null ? t("fps", { fps }) : "\u00a0"}
        </p>
        <p className="text-sm">{t("stubNotice")}</p>
      </div>

      <section
        aria-labelledby="controls-title"
        className="flex flex-col gap-5 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-4"
      >
        <h2 id="controls-title" className="text-xl font-bold">
          {t("controls")}
        </h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">{t("pose")}</legend>
          <div className="flex gap-2">
            {(["t-pose", "neutral"] as const).map((p) => (
              <Button
                key={p}
                variant={pose === p ? "primary" : "secondary"}
                pressed={pose === p}
                onClick={() => {
                  setPose(p);
                  setAnnouncement(t("ready", { pose: t(`poses.${p}`) }));
                }}
              >
                {t(`poses.${p}`)}
              </Button>
            ))}
          </div>
        </fieldset>
        <Select<BgKey>
          label={t("background")}
          value={bg}
          onChange={setBg}
          options={(Object.keys(BACKGROUNDS) as BgKey[]).map((k) => ({
            value: k,
            label: t(`backgrounds.${k}`),
          }))}
        />
        <Select<SkinKey>
          label={t("skinTone")}
          value={skin}
          onChange={setSkin}
          options={(Object.keys(SKIN_TONES) as SkinKey[]).map((k) => ({
            value: k,
            label: t(`skinTones.${k}`),
          }))}
        />
        <Toggle
          label={t("highlightHands")}
          description={t("highlightHandsDesc")}
          checked={highlight}
          onChange={setHighlight}
        />
        <Slider
          label={t("zoom")}
          value={zoom}
          min={1}
          max={2.5}
          step={0.1}
          onChange={setZoom}
          format={(v) => `${v.toFixed(1)}×`}
        />
        <Slider
          label={t("brows")}
          value={brows}
          min={-1}
          max={1}
          step={0.1}
          onChange={setBrows}
          format={(v) => v.toFixed(1)}
        />
      </section>
      <LiveRegion message={announcement} />
    </div>
  );
}
