import { bytesToBase64 } from "../shared/audio";

/**
 * Offscreen Document for MV3 tab-audio capture (Section 7.1 & 12).
 * Captures the tab stream at 16 kHz mono PCM16 and forwards chunks to the background WS hub.
 */
let mediaStream: MediaStream | null = null;
let audioCtx: AudioContext | null = null;
let processor: ScriptProcessorNode | null = null;

function floatToPcm16(input: Float32Array): ArrayBuffer {
  const buf = new ArrayBuffer(input.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i] ?? 0));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

async function startCapture(streamId: string): Promise<void> {
  stopCapture();
  const constraints = {
    audio: {
      mandatory: {
        chromeMediaSource: "tab",
        chromeMediaSourceId: streamId,
      },
    },
    video: false,
  } as unknown as MediaStreamConstraints;

  mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
  audioCtx = new AudioContext({ sampleRate: 16000 });
  const source = audioCtx.createMediaStreamSource(mediaStream);
  // Keep tab audio audible to hard-of-hearing users by routing to destination.
  source.connect(audioCtx.destination);

  processor = audioCtx.createScriptProcessor(4096, 1, 1);
  processor.onaudioprocess = (ev) => {
    const channel = ev.inputBuffer.getChannelData(0);
    // Extension messages are JSON, which would turn an ArrayBuffer into {}.
    const pcm16 = bytesToBase64(floatToPcm16(channel));
    chrome.runtime.sendMessage({ type: "SB_AUDIO_CHUNK", pcm16 }).catch(() => {});
  };
  source.connect(processor);
  processor.connect(audioCtx.destination);
}

function stopCapture(): void {
  processor?.disconnect();
  processor = null;
  void audioCtx?.close();
  audioCtx = null;
  mediaStream?.getTracks().forEach((t) => t.stop());
  mediaStream = null;
}

chrome.runtime.onMessage.addListener((msg: { type: string; streamId?: string }) => {
  if (msg.type === "SB_OFFSCREEN_START" && msg.streamId) {
    void startCapture(msg.streamId);
  } else if (msg.type === "SB_OFFSCREEN_STOP") {
    stopCapture();
  }
});
