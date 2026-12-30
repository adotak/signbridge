/**
 * Closed Shadow DOM overlay for the signing avatar + accessible caption bar (Section 12 & 13).
 */
import type { AvatarRenderer, MotionLibrary } from "@signbridge/avatar";
import { MACHINE_SIGN_DISCLAIMER, type SignScript, type Timeline } from "@signbridge/sign-core";
import type { ContrastPreset, ExtensionSettings } from "../shared/types";

const CONTRAST_CSS: Record<ContrastPreset, { bg: string; fg: string; border: string }> = {
  high: { bg: "#000000", fg: "#fef08a", border: "#fde047" },
  standard: { bg: "#ffffff", fg: "#111111", border: "#111111" },
  inverted: { bg: "#ffffff", fg: "#000000", border: "#000000" },
};

export interface OverlayController {
  mount(parent?: HTMLElement): void;
  destroy(): void;
  applySettings(s: ExtensionSettings): void;
  setCaption(text: string, speaker?: string | null): void;
  setStatus(msg: string): void;
  syncTimeline(timeline: Timeline, scripts: SignScript[], currentTime: number): void;
  setAdPaused(paused: boolean): void;
}

export function createShadowOverlay(
  initialSettings: ExtensionSettings,
  callbacks: {
    onToggleAvatar: () => void;
    onToggleCaptions: () => void;
    onSpeedDelta: (delta: number) => void;
    loadAvatarModule?: () => Promise<typeof import("./avatar-loader")>;
  },
): OverlayController {
  let settings = { ...initialSettings };
  let host: HTMLDivElement | null = null;
  let shadow: ShadowRoot | null = null;
  let renderer: AvatarRenderer | null = null;
  let avatarPanel!: HTMLDivElement;
  let captionBar!: HTMLDivElement;
  let captionText!: HTMLParagraphElement;
  let glossBadge!: HTMLDivElement;
  let statusNode!: HTMLDivElement;
  let canvasEl!: HTMLCanvasElement;
  let adPaused = false;
  let avatarLoading = false;

  const loadAvatar = async () => {
    if (renderer || avatarLoading || !canvasEl) return;
    try {
      const ctx = canvasEl.getContext("webgl2") || canvasEl.getContext("webgl");
      if (!ctx) return;
    } catch {
      return;
    }
    avatarLoading = true;
    try {
      const mod = callbacks.loadAvatarModule
        ? await callbacks.loadAvatarModule()
        : await import(
            /* @vite-ignore */
            typeof chrome !== "undefined" && chrome.runtime?.getURL
              ? chrome.runtime.getURL("avatar-loader.js")
              : "./avatar-loader.js"
          );
      if (!host) return;
      const r = mod.createAvatarRenderer(canvasEl, {
        pose: "neutral",
        background: "#f4f1e8",
        appearance: { highlightHands: settings.highlightHands },
        ...(typeof chrome !== "undefined" && chrome.runtime?.getURL
          ? { modelUrl: chrome.runtime.getURL("avatars/bilal.glb") }
          : {}),
      });
      renderer = r;
      r.resize(260, 210);
      if (typeof chrome !== "undefined" && chrome.runtime?.getURL) {
        // Recorded signs. Without them the avatar rests while captions carry on.
        mod.MotionLibrary.load(chrome.runtime.getURL("signs"), "PSL")
          .then((library: MotionLibrary) => renderer === r && r.setLibrary(library))
          .catch(() => undefined);
      }
    } catch {
      // Fallback gracefully to gloss badge if WebGL/module load fails on a strict CSP page.
    } finally {
      avatarLoading = false;
    }
  };

  const renderSettings = () => {
    if (!shadow) return;
    avatarPanel.hidden = !settings.avatarVisible;
    captionBar.hidden = !settings.captionsVisible;
    const c = CONTRAST_CSS[settings.contrast];
    captionBar.style.background = c.bg;
    captionBar.style.color = c.fg;
    captionBar.style.borderColor = c.border;
    captionText.style.fontSize = `${settings.captionFontSize}px`;
    renderer?.setAppearance({ highlightHands: settings.highlightHands });
    if (settings.avatarVisible && !renderer) void loadAvatar();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!e.altKey) return;
    if (e.code === "KeyS") {
      e.preventDefault();
      callbacks.onToggleAvatar();
    } else if (e.code === "KeyC") {
      e.preventDefault();
      callbacks.onToggleCaptions();
    } else if (e.code === "ArrowUp") {
      e.preventDefault();
      callbacks.onSpeedDelta(0.1);
    } else if (e.code === "ArrowDown") {
      e.preventDefault();
      callbacks.onSpeedDelta(-0.1);
    }
  };

  return {
    mount(parent = document.documentElement) {
      if (host) return;
      host = document.createElement("div");
      host.setAttribute("data-signbridge-overlay", "true");
      host.style.cssText =
        "all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;";
      shadow = host.attachShadow({ mode: "closed" });

      const style = document.createElement("style");
      style.textContent = `
        * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
        .sb-avatar-panel {
          pointer-events: auto; position: fixed; right: 16px; bottom: 96px; width: 280px;
          background: #14171f; color: #ffffff; border: 2px solid #fde047; border-radius: 12px;
          overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.45);
        }
        .sb-header {
          display: flex; align-items: center; justify-content: space-between;
          padding: 6px 10px; background: #1f2430; cursor: move; font-size: 13px; font-weight: 700;
        }
        .sb-btn {
          min-width: 32px; min-height: 32px; border: 1px solid #fde047; border-radius: 6px;
          background: #0b4f9c; color: #fff; font-weight: 700; cursor: pointer; padding: 2px 8px;
        }
        .sb-btn:focus-visible { outline: 3px solid #ffbf00; outline-offset: 2px; }
        .sb-canvas { display: block; width: 100%; height: 210px; background: #f4f1e8; }
        .sb-gloss {
          padding: 6px 10px; font-size: 13px; font-weight: 700; background: #000; color: #fde047;
        }
        .sb-disclaimer {
          padding: 4px 10px; font-size: 11px; line-height: 1.3; background: #2a2310; color: #ffecb3;
        }
        .sb-caption-bar {
          pointer-events: auto; position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%);
          max-width: min(760px, calc(100vw - 32px)); width: 100%; min-height: 52px;
          border: 2px solid; border-radius: 10px; padding: 10px 14px;
        }
        .sb-caption-text {
          margin: 0; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 3;
          -webkit-box-orient: vertical; overflow: hidden;
        }
        .sb-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
      `;

      avatarPanel = document.createElement("div");
      avatarPanel.className = "sb-avatar-panel";
      avatarPanel.setAttribute("role", "region");
      avatarPanel.setAttribute("aria-label", "SignBridge signing avatar");

      const header = document.createElement("div");
      header.className = "sb-header";
      const title = document.createElement("span");
      title.textContent = `SignBridge (${settings.signLanguage})`;
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "sb-btn";
      closeBtn.setAttribute("aria-label", "Hide avatar (Alt+S)");
      closeBtn.textContent = "×";
      closeBtn.addEventListener("click", () => callbacks.onToggleAvatar());
      header.append(title, closeBtn);

      // Drag support via header
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origRight = 16;
      let origBottom = 96;
      header.addEventListener("pointerdown", (ev) => {
        if (ev.target === closeBtn) return;
        dragging = true;
        startX = ev.clientX;
        startY = ev.clientY;
        origRight = parseFloat(avatarPanel.style.right || "16");
        origBottom = parseFloat(avatarPanel.style.bottom || "96");
        header.setPointerCapture?.(ev.pointerId);
      });
      header.addEventListener("pointermove", (ev) => {
        if (!dragging) return;
        avatarPanel.style.right = `${Math.max(8, origRight - (ev.clientX - startX))}px`;
        avatarPanel.style.bottom = `${Math.max(80, origBottom - (ev.clientY - startY))}px`;
      });
      header.addEventListener("pointerup", () => {
        dragging = false;
      });

      canvasEl = document.createElement("canvas");
      canvasEl.className = "sb-canvas";
      canvasEl.setAttribute("role", "img");
      canvasEl.setAttribute("aria-label", "SignBridge 3D signing avatar");

      glossBadge = document.createElement("div");
      glossBadge.className = "sb-gloss";
      glossBadge.textContent = `${settings.signLanguage}: Ready`;

      const disclaimer = document.createElement("div");
      disclaimer.className = "sb-disclaimer";
      disclaimer.textContent = MACHINE_SIGN_DISCLAIMER;

      avatarPanel.append(header, canvasEl, glossBadge, disclaimer);

      captionBar = document.createElement("div");
      captionBar.className = "sb-caption-bar";
      captionBar.setAttribute("role", "region");
      captionBar.setAttribute("aria-label", "SignBridge captions");
      captionBar.setAttribute("aria-live", "polite");
      captionText = document.createElement("p");
      captionText.className = "sb-caption-text";
      captionText.textContent = "Waiting for captions…";
      captionBar.append(captionText);

      statusNode = document.createElement("div");
      statusNode.className = "sb-sr";
      statusNode.setAttribute("role", "status");
      statusNode.setAttribute("aria-live", "polite");

      shadow.append(style, avatarPanel, captionBar, statusNode);
      parent.appendChild(host);
      window.addEventListener("keydown", onKeyDown);
      renderSettings();
    },

    destroy() {
      window.removeEventListener("keydown", onKeyDown);
      renderer?.dispose();
      renderer = null;
      host?.remove();
      host = null;
      shadow = null;
    },

    applySettings(next) {
      settings = { ...next };
      renderSettings();
    },

    setCaption(text, speaker) {
      if (!captionText) return;
      captionText.textContent = speaker ? `${speaker}: ${text}` : text;
    },

    setStatus(msg) {
      if (statusNode) statusNode.textContent = msg;
    },

    setAdPaused(paused) {
      adPaused = paused;
      if (paused && glossBadge) {
        glossBadge.textContent = `${settings.signLanguage}: Paused (ad)`;
      }
    },

    syncTimeline(timeline, scripts, currentTime) {
      if (adPaused) return;
      if (renderer) {
        renderer.loadScripts(scripts);
        const state = renderer.syncTime(timeline, currentTime);
        const tok = state.entry?.token;
        if (tok && glossBadge) {
          glossBadge.textContent =
            tok.type === "sign"
              ? `${settings.signLanguage}: ${tok.gloss}`
              : tok.type === "fingerspell"
                ? `${settings.signLanguage}: FS:${tok.text}`
                : `${settings.signLanguage}: #${tok.value}`;
        }
        return;
      }
      const match = timeline.entries.find((e) => currentTime >= e.tStart && currentTime < e.tEnd);
      if (match && glossBadge) {
        const tok = match.token;
        glossBadge.textContent =
          tok.type === "sign"
            ? `${settings.signLanguage}: ${tok.gloss}`
            : tok.type === "fingerspell"
              ? `${settings.signLanguage}: FS:${tok.text}`
              : `${settings.signLanguage}: #${tok.value}`;
      }
    },
  };
}
