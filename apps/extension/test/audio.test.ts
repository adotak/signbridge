import { expect, it } from "vitest";
import { base64ToBytes, bytesToBase64 } from "../src/shared/audio";

it("keeps audio intact through a JSON-only extension message", () => {
  const pcm = Uint8Array.from({ length: 8192 }, (_, i) => i % 256);
  const message = JSON.parse(JSON.stringify({ pcm16: bytesToBase64(pcm.buffer) })) as {
    pcm16: string;
  };
  expect(base64ToBytes(message.pcm16)).toEqual(pcm);
});
