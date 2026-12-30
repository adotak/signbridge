from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

FIXTURE = json.loads(
    (
        Path(__file__).resolve().parents[3] / "packages/recognition/test/fixtures/parity.json"
    ).read_text("utf-8")
)
# A real "name" sign, cut out of a sentence recording that is not in the dictionary.
NAME = next(c["descriptor"] for c in FIXTURE["cases"] if c["name"] == "name")


def test_recognizes_a_real_sign(client: TestClient) -> None:
    r = client.post(
        "/v1/sign-recognition/match",
        json={"sign_language": "PSL", "descriptor": NAME, "history_glosses": ["ME"]},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["predicted_gloss"] == "NAME"
    assert body["accepted"] is True
    assert body["sentence_text"] == "I name."
    assert len(body["top_k"]) == 5


def test_sign_language_without_recordings_is_refused_not_guessed(client: TestClient) -> None:
    r = client.post("/v1/sign-recognition/match", json={"sign_language": "ASL", "descriptor": NAME})
    assert r.status_code == 422
    with client.websocket_connect("/v1/live/recognize?sign_lang=ASL") as ws:
        assert ws.receive_json()["type"] == "error"


def test_ws_live_recognize(client: TestClient) -> None:
    with client.websocket_connect("/v1/live/recognize?sign_lang=PSL&target_lang=en") as ws:
        assert ws.receive_json()["type"] == "ready"
        ws.send_json({"type": "sign", "descriptor": NAME})
        g = ws.receive_json()
        s = ws.receive_json()
        assert g["type"] == "gloss" and g["predicted_gloss"] == "NAME"
        assert s["type"] == "sentence" and s["text"] == "Name."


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


def test_unclear_sign_is_not_added_to_sentence(client: TestClient) -> None:
    # Halfway between two signs: whatever comes first is only a guess.
    other = next(c["descriptor"] for c in FIXTURE["cases"] if c["name"] == "we")
    unclear = [(a + b) / 2 for a, b in zip(NAME, other, strict=True)]
    body = client.post(
        "/v1/sign-recognition/match",
        json={"sign_language": "PSL", "descriptor": unclear, "history_glosses": ["NEED"]},
    ).json()
    assert body["accepted"] is False
    assert body["sentence_text"] == "Need."
