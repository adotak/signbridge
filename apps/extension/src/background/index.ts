/**
 * MV3 background service worker:
 * - Settings storage (`chrome.storage.local`)
 * - Offline-first LRU cache + API translation (`POST /v1/translate/text-to-sign`)
 * - Keyboard commands (`Alt+S`, `Alt+C`)
 * - Tab-audio capture orchestration (`chrome.tabCapture` + Offscreen Document + WS hub)
 */
import type { SignScript } from "@signbridge/sign-core";
import { LruCache } from "../shared/cache";
import { base64ToBytes } from "../shared/audio";
import { offlineTextToSignScript } from "../shared/translate";
import {
  DEFAULT_SETTINGS,
  type ExtMessage,
  type ExtensionSettings,
  type SignLanguageCode,
} from "../shared/types";

const STORAGE_KEY = "signbridge_settings";
const translationCache = new LruCache<SignScript>(4 * 1024 * 1024);

let liveWs: WebSocket | null = null;
let capturingTabId: number | null = null;

async function getSettings(): Promise<ExtensionSettings> {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  return { ...DEFAULT_SETTINGS, ...(res[STORAGE_KEY] as Partial<ExtensionSettings> | undefined) };
}

async function saveSettings(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  // Broadcast to active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: "SB_UPDATE_SETTINGS", patch: next }).catch(() => {});
  }
  return next;
}

async function translateCaption(
  text: string,
  signLanguage: SignLanguageCode,
  tStart?: number,
  tEnd?: number,
): Promise<SignScript> {
  const cacheKey = `${signLanguage}:${text.trim().toLowerCase()}`;
  const cached = await translationCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      source: { ...cached.source, t_start: tStart, t_end: tEnd },
    };
  }
  const settings = await getSettings();
  if (!settings.privateMode) {
    try {
      const res = await fetch(`${settings.apiUrl}/v1/translate/text-to-sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          sign_language: signLanguage,
          t_start: tStart,
          t_end: tEnd,
        }),
      });
      if (res.ok) {
        const script = (await res.json()) as SignScript;
        await translationCache.set(cacheKey, script);
        return script;
      }
    } catch {
      // Fall through to offline rule-lite fallback
    }
  }
  // Not cached: the rough offline version must not outlive an API outage or Private Mode.
  return offlineTextToSignScript(text, signLanguage, tStart, tEnd);
}

async function ensureOffscreenDocument(): Promise<void> {
  const exists = await chrome.offscreen.hasDocument?.();
  if (exists) return;
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: "Capture active tab audio for live SignBridge captions and sign translation.",
  });
}

async function startTabAudio(tabId?: number): Promise<{ ok: boolean; error?: string }> {
  const settings = await getSettings();
  if (!settings.audioConsentGranted) {
    return { ok: false, error: "Explicit audio consent is required first." };
  }
  if (settings.privateMode) {
    return { ok: false, error: "Private mode is enabled — cloud tab-audio streaming is disabled." };
  }

  let targetTabId = tabId;
  if (!targetTabId) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    targetTabId = tab?.id;
  }
  if (!targetTabId) return { ok: false, error: "No active tab." };

  try {
    const streamId = await new Promise<string>((resolve, reject) => {
      chrome.tabCapture.getMediaStreamId({ targetTabId }, (id) => {
        if (chrome.runtime.lastError || !id) {
          reject(new Error(chrome.runtime.lastError?.message ?? "tabCapture failed"));
        } else {
          resolve(id);
        }
      });
    });

    await ensureOffscreenDocument();
    capturingTabId = targetTabId;

    const wsUrl =
      settings.apiUrl.replace(/^http/, "ws") +
      `/v1/live/transcribe-and-sign?sign_lang=${settings.signLanguage}`;
    liveWs?.close();
    liveWs = new WebSocket(wsUrl);
    liveWs.onmessage = (ev) => {
      try {
        const event = JSON.parse(String(ev.data)) as Record<string, unknown>;
        if (capturingTabId) {
          chrome.tabs
            .sendMessage(capturingTabId, { type: "SB_LIVE_EVENT", event } satisfies ExtMessage)
            .catch(() => {});
        }
      } catch {
        // Ignore malformed WS frames
      }
    };

    await chrome.runtime.sendMessage({ type: "SB_OFFSCREEN_START", streamId });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not capture tab audio" };
  }
}

async function stopTabAudio(): Promise<void> {
  capturingTabId = null;
  liveWs?.close();
  liveWs = null;
  await chrome.runtime.sendMessage({ type: "SB_OFFSCREEN_STOP" }).catch(() => {});
}

chrome.commands.onCommand.addListener(async (command) => {
  const s = await getSettings();
  if (command === "toggle-avatar") {
    await saveSettings({ avatarVisible: !s.avatarVisible });
  } else if (command === "toggle-captions") {
    await saveSettings({ captionsVisible: !s.captionsVisible });
  }
});

chrome.runtime.onMessage.addListener((msg: ExtMessage, _sender, sendResponse) => {
  if (msg.type === "SB_GET_SETTINGS") {
    void getSettings().then(sendResponse);
    return true;
  }
  if (msg.type === "SB_UPDATE_SETTINGS") {
    void saveSettings(msg.patch).then(sendResponse);
    return true;
  }
  if (msg.type === "SB_TRANSLATE_CAPTION") {
    void translateCaption(msg.text, msg.signLanguage, msg.tStart, msg.tEnd).then((script) =>
      sendResponse({ script }),
    );
    return true;
  }
  if (msg.type === "SB_INJECT_ACTIVE_TAB") {
    void (async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return sendResponse({ ok: false });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
      sendResponse({ ok: true });
    })();
    return true;
  }
  if (msg.type === "SB_START_TAB_AUDIO") {
    void startTabAudio(msg.tabId).then(sendResponse);
    return true;
  }
  if (msg.type === "SB_STOP_TAB_AUDIO") {
    void stopTabAudio().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === "SB_AUDIO_CHUNK") {
    if (liveWs && liveWs.readyState === WebSocket.OPEN) {
      liveWs.send(base64ToBytes(msg.pcm16));
    }
    return false;
  }
  return false;
});
