from __future__ import annotations

import jwt
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from signbridge_api.config import Settings


def _join_url(
    client: TestClient, rid: str, name: str, role: str = "hearing", lang: str = "PSL"
) -> str:
    r = client.post(
        f"/v1/calls/rooms/{rid}/token",
        json={"display_name": name, "role": role, "consent_granted": True},
    )
    assert r.status_code == 200, r.text
    return f"/v1/calls/{rid}/ws?token={r.json()['ws_token']}&sign_lang={lang}"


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
            _join_url(client, rid, "Ayesha", "deaf_signer", "PSL")
        ) as ws_deaf,
        client.websocket_connect(
            _join_url(client, rid, "Imran", "hearing", "ASL")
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


def _assert_rejected(client: TestClient, url: str) -> None:
    with client.websocket_connect(url) as ws:
        assert ws.receive_json()["type"] == "error"
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
    assert closed.value.code == 1008


def test_join_requires_a_valid_token_for_this_room(
    client: TestClient, settings: Settings, auth: dict[str, str]
) -> None:
    rid, other = (client.post("/v1/calls/rooms", json={}).json()["room_id"] for _ in range(2))
    claims = {"iss": "signbridge-call", "sub": "p_x", "room": rid, "name": "X", "role": "hearing"}
    forged = jwt.encode({**claims, "exp": 4102444800}, "x" * 32, algorithm="HS256")
    expired = jwt.encode({**claims, "exp": 1}, settings.jwt_secret, algorithm="HS256")
    login = auth["Authorization"].removeprefix("Bearer ")
    wrong_room = _join_url(client, other, "Imran").split("?")[1]

    for query in (
        "participant_id=p_x&name=X&consent=true",  # the old, unauthenticated way in
        f"token={forged}",
        f"token={expired}",
        f"token={login}",
        wrong_room,
    ):
        _assert_rejected(client, f"/v1/calls/{rid}/ws?{query}")


def test_call_token_is_not_a_login(client: TestClient) -> None:
    rid = client.post("/v1/calls/rooms", json={}).json()["room_id"]
    token = _join_url(client, rid, "Imran").split("token=")[1].split("&")[0]
    r = client.get("/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401


def test_url_cannot_override_identity(client: TestClient) -> None:
    rid = client.post("/v1/calls/rooms", json={}).json()["room_id"]
    with client.websocket_connect(_join_url(client, rid, "Doctor")) as doctor:
        doctor_id = doctor.receive_json()["participant_id"]
        url = _join_url(client, rid, "Imran") + f"&participant_id={doctor_id}&name=Doctor"
        with client.websocket_connect(url) as ws:
            people = {p["participant_id"]: p for p in ws.receive_json()["participants"]}
    assert len(people) == 2
    assert people[doctor_id]["display_name"] == "Doctor"
    assert [p["display_name"] for i, p in people.items() if i != doctor_id] == ["Imran"]


def test_reconnect_replaces_only_the_old_connection(client: TestClient) -> None:
    rid = client.post("/v1/calls/rooms", json={}).json()["room_id"]
    url = _join_url(client, rid, "Imran")
    with client.websocket_connect(url) as old:
        first = old.receive_json()
        with client.websocket_connect(url) as new:
            second = new.receive_json()
            assert second["participant_id"] == first["participant_id"]
            assert second["color"] == first["color"]
            assert len(second["participants"]) == 1
            with pytest.raises(WebSocketDisconnect) as closed:
                old.receive_json()
            assert closed.value.code == 4001
            old.close()  # a real server reports this itself; TestClient needs a nudge

            # The old connection's cleanup must not remove the new one.
            update = new.receive_json()
            assert update["type"] == "participants"
            assert [p["participant_id"] for p in update["participants"]] == [
                first["participant_id"]
            ]
            new.send_json([1])
            assert new.receive_json()["type"] == "error"
            new.send_json({"type": "ping"})
            assert new.receive_json()["type"] == "pong"
