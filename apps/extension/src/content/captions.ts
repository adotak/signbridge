/**
 * Video discovery (including open Shadow DOM + YouTube SPA) and platform caption extraction.
 */

export interface CaptionEvent {
  text: string;
  tStart: number;
  tEnd: number;
  source: "textTrack" | "youtubeDom";
}

/** Recursively find <video> elements across document and open Shadow DOMs. */
export function findVideos(root: Document | ShadowRoot = document): HTMLVideoElement[] {
  const found: HTMLVideoElement[] = [];
  const walk = (node: Document | ShadowRoot | Element) => {
    if ("querySelectorAll" in node) {
      node.querySelectorAll("video").forEach((v) => found.push(v));
      node.querySelectorAll("*").forEach((el) => {
        if (el.shadowRoot) walk(el.shadowRoot);
      });
    }
  };
  walk(root);
  return found;
}

/** Pick the largest visible <video> on the page. */
export function pickPrimaryVideo(videos: HTMLVideoElement[]): HTMLVideoElement | null {
  let best: HTMLVideoElement | null = null;
  let bestArea = 0;
  for (const v of videos) {
    const rect = v.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area > bestArea) {
      bestArea = area;
      best = v;
    }
  }
  return best ?? videos[0] ?? null;
}

/** True when YouTube is currently playing an ad (Section 12: pause avatar during ads). */
export function isYouTubeAdPlaying(doc: Document = document): boolean {
  const player = doc.querySelector(".html5-video-player");
  if (!player) return false;
  return player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting");
}

/** Read the currently active cue from HTML5 <track> textTracks, if any. */
export function readActiveTextTrackCue(video: HTMLVideoElement): CaptionEvent | null {
  const tracks = video.textTracks;
  if (!tracks) return null;
  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    if (!track || (track.kind !== "captions" && track.kind !== "subtitles")) continue;
    const cues = track.activeCues;
    if (!cues || cues.length === 0) continue;
    const parts: string[] = [];
    let minStart = Infinity;
    let maxEnd = 0;
    for (let j = 0; j < cues.length; j++) {
      const cue = cues[j] as VTTCue | undefined;
      if (!cue) continue;
      const txt = (cue.text ?? "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (txt) {
        parts.push(txt);
        minStart = Math.min(minStart, cue.startTime);
        maxEnd = Math.max(maxEnd, cue.endTime);
      }
    }
    if (parts.length > 0) {
      return {
        text: parts.join(" "),
        tStart: Number.isFinite(minStart) ? minStart : video.currentTime,
        tEnd: maxEnd > minStart ? maxEnd : video.currentTime + 2.5,
        source: "textTrack",
      };
    }
  }
  return null;
}

/** Read current caption text from YouTube's DOM caption overlay. */
export function readYouTubeDomCaption(
  doc: Document = document,
  currentTime = 0,
): CaptionEvent | null {
  const segments = doc.querySelectorAll(".ytp-caption-window-container .ytp-caption-segment");
  if (!segments || segments.length === 0) return null;
  const text = Array.from(segments)
    .map((el) => el.textContent?.trim() ?? "")
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return {
    text,
    tStart: currentTime,
    tEnd: currentTime + 2.5,
    source: "youtubeDom",
  };
}
