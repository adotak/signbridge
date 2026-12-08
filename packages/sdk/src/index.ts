/**
 * @signbridge/sdk — Public TypeScript SDK & <signbridge-avatar> Web Component (Section 10).
 */
import { MACHINE_SIGN_DISCLAIMER, type SignScript } from "@signbridge/sign-core";

export interface SignBridgeClientOptions {
  apiUrl: string;
  apiKey?: string;
  signLanguage?: "PSL" | "ASL";
}

export class SignBridgeClient {
  private readonly apiUrl: string;
  private readonly apiKey?: string;
  private readonly signLanguage: "PSL" | "ASL";

  constructor(opts: SignBridgeClientOptions) {
    this.apiUrl = opts.apiUrl.replace(/\/$/, "");
    this.apiKey = opts.apiKey;
    this.signLanguage = opts.signLanguage ?? "PSL";
  }

  async translateText(text: string, signLanguage = this.signLanguage): Promise<SignScript> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.apiKey) headers["X-API-Key"] = this.apiKey;
    const res = await fetch(`${this.apiUrl}/v1/translate/text-to-sign`, {
      method: "POST",
      headers,
      body: JSON.stringify({ text, sign_language: signLanguage }),
    });
    if (!res.ok) throw new Error(`SignBridge API error: ${res.status}`);
    return (await res.json()) as SignScript;
  }
}

export class SignBridgeAvatarElement extends HTMLElement {
  static observedAttributes = ["sign-language", "caption"];

  connectedCallback() {
    if (!this.shadowRoot) {
      const shadow = this.attachShadow({ mode: "open" });
      shadow.innerHTML = `
        <div style="border:2px solid #111;border-radius:10px;padding:12px;background:#14171f;color:#fff;font-family:system-ui,sans-serif;">
          <div style="font-weight:700;color:#fde047;" id="lang"></div>
          <div style="margin-top:6px;font-size:16px;" id="cap"></div>
          <div style="margin-top:8px;font-size:11px;color:#ffecb3;">${MACHINE_SIGN_DISCLAIMER}</div>
        </div>
      `;
    }
    this.render();
  }

  attributeChangedCallback() {
    this.render();
  }

  private render() {
    if (!this.shadowRoot) return;
    const langEl = this.shadowRoot.getElementById("lang");
    const capEl = this.shadowRoot.getElementById("cap");
    if (langEl) langEl.textContent = `SignBridge (${this.getAttribute("sign-language") ?? "PSL"})`;
    if (capEl) capEl.textContent = this.getAttribute("caption") ?? "Ready";
  }
}

export function registerSignBridgeElements(): void {
  if (typeof customElements !== "undefined" && !customElements.get("signbridge-avatar")) {
    customElements.define("signbridge-avatar", SignBridgeAvatarElement);
  }
}

export function attachToVideo(
  videoEl: HTMLVideoElement,
  client: SignBridgeClient,
  onScript: (script: SignScript) => void,
): () => void {
  let lastText = "";
  const onTime = () => {
    const track = videoEl.textTracks?.[0];
    const cue = track?.activeCues?.[0] as VTTCue | undefined;
    if (cue?.text && cue.text !== lastText) {
      lastText = cue.text;
      void client
        .translateText(cue.text)
        .then(onScript)
        .catch(() => {});
    }
  };
  videoEl.addEventListener("timeupdate", onTime);
  return () => videoEl.removeEventListener("timeupdate", onTime);
}
