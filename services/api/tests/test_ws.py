from __future__ import annotations

from fastapi.testclient import TestClient


def test_ws_live_transcribe_and_sign(client: TestClient) -> None:
    with client.websocket_connect("/v1/live/transcribe-and-sign?sign_lang=PSL") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "ready"
        assert ready["sign_language"] == "PSL"
        assert "certified human interpreter" in ready["disclaimer"]

        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}

        # Binary audio frame triggers honest degraded notice in stub mode.
        ws.send_bytes(b"\x00\x01" * 160)
        degraded = ws.receive_json()
        assert degraded["type"] == "degraded"

        # Caption frame produces final_caption + SignScript.
        ws.send_json({"type": "caption", "text": "Hello teacher!", "final": True})
        cap = ws.receive_json()
        assert cap["type"] == "final_caption"
        sig = ws.receive_json()
        assert sig["type"] == "sign_script"
        glosses = [
            t["gloss"] for t in sig["script"]["segments"][0]["tokens"] if t["type"] == "sign"
        ]
        assert "HELLO" in glosses and "TEACHER" in glosses
