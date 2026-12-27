import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../messages/en.json";
import { VideoSignPlayer } from "../src/components/VideoSignPlayer";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  // Simulate offline API so the deterministic client fallback runs synchronously.
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("offline"))),
  );
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
});

function setup() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <VideoSignPlayer />
    </NextIntlClientProvider>,
  );
}

describe("VideoSignPlayer (Phase 1)", () => {
  it("loads the 2-minute sample lesson and syncs caption + gloss on seek", async () => {
    setup();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByTestId("caption-bar").textContent).toContain("Hello everyone");

    // Seek to 10s (second cue mentioning Ayesha & Peshawar)
    const seek = screen.getByLabelText("Timeline");
    fireEvent.change(seek, { target: { value: "10" } });
    expect(screen.getByTestId("caption-bar").textContent).toContain("Ayesha");
  });

  it("keeps the uploaded captions when the sign language changes", async () => {
    const { container } = setup();
    const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));
    await flush();
    const vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nMy own captions";
    const file = Object.assign(new File([vtt], "mine.vtt"), { text: () => Promise.resolve(vtt) });
    const input = [...container.querySelectorAll<HTMLInputElement>('input[type="file"]')].find(
      (i) => i.accept.includes("vtt"),
    )!;
    fireEvent.change(input, { target: { files: [file] } });
    await flush();
    expect(screen.getByTestId("caption-bar").textContent).toContain("My own captions");

    fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "ASL" } });
    await flush();
    expect(screen.getByTestId("active-gloss").textContent).toContain("ASL");
    expect(screen.getByTestId("caption-bar").textContent).toContain("My own captions");
  });

  it("opens the Deaf-reviewer feedback form on Report a wrong sign", async () => {
    setup();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    fireEvent.click(screen.getByRole("button", { name: "Report a wrong sign" }));
    expect(screen.getByRole("heading", { name: "Deaf-reviewer feedback" })).toBeTruthy();
  });
});
