/** Browser speech: microphone to text, and text to voice. */
export type TextLang = "en" | "ur";

interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function recognitionClass(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const canListen = () => recognitionClass() !== undefined;

/** Listens for one sentence. Returns a function that stops listening. */
export function listen(
  lang: string,
  on: { text: (text: string, final: boolean) => void; end: (error?: string) => void },
): () => void {
  const Cls = recognitionClass();
  if (!Cls) {
    on.end("unsupported");
    return () => {};
  }
  const rec = new Cls();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  let error: string | undefined;
  rec.onresult = (e) => {
    const results = Array.from(e.results);
    on.text(
      results
        .map((r) => r[0]!.transcript)
        .join(" ")
        .trim(),
      results.every((r) => r.isFinal),
    );
  };
  rec.onerror = (e) => {
    error = e.error;
  };
  rec.onend = () => on.end(error);
  rec.start();
  return () => {
    rec.onresult = null;
    rec.stop();
  };
}

/** Reads text aloud. Returns false when this device has no voice for the language. */
export function speak(text: string, lang: TextLang, rate = 1): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) return false;
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find((v) => v.lang.toLowerCase().startsWith(lang));
  // Browsers fill the voice list late; only trust its absence once it has entries.
  if (!voice && voices.length > 0) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === "ur" ? "ur-PK" : "en-US";
  if (voice) u.voice = voice;
  u.rate = rate;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return true;
}
