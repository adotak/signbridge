/**
 * Built-in 2-minute sample lesson (WebVTT) so Phase 1 can be demoed and tested end-to-end
 * without requiring an external video download. Exercises greetings, yes/no questions,
 * wh-questions, negation, numbers, and OOV fingerspelling (Peshawar, SignBridge, Ayesha).
 */
export const SAMPLE_DURATION_S = 120;

export const SAMPLE_LESSON_VTT = `WEBVTT

00:00:00.000 --> 00:00:08.000
<v Teacher>Hello everyone! Welcome to our class today.

00:00:09.000 --> 00:00:18.000
<v Teacher>My name is Ayesha. I am a teacher in Peshawar, Pakistan.

00:00:19.000 --> 00:00:28.000
<v Teacher>Today we will learn how SignBridge helps Deaf and hearing people talk together.

00:00:29.000 --> 00:00:39.000
<v Teacher>Are you coming to class tomorrow? Please bring 2 books and a pen.

00:00:40.000 --> 00:00:50.000
<v Student>I do not understand the homework. Where is the example?

00:00:51.000 --> 00:01:02.000
<v Teacher>Good question! Open your book and check page 12.

00:01:03.000 --> 00:01:15.000
<v Teacher>If you need help, ask your friend or teacher. We can practice again slowly.

00:01:16.000 --> 00:01:28.000
<v Student>Thank you! Now I understand. This lesson is clear and easy.

00:01:29.000 --> 00:01:42.000
<v Teacher>Remember: in an emergency at the hospital, always ask for a certified interpreter.

00:01:43.000 --> 00:01:58.000
<v Teacher>We are finished for today. Good work everyone, and goodbye!
`;

export interface ParsedCue {
  t_start: number;
  t_end: number;
  text: string;
  speaker?: string;
}

const TS_RE =
  /(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})/;

function toSec(h: string | undefined, m: string, s: string, ms: string): number {
  return Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000;
}

/** Lightweight client-side VTT/SRT parser (mirrors services/nlp/captions.py). */
export function parseVttClient(raw: string): ParsedCue[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const out: ParsedCue[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = TS_RE.exec(lines[i] ?? "");
    if (!m) continue;
    const t_start = toSec(m[1], m[2]!, m[3]!, m[4]!);
    const t_end = toSec(m[5], m[6]!, m[7]!, m[8]!);
    const body: string[] = [];
    while (++i < lines.length && (lines[i] ?? "").trim() !== "") {
      body.push((lines[i] ?? "").trim());
    }
    let text = body.join(" ").trim();
    let speaker: string | undefined;
    const vm = /^<v\s+([^>]+)>(.*)$/.exec(text);
    if (vm) {
      speaker = vm[1]!.trim();
      text = vm[2]!.trim();
    }
    text = text.replace(/<[^>]+>/g, "").trim();
    if (text) out.push({ t_start, t_end: Math.max(t_end, t_start), text, speaker });
  }
  return out;
}
