import {
  DEFAULT_SETTINGS,
  type ExtMessage,
  type ExtensionSettings,
  type SignLanguageCode,
} from "../shared/types";

const langEl = document.getElementById("lang") as HTMLSelectElement;
const injectBtn = document.getElementById("inject") as HTMLButtonElement;
const avatarBtn = document.getElementById("toggle-avatar") as HTMLButtonElement;
const captionsBtn = document.getElementById("toggle-captions") as HTMLButtonElement;
const consentEl = document.getElementById("audio-consent") as HTMLInputElement;
const audioBtn = document.getElementById("start-audio") as HTMLButtonElement;
const statusEl = document.getElementById("status") as HTMLParagraphElement;

let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let audioRunning = false;

async function send<T>(msg: ExtMessage): Promise<T> {
  return (await chrome.runtime.sendMessage(msg)) as T;
}

async function init() {
  settings = await send<ExtensionSettings>({ type: "SB_GET_SETTINGS" });
  langEl.value = settings.signLanguage;
  consentEl.checked = settings.audioConsentGranted;
}

langEl.addEventListener("change", async () => {
  settings = await send<ExtensionSettings>({
    type: "SB_UPDATE_SETTINGS",
    patch: { signLanguage: langEl.value as SignLanguageCode },
  });
  statusEl.textContent = `Switched to ${settings.signLanguage}.`;
});

injectBtn.addEventListener("click", async () => {
  const res = await send<{ ok: boolean }>({ type: "SB_INJECT_ACTIVE_TAB" });
  statusEl.textContent = res.ok
    ? "Overlay activated on this tab."
    : "Could not inject on this tab.";
});

avatarBtn.addEventListener("click", async () => {
  settings = await send<ExtensionSettings>({
    type: "SB_UPDATE_SETTINGS",
    patch: { avatarVisible: !settings.avatarVisible },
  });
  statusEl.textContent = settings.avatarVisible ? "Avatar shown." : "Avatar hidden.";
});

captionsBtn.addEventListener("click", async () => {
  settings = await send<ExtensionSettings>({
    type: "SB_UPDATE_SETTINGS",
    patch: { captionsVisible: !settings.captionsVisible },
  });
  statusEl.textContent = settings.captionsVisible ? "Captions shown." : "Captions hidden.";
});

consentEl.addEventListener("change", async () => {
  settings = await send<ExtensionSettings>({
    type: "SB_UPDATE_SETTINGS",
    patch: { audioConsentGranted: consentEl.checked },
  });
});

audioBtn.addEventListener("click", async () => {
  if (!audioRunning) {
    const res = await send<{ ok: boolean; error?: string }>({ type: "SB_START_TAB_AUDIO" });
    if (res.ok) {
      audioRunning = true;
      audioBtn.textContent = "Stop live tab audio STT";
      statusEl.textContent = "Listening to tab audio…";
    } else {
      statusEl.textContent = res.error ?? "Unable to start tab audio.";
    }
  } else {
    await send({ type: "SB_STOP_TAB_AUDIO" });
    audioRunning = false;
    audioBtn.textContent = "Start live tab audio STT";
    statusEl.textContent = "Stopped tab audio capture.";
  }
});

void init();
