/**
 * Extension settings & shared message types (stored in chrome.storage.local).
 */
export type SignLanguageCode = "PSL" | "ASL";
export type ContrastPreset = "high" | "standard" | "inverted";

export interface ExtensionSettings {
  apiUrl: string;
  signLanguage: SignLanguageCode;
  avatarVisible: boolean;
  captionsVisible: boolean;
  speed: number;
  captionFontSize: number;
  contrast: ContrastPreset;
  highlightHands: boolean;
  /** Private mode: stay local/captions-only, never stream tab audio to cloud API. */
  privateMode: boolean;
  /** Explicit user consent before capturing tab audio (Section 4.1 C10). */
  audioConsentGranted: boolean;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  apiUrl: "http://localhost:8000",
  signLanguage: "PSL",
  avatarVisible: true,
  captionsVisible: true,
  speed: 1.0,
  captionFontSize: 20,
  contrast: "high",
  highlightHands: false,
  privateMode: false,
  audioConsentGranted: false,
};

export type ExtMessage =
  | { type: "SB_GET_SETTINGS" }
  | { type: "SB_UPDATE_SETTINGS"; patch: Partial<ExtensionSettings> }
  | { type: "SB_TOGGLE_AVATAR" }
  | { type: "SB_TOGGLE_CAPTIONS" }
  | { type: "SB_INJECT_ACTIVE_TAB" }
  | { type: "SB_START_TAB_AUDIO"; tabId?: number }
  | { type: "SB_STOP_TAB_AUDIO" }
  | {
      type: "SB_TRANSLATE_CAPTION";
      text: string;
      signLanguage: SignLanguageCode;
      tStart?: number;
      tEnd?: number;
    }
  | { type: "SB_LIVE_EVENT"; event: Record<string, unknown> }
  | {
      type: "SB_AUDIO_CHUNK";
      /** Base64: extension messages are JSON and can't carry an ArrayBuffer. */ pcm16: string;
    };
