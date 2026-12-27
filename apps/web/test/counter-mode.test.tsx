import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../messages/en.json";
import { CounterMode } from "../src/components/CounterMode";
import { tryCreateMediaPipeHandSession } from "../src/lib/landmarks";

vi.mock("../src/lib/landmarks", () => ({ tryCreateMediaPipeHandSession: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      if (String(url).includes("/sample-frame")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ frames: [[[0, 0, 0]]] }),
        });
      }
      if (String(url).includes("/sign-recognition/frames")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              predicted_gloss: "MEDICINE",
              accepted: true,
              top_k: [
                { gloss: "MEDICINE", confidence: 0.91 },
                { gloss: "WATER", confidence: 0.05 },
              ],
              sentence_text: "Medicine.",
              latency_ms: 1.4,
            }),
        });
      }
      if (String(url).includes("/auth/guest")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ access_token: "tok" }),
        });
      }
      if (String(url).includes("/corrections")) {
        return Promise.resolve({ status: 403, ok: false });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }),
  );
});

function setup() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CounterMode />
    </NextIntlClientProvider>,
  );
}

describe("CounterMode (Phase 4)", () => {
  it("recognizes simulated sign into sentence and displays latency", async () => {
    setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "MEDICINE" }));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByTestId("recognized-sentence").textContent).toBe("Medicine.");
    expect(screen.getByTestId("recognized-output").textContent).toContain("1.4 ms");
  });

  it("gates corrections behind explicit consent", async () => {
    setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "MEDICINE" }));
      await new Promise((r) => setTimeout(r, 10));
    });
    fireEvent.click(screen.getByRole("button", { name: "That's wrong" }));
    expect(screen.getByTestId("correction-panel")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "WATER" }));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByTestId("correction-panel").textContent).toContain("consent");
  });

  it("signs the whole sentence, not just its first sign", async () => {
    const now = () => performance.now() / 1000;
    const sign = (gloss: string) => ({ type: "sign", gloss, sign_id: null, confidence: 0.9 });
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              version: "1.0",
              sign_language: "PSL",
              source: { lang: "en", text: "doctor help" },
              segments: [
                {
                  id: "s1",
                  tokens: [sign("DOCTOR"), sign("HELP")],
                  nms: [],
                  sentence_type: "statement",
                },
              ],
            }),
        }),
      ),
    );
    const { container } = setup();
    const input = container.querySelector<HTMLInputElement>('input[type="text"]')!;
    fireEvent.change(input, { target: { value: "doctor help" } });
    await act(async () => {
      fireEvent.submit(input.closest("form")!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(container.textContent).toContain("PSL: DOCTOR");
    const start = now();
    while (!container.textContent!.includes("PSL: HELP") && now() - start < 4) {
      await act(() => new Promise((r) => setTimeout(r, 50)));
    }
    expect(container.textContent).toContain("PSL: HELP");
  });

  describe("live camera", () => {
    const HAND = [[0, 0, 0]] as [number, number, number][];
    let hand: typeof HAND | null;
    let reply: { gloss: string; accepted: boolean };
    let histories: string[][];
    const speak = vi.fn();
    const close = vi.fn();

    beforeEach(() => {
      vi.useFakeTimers();
      speak.mockClear();
      close.mockClear();
      hand = HAND;
      histories = [];
      vi.stubGlobal("speechSynthesis", { speak });
      vi.stubGlobal("SpeechSynthesisUtterance", class {});
      vi.stubGlobal("navigator", {
        mediaDevices: {
          getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop: vi.fn() }] }),
        },
      });
      HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
      vi.mocked(tryCreateMediaPipeHandSession).mockResolvedValue({
        detectFromVideo: () => hand,
        close,
      });
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: { body: string }) => {
          if (!String(url).includes("/frames")) return Promise.resolve({ ok: true });
          const history = (JSON.parse(init!.body) as { history_glosses: string[] }).history_glosses;
          histories.push(history);
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                predicted_gloss: reply.gloss,
                accepted: reply.accepted,
                top_k: [{ gloss: reply.gloss, confidence: reply.accepted ? 0.9 : 0.2 }],
                sentence_text: [...history, ...(reply.accepted ? [reply.gloss] : [])].join(" "),
                latency_ms: 1,
              }),
          });
        }),
      );
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    async function startCamera() {
      const view = setup();
      fireEvent.click(screen.getAllByRole("switch")[0]!);
      fireEvent.click(screen.getByRole("button", { name: en.counter.startCamera }));
      await tick(0);
      return view;
    }
    const sentence = () => screen.getByTestId("recognized-sentence").textContent;

    it("adds and speaks a held sign once, and again after the hand leaves", async () => {
      reply = { gloss: "HELP", accepted: true };
      await startCamera();
      await tick(2000);
      expect(sentence()).toBe("HELP");
      expect(speak).toHaveBeenCalledTimes(1);

      hand = null;
      await tick(500);
      hand = HAND;
      await tick(1000);
      expect(sentence()).toBe("HELP HELP");
      expect(speak).toHaveBeenCalledTimes(2);
    });

    it("sends the current history with each new sign", async () => {
      reply = { gloss: "HELP", accepted: true };
      await startCamera();
      await tick(500);
      reply = { gloss: "DOCTOR", accepted: true };
      await tick(500);
      expect(histories).toEqual([[], ["HELP"]]);
      expect(sentence()).toBe("HELP DOCTOR");
    });

    it("shows a low-confidence guess without adding or speaking it", async () => {
      reply = { gloss: "FREE", accepted: false };
      await startCamera();
      await tick(1000);
      expect(screen.getByTestId("low-confidence")).toBeTruthy();
      expect(sentence()).toBe(en.counter.waitingForSigns);
      expect(speak).not.toHaveBeenCalled();
    });

    it("stops detecting when the page is left", async () => {
      reply = { gloss: "HELP", accepted: true };
      const view = await startCamera();
      await tick(500);
      view.unmount();
      await tick(2000);
      expect(histories).toHaveLength(1);
      expect(close).toHaveBeenCalledTimes(1);
    });
  });
});
