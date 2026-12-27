/**
 * Content script entry point: detects <video> (incl. YouTube SPA navigation & Shadow DOM),
 * extracts platform captions (or receives live STT captions from background WS), translates via
 * background worker + LRU cache, and drives the closed Shadow DOM avatar & caption overlay.
 */
import {
  buildTimeline,
  mergeTimelines,
  type SignScript,
  type Timeline,
} from "@signbridge/sign-core";
import { DEFAULT_SETTINGS, type ExtMessage, type ExtensionSettings } from "../shared/types";
import { offlineTextToSignScript } from "../shared/translate";
import {
  findVideos,
  isYouTubeAdPlaying,
  pickPrimaryVideo,
  readActiveTextTrackCue,
  readYouTubeDomCaption,
} from "./captions";
import { createShadowOverlay, type OverlayController } from "./overlay";

declare global {
  interface Window {
    __signbridgeInjected?: boolean;
  }
}

if (!window.__signbridgeInjected) {
  window.__signbridgeInjected = true;
  void bootstrap();
}

async function sendMessage<T>(msg: ExtMessage): Promise<T | null> {
  try {
    return (await chrome.runtime.sendMessage(msg)) as T;
  } catch {
    return null;
  }
}

async function bootstrap(): Promise<void> {
  let settings: ExtensionSettings =
    (await sendMessage<ExtensionSettings>({ type: "SB_GET_SETTINGS" })) ?? DEFAULT_SETTINGS;

  let overlay: OverlayController | null = null;
  let activeVideo: HTMLVideoElement | null = null;
  let lastCaptionKey = "";
  const scripts: SignScript[] = [];
  let timeline: Timeline = { signLanguage: settings.signLanguage, entries: [], duration: 0 };
  let liveCaptionMode = false;

  const updateSettings = async (patch: Partial<ExtensionSettings>) => {
    const updated = await sendMessage<ExtensionSettings>({ type: "SB_UPDATE_SETTINGS", patch });
    settings = updated ?? { ...settings, ...patch };
    overlay?.applySettings(settings);
  };

  const ensureOverlay = () => {
    if (overlay) return overlay;
    overlay = createShadowOverlay(settings, {
      onToggleAvatar: () => void updateSettings({ avatarVisible: !settings.avatarVisible }),
      onToggleCaptions: () => void updateSettings({ captionsVisible: !settings.captionsVisible }),
      onSpeedDelta: (delta) => {
        const next = Math.min(1.5, Math.max(0.5, Math.round((settings.speed + delta) * 10) / 10));
        void updateSettings({ speed: next });
        overlay?.setStatus(`Signing speed ${next.toFixed(1)}×`);
      },
    });
    overlay.mount();
    return overlay;
  };

  const translateAndQueue = async (
    text: string,
    tStart: number,
    tEnd: number,
    speaker?: string,
  ) => {
    const ov = ensureOverlay();
    ov.setCaption(text, speaker);
    const res = await sendMessage<{ script: SignScript }>({
      type: "SB_TRANSLATE_CAPTION",
      text,
      signLanguage: settings.signLanguage,
      tStart,
      tEnd,
    });
    const script =
      res?.script ?? offlineTextToSignScript(text, settings.signLanguage, tStart, tEnd);
    scripts.push(script);
    if (scripts.length > 40) scripts.shift();
    timeline = mergeTimelines(
      scripts.map((s) =>
        buildTimeline(s, { speed: settings.speed * (activeVideo?.playbackRate || 1) }),
      ),
    );
  };

  const attachVideo = (video: HTMLVideoElement) => {
    if (activeVideo === video) return;
    activeVideo = video;
    ensureOverlay();

    video.addEventListener("timeupdate", () => {
      if (!overlay || video !== activeVideo) return;
      const ad = isYouTubeAdPlaying();
      overlay.setAdPaused(ad);
      if (ad) return;

      const cue =
        readActiveTextTrackCue(video) ?? readYouTubeDomCaption(document, video.currentTime);
      if (cue) {
        liveCaptionMode = false;
        const key = `${cue.text}`;
        if (key !== lastCaptionKey) {
          lastCaptionKey = key;
          void translateAndQueue(cue.text, cue.tStart, cue.tEnd);
        }
      }
      const t = liveCaptionMode ? performance.now() / 1000 : video.currentTime;
      overlay.syncTimeline(timeline, scripts, t);
    });
  };

  const scanForVideo = () => {
    const v = pickPrimaryVideo(findVideos(document));
    if (v) attachVideo(v);
  };

  scanForVideo();

  // Watch YouTube SPA navigation & dynamic <video> insertion.
  window.addEventListener("yt-navigate-finish", () => {
    lastCaptionKey = "";
    scripts.length = 0;
    timeline = { signLanguage: settings.signLanguage, entries: [], duration: 0 };
    setTimeout(scanForVideo, 400);
  });

  const domObserver = new MutationObserver(() => {
    if (!activeVideo || !document.contains(activeVideo)) {
      scanForVideo();
      return;
    }
    if (!isYouTubeAdPlaying()) {
      const ytCue = readYouTubeDomCaption(document, activeVideo.currentTime);
      if (ytCue && ytCue.text !== lastCaptionKey) {
        lastCaptionKey = ytCue.text;
        void translateAndQueue(ytCue.text, ytCue.tStart, ytCue.tEnd);
      }
    }
  });
  domObserver.observe(document.documentElement, { childList: true, subtree: true });

  // Receive live captions / SignScript / setting updates from the background service worker.
  chrome.runtime.onMessage.addListener((msg: ExtMessage) => {
    if (msg.type === "SB_UPDATE_SETTINGS") {
      settings = { ...settings, ...msg.patch };
      overlay?.applySettings(settings);
    } else if (msg.type === "SB_LIVE_EVENT") {
      const ev = msg.event;
      const ov = ensureOverlay();
      if (ev.type === "partial_caption" || ev.type === "final_caption") {
        liveCaptionMode = true;
        ov.setCaption(String(ev.text ?? ""), (ev.speaker_id as string | null) ?? null);
      } else if (ev.type === "sign_script" && ev.script) {
        const script = ev.script as SignScript;
        const now = performance.now() / 1000;
        const timed: SignScript = {
          ...script,
          source: { ...script.source, t_start: now, t_end: now + 3 },
        };
        scripts.push(timed);
        if (scripts.length > 40) scripts.shift();
        timeline = mergeTimelines(scripts.map((s) => buildTimeline(s, { speed: settings.speed })));
        ov.syncTimeline(timeline, scripts, now);
      } else if (ev.type === "degraded") {
        ov.setStatus(String(ev.message ?? "Captions-only mode"));
      }
    }
  });
}
