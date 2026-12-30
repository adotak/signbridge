"""Bad messages must get an error reply, never kill the connection."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from signbridge_api import calls


@pytest.mark.parametrize(
    ("path", "bad"),
    [
        ("/v1/live/recognize", "not json"),
        ("/v1/live/recognize", "[1]"),
        ("/v1/live/recognize", '{"type": "sign", "descriptor": "abc"}'),
        ("/v1/live/transcribe-and-sign", "[1]"),
    ],
)
def test_socket_survives_bad_messages(client: TestClient, path: str, bad: str) -> None:
    with client.websocket_connect(path) as ws:
        assert ws.receive_json()["type"] == "ready"
        ws.send_text(bad)
        assert ws.receive_json()["type"] == "error"
        ws.send_json({"type": "ping"})
        assert ws.receive_json()["type"] == "pong"


def test_caption_with_bad_timing_is_rejected_not_fatal(client: TestClient) -> None:
    with client.websocket_connect("/v1/live/transcribe-and-sign") as ws:
        ws.receive_json()
        ws.send_json({"type": "caption", "text": "hi", "t_start": "x"})
        assert ws.receive_json()["type"] == "final_caption"
        assert ws.receive_json()["type"] == "error"
        ws.send_json({"type": "ping"})
        assert ws.receive_json()["type"] == "pong"


def test_call_survives_a_bad_timestamp(client: TestClient) -> None:
    body = {"display_name": "A", "role": "hearing", "consent_granted": True}
    token = client.post("/v1/calls/rooms/abc/token", json=body).json()["ws_token"]
    with client.websocket_connect(f"/v1/calls/abc/ws?token={token}") as ws:
        ws.receive_json()
        ws.send_json({"type": "speech_caption", "text": "hello", "t_sent_ms": "x"})
        turn = ws.receive_json()
        assert turn["type"] == "sign_turn"
        assert turn["t_sent_ms"] > 0


def test_sign_language_cannot_reach_other_files(client: TestClient) -> None:
    body = {"sign_language": "../../x", "descriptor": [0.0] * 672}
    r = client.post("/v1/sign-recognition/match", json=body)
    assert r.status_code == 422


def test_abandoned_rooms_are_forgotten(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(calls, "_ROOMS", {})
    old = calls._get_or_create_room("old")
    old.last_active -= calls.EMPTY_ROOM_TTL_S + 1
    calls._get_or_create_room("new")
    assert set(calls._ROOMS) == {"new"}
