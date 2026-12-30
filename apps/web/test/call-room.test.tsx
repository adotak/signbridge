import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../messages/en.json";
import { CallRoom } from "../src/components/CallRoom";

// The camera translator has its own tests; here only what it hands to the call matters.
vi.mock("../src/components/SignToText", () => ({
  SignToText: ({ onSend }: { onSend: (text: string, signs: string) => void }) => (
    <button onClick={() => onSend("I need a doctor.", "i need doctor")}>signed</button>
  ),
}));

class MockWebSocket {
  static OPEN = 1;
  static instances: MockWebSocket[] = [];
  readyState = 1;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev?: { code: number }) => void) | null = null;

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

let tokensIssued = 0;

beforeEach(() => {
  tokensIssued = 0;
  vi.stubGlobal("WebSocket", MockWebSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            room_id: "room1234",
            sign_language: "PSL",
            transport: "ws_relay",
            ws_token: `tok${++tokensIssued}`,
          }),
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

  it("sends what was signed to the camera, as a sentence and as signs", async () => {
    setup();
    fireEvent.click(screen.getByRole("switch", { name: /I consent/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Join call" }));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.queryByTestId("call-camera")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign to the camera" }));
    fireEvent.click(screen.getByRole("button", { name: "signed" }));
    expect(MockWebSocket.instances[0]!.sent.map((m) => JSON.parse(m))).toContainEqual({
      type: "sign_message",
      text: "I need a doctor.",
      gloss: "i need doctor",
      speak_tts: true,
    });
  });

  it("really stops the microphone, on Stop and on leaving", async () => {
    const recs: { abort: ReturnType<typeof vi.fn>; onresult?: (ev: unknown) => void }[] = [];
    vi.stubGlobal(
      "webkitSpeechRecognition",
      class {
        abort = vi.fn();
        start = vi.fn();
        constructor() {
          recs.push(this);
        }
      },
    );
    setup();
    fireEvent.click(screen.getByRole("switch", { name: /I consent/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Join call" }));
      await new Promise((r) => setTimeout(r, 10));
    });
    const ws = MockWebSocket.instances[0]!;
    const heard = { results: [Object.assign([{ transcript: "hello" }], { isFinal: true })] };

    fireEvent.click(screen.getByRole("button", { name: en.call.startMic }));
    act(() => recs[0]!.onresult?.(heard));
    expect(ws.sent).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: en.call.stopMic }));
    expect(recs[0]!.abort).toHaveBeenCalled();
    act(() => recs[0]!.onresult?.(heard)); // a late result must not be sent
    expect(ws.sent).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: en.call.startMic }));
    fireEvent.click(screen.getByRole("button", { name: en.call.leaveButton }));
    expect(recs[1]!.abort).toHaveBeenCalled();
  });

  describe("call token", () => {
    const tokenOf = (i: number) =>
      new URL(MockWebSocket.instances[i]!.url).searchParams.get("token");

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    async function join() {
      setup();
      fireEvent.click(screen.getByRole("switch", { name: /I consent/ }));
      fireEvent.click(screen.getByRole("button", { name: "Join call" }));
      await act(() => vi.advanceTimersByTimeAsync(10));
    }
    async function drop(i: number, code: number) {
      act(() => MockWebSocket.instances[i]!.onclose?.({ code }));
      await act(() => vi.advanceTimersByTimeAsync(9000));
    }

    it("joins with the issued token and puts no identity in the URL", async () => {
      await join();
      expect(tokenOf(0)).toMatch(/^tok/);
      const params = new URL(MockWebSocket.instances[0]!.url).searchParams;
      expect([...params.keys()].sort()).toEqual(["sign_lang", "token"]);
    });

    it("reuses the token after a dropped connection, and gets a new one if it is rejected", async () => {
      await join();
      const first = tokenOf(0);
      await drop(0, 1006);
      expect(tokenOf(1)).toBe(first);
      await drop(1, 1008);
      expect(tokenOf(2)).toMatch(/^tok/);
      expect(tokenOf(2)).not.toBe(first);
    });

    it("does not fight for the call when it is opened somewhere else", async () => {
      await join();
      await drop(0, 4001);
      expect(MockWebSocket.instances).toHaveLength(1);
      expect(screen.getByRole("alert").textContent).toContain("somewhere else");
    });
  });
});
