import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../messages/en.json";
import { CounterMode } from "../src/components/CounterMode";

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
});
