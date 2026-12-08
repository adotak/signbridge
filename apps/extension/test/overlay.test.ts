import { afterEach, describe, expect, it, vi } from "vitest";
import {
  findVideos,
  isYouTubeAdPlaying,
  readActiveTextTrackCue,
  readYouTubeDomCaption,
} from "../src/content/captions";
import { createShadowOverlay } from "../src/content/overlay";
import { DEFAULT_SETTINGS } from "../src/shared/types";

afterEach(() => {
  document.body.innerHTML = "";
  document.querySelectorAll("[data-signbridge-overlay]").forEach((el) => el.remove());
});

describe("video & caption discovery", () => {
  it("finds <video> inside Shadow DOM", () => {
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    const v = document.createElement("video");
    shadow.appendChild(v);
    document.body.appendChild(host);
    expect(findVideos(document)).toContain(v);
  });

  it("detects YouTube ad state and reads YouTube DOM captions", () => {
    const player = document.createElement("div");
    player.className = "html5-video-player ad-showing";
    document.body.appendChild(player);
    expect(isYouTubeAdPlaying(document)).toBe(true);
    player.classList.remove("ad-showing");
    expect(isYouTubeAdPlaying(document)).toBe(false);

    const win = document.createElement("div");
    win.className = "ytp-caption-window-container";
    const seg = document.createElement("span");
    seg.className = "ytp-caption-segment";
    seg.textContent = "Hello class!";
    win.appendChild(seg);
    document.body.appendChild(win);

    const cue = readYouTubeDomCaption(document, 12.5);
    expect(cue?.text).toBe("Hello class!");
    expect(cue?.tStart).toBe(12.5);
  });

  it("reads active textTrack cues cleanly", () => {
    const fakeVideo = {
      currentTime: 3,
      textTracks: [
        {
          kind: "captions",
          activeCues: [{ text: "<i>Welcome</i> to SignBridge", startTime: 2, endTime: 5 }],
        },
      ],
    } as unknown as HTMLVideoElement;
    const cue = readActiveTextTrackCue(fakeVideo);
    expect(cue?.text).toBe("Welcome to SignBridge");
    expect(cue?.source).toBe("textTrack");
  });
});

describe("closed Shadow DOM overlay", () => {
  it("mounts in closed shadow root and handles Alt+S / Alt+C / Alt+Up shortcuts", () => {
    const onToggleAvatar = vi.fn();
    const onToggleCaptions = vi.fn();
    const onSpeedDelta = vi.fn();
    const ov = createShadowOverlay(DEFAULT_SETTINGS, {
      onToggleAvatar,
      onToggleCaptions,
      onSpeedDelta,
    });
    ov.mount(document.body);

    const host = document.querySelector("[data-signbridge-overlay]")!;
    expect(host).toBeTruthy();
    // Closed shadow root is hidden from page scripts
    expect(host.shadowRoot).toBeNull();

    window.dispatchEvent(new KeyboardEvent("keydown", { altKey: true, code: "KeyS" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { altKey: true, code: "KeyC" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { altKey: true, code: "ArrowUp" }));
    expect(onToggleAvatar).toHaveBeenCalledTimes(1);
    expect(onToggleCaptions).toHaveBeenCalledTimes(1);
    expect(onSpeedDelta).toHaveBeenCalledWith(0.1);

    ov.destroy();
    expect(document.querySelector("[data-signbridge-overlay]")).toBeNull();
  });
});
