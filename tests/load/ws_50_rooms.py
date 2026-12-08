"""Reproducible 50-concurrent-room WebSocket load test (Phase 3 acceptance criterion).

Spawns 50 concurrent call rooms (2 participants per room = 100 concurrent WebSocket
connections), sends a speech turn in every room, measures end-to-end relay + text->gloss
SignScript translation latency, and reports p50 / p95 / max latency.

Usage (with API running on localhost:8000):
    .venv/Scripts/python.exe tests/load/ws_50_rooms.py
"""

from __future__ import annotations

import asyncio
import json
import os
import statistics
import time

import websockets

BASE_WS = os.environ.get("SIGNBRIDGE_WS_URL", "ws://127.0.0.1:8000")
ROOMS = int(os.environ.get("LOAD_ROOMS", "50"))


async def run_room(idx: int) -> float:
    room = f"load_{idx:03d}"
    deaf_url = (
        f"{BASE_WS}/v1/calls/{room}/ws?name=Deaf{idx}&role=deaf_signer&sign_lang=PSL&consent=true"
    )
    hear_url = (
        f"{BASE_WS}/v1/calls/{room}/ws?name=Hear{idx}&role=hearing&sign_lang=ASL&consent=true"
    )

    async with websockets.connect(deaf_url) as ws_d, websockets.connect(hear_url) as ws_h:
        # Consume room_joined
        await ws_d.recv()
        await ws_h.recv()

        t0 = time.perf_counter()
        await ws_h.send(
            json.dumps(
                {
                    "type": "speech_caption",
                    "text": "Are you coming to Peshawar tomorrow?",
                    "final": True,
                    "t_sent_ms": int(time.time() * 1000),
                }
            )
        )
        while True:
            msg = json.loads(await ws_d.recv())
            if msg.get("type") == "sign_turn":
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                assert "PSL" in msg.get("scripts_by_lang", {})
                return elapsed_ms


async def main() -> None:
    t_start = time.perf_counter()
    latencies = await asyncio.gather(*(run_room(i) for i in range(ROOMS)))
    total_s = time.perf_counter() - t_start
    lat_sorted = sorted(latencies)
    p50 = statistics.median(lat_sorted)
    p95 = lat_sorted[max(0, int(0.95 * len(lat_sorted)) - 1)]
    print(
        json.dumps(
            {
                "rooms": ROOMS,
                "connections": ROOMS * 2,
                "wall_seconds": round(total_s, 3),
                "p50_ms": round(p50, 2),
                "p95_ms": round(p95, 2),
                "max_ms": round(max(lat_sorted), 2),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    asyncio.run(main())
