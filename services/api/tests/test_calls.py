from __future__ import annotations

from fastapi.testclient import TestClient


def test_create_room_and_token_requires_consent(client: TestClient) -> None:
    r = client.post("/v1/calls/rooms", json={"title": "Lecture", "sign_language": "PSL"})
    assert r.status_code == 201, r.text
    room = r.json()
    assert room["sign_language"] == "PSL"
    assert room["transport"] in {"ws_relay", "livekit"}

    # Missing consent -> 403 problem+json
    no_consent = client.post(
        f"/v1/calls/rooms/{room['room_id']}/token",
        json={"display_name": "Imran", "role": "hearing", "consent_granted": False},
    )
    assert no_consent.status_code == 403

    ok = client.post(
        f"/v1/calls/rooms/{room['room_id']}/token",
        json={"display_name": "Imran", "role": "hearing", "consent_granted": True},
    )
    assert ok.status_code == 200
    assert ok.json()["token"]


def test_two_browser_call_flow_and_opt_out(client: TestClient) -> None:
    room = client.post(
        "/v1/calls/rooms", json={"title": "Doctor visit", "sign_language": "PSL"}
    ).json()
    rid = room["room_id"]

    with (
        client.websocket_connect(
            f"/v1/calls/{rid}/ws?name=Ayesha&role=deaf_signer&sign_lang=PSL&consent=true"
        ) as ws_deaf,
        client.websocket_connect(
            f"/v1/calls/{rid}/ws?name=Imran&role=hearing&sign_lang=ASL&consent=true"
        ) as ws_hear,
    ):
        j1 = ws_deaf.receive_json()
        assert j1["type"] == "room_joined"
        assert "Machine translation is active" in j1["machine_translation_notice"]

        # Deaf side receives participants update when Imran joins; Imran receives room_joined
        j2 = ws_hear.receive_json()
        assert j2["type"] == "room_joined"
        assert len(j2["participants"]) == 2
        p_update = ws_deaf.receive_json()
        assert p_update["type"] == "participants"

        # Imran speaks -> both receive sign_turn with PSL & ASL SignScripts
        ws_hear.send_json(
            {"type": "speech_caption", "text": "Hello Ayesha, are you ready?", "final": True}
        )
        turn_deaf = ws_deaf.receive_json()
        turn_hear = ws_hear.receive_json()
        assert turn_deaf["type"] == "sign_turn"
        assert turn_hear["type"] == "sign_turn"
        assert "PSL" in turn_deaf["scripts_by_lang"]
        assert "ASL" in turn_deaf["scripts_by_lang"]
        psl_tokens = turn_deaf["scripts_by_lang"]["PSL"]["segments"][0]["tokens"]
        assert any(t["type"] == "fingerspell" and t["text"] == "AYESHA" for t in psl_tokens)

        # Ayesha replies in sign -> Imran receives signer_utterance with speak_tts
        ws_deaf.send_json({"type": "sign_message", "text": "Yes I am ready", "gloss": "YES READY"})
        reply_deaf = ws_deaf.receive_json()
        reply_hear = ws_hear.receive_json()
        assert reply_deaf["type"] == "signer_utterance"
        assert reply_hear["type"] == "signer_utterance"
        assert reply_hear["speak_tts"] is True

        # Imran revokes consent mid-call -> speech is blocked
        ws_hear.send_json({"type": "set_consent", "granted": False})
        ws_deaf.receive_json()
        ws_hear.receive_json()
        ws_hear.send_json({"type": "speech_caption", "text": "Should not translate", "final": True})
        err = ws_hear.receive_json()
        assert err["type"] == "error"
