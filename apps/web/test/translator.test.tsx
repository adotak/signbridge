import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SignSegment } from "@signbridge/recognition";
import en from "../messages/en.json";
import parity from "../../../packages/recognition/test/fixtures/parity.json";
import { SignToText } from "../src/components/SignToText";
import { TextToSign } from "../src/components/TextToSign";
import { readOwnSigns, saveOwnSign } from "../src/lib/ownSigns";

let onSign: (segment: SignSegment, aspect: number) => void = () => {};
let descriptor: number[] = [];
vi.mock("../src/hooks/useSignCamera", () => ({
  useSignCamera: (cb: typeof onSign) => {
    onSign = cb;
    return { videoRef: { current: null }, overlayRef: { current: null }, status: "off" };
  },
}));
vi.mock("@signbridge/recognition", async (original) => ({
  ...(await original<typeof import("@signbridge/recognition")>()),
  describeSign: () => Float32Array.from(descriptor),
}));

const SIGNS = join(__dirname, "../../../data/signs");
const translate = vi.fn();
const spoken: string[] = [];

beforeEach(() => {
  localStorage.clear();
  spoken.length = 0;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(readonly text: string) {}
    },
  );
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => [{ lang: "en-US" }],
    cancel: () => {},
    speak: (u: { text: string }) => spoken.push(u.text),
  });
  translate.mockReset();
  translate.mockRejectedValue(new Error("offline"));
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (url.startsWith("/signs/")) {
        const bytes = readFileSync(join(SIGNS, url.slice("/signs/".length)));
        return Promise.resolve(new Response(new Uint8Array(bytes)));
      }
      return translate(url, init) as Promise<Response>;
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );
const words = () =>
  [...screen.getByTestId("sign-tokens").querySelectorAll("bdi")].map((b) => b.textContent);

async function say(text: string) {
  fireEvent.change(screen.getByLabelText(en.toSign.label), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: en.toSign.submit }));
  await screen.findByTestId("sign-tokens");
}

describe("TextToSign", () => {
  it("shows the server's signs in signing order and marks spelled words", async () => {
    translate.mockResolvedValue(
      Response.json({
        version: "1.0",
        sign_language: "PSL",
        source: { lang: "auto", text: "I need water" },
        segments: [
          {
            id: "s1",
            tokens: [
              {
                type: "sign",
                gloss: "ME",
                clip_id: "pk-hfad-1_i(me)",
                duration_ms: 900,
                source_word: "i",
                confidence: 1,
              },
              { type: "sign", gloss: "WATER", source_word: "water", confidence: 1 },
            ],
            nms: [],
            sentence_type: "statement",
          },
        ],
      }),
    );
    show(<TextToSign lang="PSL" />);
    await say("I need water");
    expect(words()).toEqual(["I", "water"]);
    expect(screen.getByText(/1 word has no recorded sign yet/)).toBeTruthy();
  });

  it("still signs with the recordings when the server is unreachable", async () => {
    show(<TextToSign lang="PSL" />);
    await say("the doctor railway station");
    expect(words()).toEqual(["doctor", "railway station"]);
    expect(screen.getByText(en.toSign.simpleMode)).toBeTruthy();
  });

  it("signs every word, one after another", async () => {
    show(<TextToSign lang="PSL" />);
    await say("doctor help");
    const seen = new Set<string>();
    await waitFor(
      () => {
        const now = screen.queryByTestId("current-word")?.textContent;
        if (now) seen.add(now);
        expect([...seen]).toEqual(["doctor", "help"]);
      },
      { timeout: 6000, interval: 40 },
    );
  }, 8000);

  it("uses a sign the user taught instead of spelling", async () => {
    saveOwnSign({
      lang: "PSL",
      word: "Water",
      motion: { fps: 15, frames: 2, body: new Float32Array(56), hands: new Float32Array(88) },
      descriptors: [Float32Array.from(parity.cases[0]!.descriptor)],
    });
    show(<TextToSign lang="PSL" />);
    await say("water");
    expect(screen.queryByText(/no recorded sign yet/)).toBeNull();
  });
});

describe("SignToText", () => {
  const sign = async (name: string) => {
    descriptor = parity.cases.find((c) => c.name === name)!.descriptor;
    await act(async () => onSign({ frames: [], fps: 25 }, 4 / 3));
  };
  const text = () => screen.getByTestId("recognized-sentence").textContent;
  const ready = () => act(async () => void (await new Promise((r) => setTimeout(r, 300))));

  it("writes and says a clear sign", async () => {
    show(<SignToText lang="PSL" />);
    await ready();
    await sign("name");
    expect(text()).toBe("Name.");
    expect(spoken).toEqual(["name"]);
  });

  it("lets the signer correct a word, and remembers it", async () => {
    show(<SignToText lang="PSL" />);
    await ready();
    await sign("name");
    const second = screen.getByTestId("candidates").querySelectorAll("button")[1]!;
    const word = second.textContent!;
    fireEvent.click(second);
    expect(text()?.toLowerCase()).toBe(`${word}.`);
    await sign("name");
    expect(text()?.toLowerCase()).toBe(`${word} ${word}.`);
  });

  it("asks instead of guessing when a sign is unclear", async () => {
    show(<SignToText lang="PSL" />);
    await ready();
    const [a, b] = [parity.cases[1]!.descriptor, parity.cases[2]!.descriptor];
    descriptor = a.map((v, i) => (v + b[i]!) / 2);
    await act(async () => onSign({ frames: [], fps: 25 }, 4 / 3));
    expect(text()).toBe(en.toText.waiting);
    expect(screen.getByTestId("candidates").textContent).toContain(en.toText.unsure);
    fireEvent.click(screen.getByTestId("candidates").querySelectorAll("button")[0]!);
    expect(text()).not.toBe(en.toText.waiting);
  });

  it("sends corrections only when the user agreed", async () => {
    show(<SignToText lang="PSL" />);
    await ready();
    await sign("name");
    const pick = () =>
      fireEvent.click(screen.getByTestId("candidates").querySelectorAll("button")[1]!);
    pick();
    expect(translate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(en.toText.share));
    await act(async () => pick());
    expect(translate).toHaveBeenCalled();
  });

  it("says so when the device has no voice for the language", async () => {
    show(<SignToText lang="PSL" />);
    await ready();
    fireEvent.click(screen.getByLabelText("اردو"));
    await sign("name");
    expect(text()).toBe("نام۔");
    expect(screen.getByText(en.toText.noVoice)).toBeTruthy();
  });

  it("explains that a language without recordings needs taught signs", async () => {
    show(<SignToText lang="ASL" />);
    await ready();
    expect(screen.getByText(en.toText.noSigns)).toBeTruthy();
  });
});

describe("own signs storage", () => {
  it("ignores damaged data instead of crashing", () => {
    localStorage.setItem("signbridge.ownSigns.v1", '[{"id":1}, null, "x"]');
    expect(readOwnSigns("PSL")).toEqual([]);
    localStorage.setItem("signbridge.ownSigns.v1", "{broken");
    expect(readOwnSigns("PSL")).toEqual([]);
  });
});
