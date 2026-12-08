import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../messages/en.json";

const renderer = {
  avatar: { face: { setBrows: vi.fn(), setMouthOpen: vi.fn() } },
  setPose: vi.fn(),
  setBackground: vi.fn(),
  setAppearance: vi.fn(),
  setZoom: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
};

vi.mock("@signbridge/avatar", () => ({
  SKIN_TONES: { light: "#1", medium: "#2", tan: "#3", brown: "#4", dark: "#5" },
  createAvatarRenderer: vi.fn(() => renderer),
}));

import { HelloAvatar } from "../src/components/HelloAvatar";

class RO {
  observe() {}
  disconnect() {}
}

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", RO);
  // jsdom has no WebGL: pretend a context exists so the renderer path is exercised.
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as never;
  Object.values(renderer).forEach(
    (f) => typeof f === "function" && (f as ReturnType<typeof vi.fn>).mockClear(),
  );
});

function setup() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <HelloAvatar />
    </NextIntlClientProvider>,
  );
}

describe("HelloAvatar", () => {
  it("renders a labelled canvas and announces readiness", async () => {
    setup();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(
      screen.getByRole("img", { name: /3D signing avatar, currently in T-pose/ }),
    ).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Avatar ready in T-pose.");
  });

  it("controls drive the renderer", async () => {
    setup();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    fireEvent.click(screen.getByRole("button", { name: "Neutral" }));
    expect(renderer.setPose).toHaveBeenLastCalledWith("neutral");
    fireEvent.click(screen.getByRole("switch", { name: "Highlight hands" }));
    expect(renderer.setAppearance).toHaveBeenLastCalledWith({ highlightHands: true });
    fireEvent.change(screen.getByLabelText("Background"), { target: { value: "dark" } });
    expect(renderer.setBackground).toHaveBeenLastCalledWith("#1c1f26");
  });

  it("shows a visual fallback when WebGL is unavailable", () => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
    setup();
    expect(screen.getByRole("alert").textContent).toMatch(/not available/);
  });
});
