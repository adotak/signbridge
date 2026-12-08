import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../messages/en.json";
import { CallRoom } from "../src/components/CallRoom";

class MockWebSocket {
  static OPEN = 1;
  static instances: MockWebSocket[] = [];
  readyState = 1;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(public url: string) {
    MockWebSocket.instances.push(this);
    setTimeout(() => this.onopen?.(), 0);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
}

afterEach(() => {
  cleanup();
  MockWebSocket.instances = [];
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.stubGlobal("WebSocket", MockWebSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({ room_id: "room1234", sign_language: "PSL", transport: "ws_relay" }),
      }),
    ),
  );
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
});

function setup() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CallRoom />
    </NextIntlClientProvider>,
  );
}

describe("CallRoom (Phase 3)", () => {
  it("blocks joining until explicit consent is granted", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Join call" }));
    expect(screen.getByRole("alert").textContent).toContain("consent");
    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it("joins a room, displays machine translation indicator, and renders incoming SignScript turn", async () => {
    setup();
    fireEvent.click(screen.getByRole("switch", { name: /I consent/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Join call" }));
      await new Promise((r) => setTimeout(r, 10));
    });

    const ws = MockWebSocket.instances[0]!;
    expect(ws).toBeTruthy();

    await act(async () => {
      ws.onmessage?.({
        data: JSON.stringify({
          type: "room_joined",
          room_id: "room1234",
          participant_id: "p_deaf",
          participants: [
            {
              participant_id: "p_deaf",
              display_name: "Ayesha",
              role: "deaf_signer",
              color: "#0b4f9c",
              consent_granted: true,
              sign_language: "PSL",
            },
            {
              participant_id: "p_hear",
              display_name: "Imran",
              role: "hearing",
              color: "#0e7c47",
              consent_granted: true,
              sign_language: "ASL",
            },
          ],
        }),
      });
    });

    expect(screen.getByTestId("mt-indicator").textContent).toContain("Machine translation in use");
    expect(screen.getByTestId("call-avatar-tile")).toBeTruthy();

    await act(async () => {
      ws.onmessage?.({
        data: JSON.stringify({
          type: "sign_turn",
          speaker_id: "p_hear",
          speaker_name: "Imran",
          speaker_color: "#0e7c47",
          text: "Are you ready?",
          final: true,
          t_sent_ms: Date.now() - 25,
          scripts_by_lang: {
            PSL: {
              version: "1.0",
              sign_language: "PSL",
              source: { lang: "en", text: "Are you ready?" },
              segments: [
                {
                  id: "seg_1",
                  tokens: [
                    { type: "sign", gloss: "YOU", sign_id: "psl_00045", confidence: 0.95 },
                    { type: "sign", gloss: "READY", sign_id: "psl_00190", confidence: 0.95 },
                  ],
                  nms: [{ track: "brows", action: "raise", from_token: 0, to_token: 1 }],
                  sentence_type: "yes_no_question",
                },
              ],
            },
          },
        }),
      });
    });

    expect(screen.getByTestId("speaker-caption").textContent).toBe("Are you ready?");
  });
});
