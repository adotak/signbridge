import ws from "k6/ws";
import { check } from "k6";
import { Trend } from "k6/metrics";

const turnLatency = new Trend("sign_turn_latency_ms");

export const options = {
  vus: 50,
  duration: "20s",
  thresholds: {
    sign_turn_latency_ms: ["p(95)<300"],
  },
};

export default function () {
  const room = `load_${__VU}`;
  const url = `${__ENV.WS_URL || "ws://localhost:8000"}/v1/calls/${room}/ws?name=VU${__VU}&role=deaf_signer&sign_lang=PSL&consent=true`;
  const res = ws.connect(url, {}, (socket) => {
    socket.on("open", () => {
      socket.send(
        JSON.stringify({
          type: "speech_caption",
          text: "Are you coming to class tomorrow?",
          final: true,
          t_sent_ms: Date.now(),
        }),
      );
    });
    socket.on("message", (raw) => {
      const msg = JSON.parse(raw);
      if (msg.type === "sign_turn") {
        turnLatency.add(Date.now() - msg.t_sent_ms);
        socket.close();
      }
    });
  });
  check(res, { "ws status 101": (r) => r && r.status === 101 });
}
