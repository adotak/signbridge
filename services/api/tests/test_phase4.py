from __future__ import annotations

from fastapi.testclient import TestClient


def test_recognition_frames_and_sample_frame(client: TestClient) -> None:
    sample = client.get(
        "/v1/sign-recognition/sample-frame", params={"gloss": "DOCTOR", "sign_language": "PSL"}
    )
    assert sample.status_code == 200
    frames = sample.json()["frames"]

    r = client.post(
        "/v1/sign-recognition/frames",
        json={
            "sign_language": "PSL",
            "target_lang": "en",
            "frames": frames,
            "history_glosses": ["NEED"],
        },
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["predicted_gloss"] == "DOCTOR"
    assert body["accepted"] is True
    assert body["sentence_text"] == "Need doctor."
    assert body["latency_ms"] < 150.0
    assert len(body["top_k"]) == 5


def test_ws_live_recognize(client: TestClient) -> None:
    sample = client.get(
        "/v1/sign-recognition/sample-frame", params={"gloss": "HELP", "sign_language": "PSL"}
    ).json()
    with client.websocket_connect("/v1/live/recognize?sign_lang=PSL&target_lang=en") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "ready"
        ws.send_json({"type": "frames", "frames": sample["frames"]})
        g = ws.receive_json()
        s = ws.receive_json()
        assert g["type"] == "gloss" and g["predicted_gloss"] == "HELP"
        assert s["type"] == "sentence" and s["text"] == "Help."


def test_correction_is_consent_gated(client: TestClient, auth: dict[str, str]) -> None:
    denied = client.post(
        "/v1/sign-recognition/corrections",
        headers=auth,
        json={
            "predicted_gloss": "HELP",
            "confidence": 0.6,
            "user_correction": "HELLO",
            "correction_consented": False,
        },
    )
    assert denied.status_code == 403

    accepted = client.post(
        "/v1/sign-recognition/corrections",
        headers=auth,
        json={
            "predicted_gloss": "HELP",
            "confidence": 0.6,
            "user_correction": "HELLO",
            "correction_consented": True,
        },
    )
    assert accepted.status_code == 201
    assert accepted.json()["stored"] is True


def test_tts_cache_and_stub_mode(client: TestClient) -> None:
    r1 = client.post(
        "/v1/tts", json={"text": "Need doctor.", "voice": "en-US-default", "rate": 1.0}
    )
    r2 = client.post(
        "/v1/tts", json={"text": "Need doctor.", "voice": "en-US-default", "rate": 1.0}
    )
    assert r1.status_code == 200 and r2.status_code == 200
    assert r1.json()["cache_key"] == r2.json()["cache_key"]
    assert r1.json()["mode"] == "browser_speech_api"


# A hand-like shape that matches no prototype well.
_UNKNOWN_HAND = [[0.5, 0.8, 0.0], [0.44, 0.75, -0.02], [0.4, 0.68, -0.03]] + [
    [0.3 + 0.03 * i, 0.6 - 0.02 * i, -0.02] for i in range(18)
]


def test_low_confidence_guess_is_not_added_to_sentence(client: TestClient) -> None:
    body = client.post(
        "/v1/sign-recognition/frames",
        json={"sign_language": "PSL", "frames": [_UNKNOWN_HAND], "history_glosses": ["NEED"]},
    ).json()
    assert body["top_k"][0]["confidence"] < 0.5
    assert body["accepted"] is False
    assert body["sentence_text"] == "Need."

    with client.websocket_connect("/v1/live/recognize?sign_lang=PSL") as ws:
        ws.receive_json()
        ws.send_json({"type": "frames", "frames": [_UNKNOWN_HAND]})
        assert ws.receive_json()["accepted"] is False
        assert ws.receive_json()["glosses"] == []
