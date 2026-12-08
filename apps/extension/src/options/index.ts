import { LruCache } from "../shared/cache";
import {
  DEFAULT_SETTINGS,
  type ContrastPreset,
  type ExtMessage,
  type ExtensionSettings,
  type SignLanguageCode,
} from "../shared/types";

const apiUrlEl = document.getElementById("apiUrl") as HTMLInputElement;
const signLangEl = document.getElementById("signLanguage") as HTMLSelectElement;
const contrastEl = document.getElementById("contrast") as HTMLSelectElement;
const fontSizeEl = document.getElementById("fontSize") as HTMLInputElement;
const highlightEl = document.getElementById("highlightHands") as HTMLInputElement;
const privateEl = document.getElementById("privateMode") as HTMLInputElement;
const saveBtn = document.getElementById("save") as HTMLButtonElement;
const clearBtn = document.getElementById("clearCache") as HTMLButtonElement;
const statusEl = document.getElementById("status") as HTMLParagraphElement;

async function init() {
  const s = ((await chrome.runtime.sendMessage({ type: "SB_GET_SETTINGS" } satisfies ExtMessage)) ??
    DEFAULT_SETTINGS) as ExtensionSettings;
  apiUrlEl.value = s.apiUrl;
  signLangEl.value = s.signLanguage;
  contrastEl.value = s.contrast;
  fontSizeEl.value = String(s.captionFontSize);
  highlightEl.checked = s.highlightHands;
  privateEl.checked = s.privateMode;
}

saveBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({
    type: "SB_UPDATE_SETTINGS",
    patch: {
      apiUrl: apiUrlEl.value.trim() || DEFAULT_SETTINGS.apiUrl,
      signLanguage: signLangEl.value as SignLanguageCode,
      contrast: contrastEl.value as ContrastPreset,
      captionFontSize: Number(fontSizeEl.value) || 20,
      highlightHands: highlightEl.checked,
      privateMode: privateEl.checked,
    },
  } satisfies ExtMessage);
  statusEl.textContent = "Settings saved.";
});

clearBtn.addEventListener("click", async () => {
  await new LruCache().clear();
  statusEl.textContent = "Offline cache cleared.";
});

void init();
